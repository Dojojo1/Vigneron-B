import 'server-only';
import {
  announcementSchema,
  promotionRequestSchema,
  staffNoticeSchema,
  ticketSweepSchema,
  type GameStaffRequest,
  type GameStaffResponse,
  type StaffRules,
} from '@heritage/contracts';
import type { Database, Prisma } from '@heritage/database';

import { listen } from '../live';
import { ANNOUNCE_KIND, PROMOTE_KIND } from './promotion-store';
import { CATEGORIES_KEY, readStaffRules } from './views';
import { writeSetting } from '../settings-store';

export const NOTICE_KIND = 'staff-notice';
export const SWEEP_KIND = 'ticket-sweep';
/** Demandes faites par vinbot : montées, annonce groupée, départs et catégories de tickets à vider. */
export const VINBOT_KINDS = [PROMOTE_KIND, NOTICE_KIND, ANNOUNCE_KIND, SWEEP_KIND];

/** Demande de signalement d'un départ, avec les réglages en cours (rôles, salon de secours). */
export function noticeRequest(
  rules: StaffRules,
  employee: {
    name: string;
    discordId: string | null;
    gameId?: string | null;
    gameGrade?: string | null;
    hiredAt?: Date | null;
    playerName?: string | null;
  },
  reason: 'company' | 'discord' | 'account',
  at: Date,
): Prisma.BotRequestCreateManyInput {
  const { departures } = rules;
  // Problème de compte : un simple message aux rôles prévenus, sans fiche, rôles ni déplacement.
  const leaving = reason !== 'account';
  return {
    kind: NOTICE_KIND,
    payload: staffNoticeSchema.parse({
      employeeName: employee.name,
      discordId: employee.discordId,
      reason,
      at: at.toISOString(),
      roleIds: leaving ? departures.roleIds : departures.alertRoleIds,
      fallbackChannelId: departures.fallbackChannelId,
      archiveCategoryId: leaving ? departures.archiveCategoryId : null,
      recapChannelId: leaving ? departures.recapChannelId : null,
      stripRoles: leaving && departures.stripRoles,
      keepRoleIds: leaving ? departures.keepRoleIds : [],
      // Seulement un départ de l'entreprise : quitter le serveur Discord ne supprime rien.
      deleteTicket:
        reason === 'company' && departures.deleteTicket && !!departures.transcriptChannelId,
      transcriptChannelId: reason === 'company' ? departures.transcriptChannelId : null,
      gameId: employee.gameId ?? null,
      grade: employee.gameGrade ?? null,
      hiredAt: employee.hiredAt?.toISOString() ?? null,
      playerName: employee.playerName ?? null,
    }),
  };
}

/** Une montée réservée mais non confirmée est rendue à vinbot après ce délai. */
const CLAIM_TIMEOUT_MS = 2 * 60_000;
/** Au-delà, la montée reste en erreur sur le site au lieu d'être retentée sans fin. */
const MAX_ATTEMPTS = 5;
/** Durée d'attente d'une demande ouverte de vinbot (sous le délai de 30 s de son côté). */
export const WAIT_MS = 25_000;

/**
 * Passage de vinbot (ADR 0008). Les employés et leurs rôles de grade sont sur le serveur Discord de
 * l'entreprise, où seul vinbot se trouve : il envoie les rôles de ce serveur et fait les montées de
 * grade validées sur le site. Il garde une demande ouverte : le site y répond dès qu'une montée est
 * validée, sinon au bout de WAIT_MS (2 à 3 petites demandes par minute).
 */
export async function gameStaffSync(
  prisma: Database,
  data: GameStaffRequest,
  now = () => new Date(),
  waitMs = WAIT_MS,
): Promise<GameStaffResponse> {
  // L'écoute commence avant la lecture : une montée validée entre les deux n'est pas manquée.
  let wake: () => void = () => {};
  let signalled = false;
  const stop = listen((topics) => {
    if (!topics.includes('grades')) return;
    signalled = true;
    wake();
  });
  try {
    await report(prisma, data, now());
    let work = await claim(prisma, now());
    const idle = Object.values(work).every((list) => !list.length);
    if (idle && data.wait && !signalled) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, waitMs);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      work = await claim(prisma, now());
    }
    const rules = await readStaffRules(prisma);
    // vinbot dit quels employés sont sur le serveur : tous à son démarrage (il envoie ses rôles),
    // sinon ceux dont le compte n'a jamais été vérifié (nouvelle recrue, compte changé).
    const watch = (
      await prisma.employee.findMany({
        where: {
          active: true,
          discordId: { not: null },
          ...(data.roles ? {} : { onServer: null }),
        },
        select: { discordId: true },
      })
    ).map((row) => row.discordId!);
    return {
      status: 'ok',
      ...work,
      ...(data.roles || watch.length ? { watch } : {}),
      sortedCategoryIds: rules.sortedCategoryIds,
    };
  } finally {
    stop();
  }
}

async function report(prisma: Database, data: GameStaffRequest, at: Date) {
  await prisma.$transaction(
    async (tx) => {
      const done = data.done.map(BigInt);
      if (done.length) {
        await tx.botRequest.updateMany({
          where: { id: { in: done }, kind: { in: VINBOT_KINDS }, doneAt: null },
          data: { doneAt: at, error: null },
        });
      }
      for (const failure of data.failed) {
        await tx.botRequest.updateMany({
          where: { id: BigInt(failure.id), kind: { in: VINBOT_KINDS }, doneAt: null },
          data: { claimedAt: null, error: failure.error },
        });
      }
      if (data.roles) {
        const ids = data.roles.map((role) => role.id);
        await tx.gameRole.deleteMany({ where: { id: { notIn: ids } } });
        for (const role of data.roles) {
          const { id, ...rest } = role;
          await tx.gameRole.upsert({ where: { id }, create: role, update: rest });
        }
      }
      if (data.categories) {
        await writeSetting(tx, CATEGORIES_KEY, data.categories);
      }
      if (data.members) {
        // Compte jamais vérifié et absent du serveur : la personne joue avec un autre compte Discord
        // que celui du serveur. Signalé une fois (Patron…), à relier à la main sur le site.
        const unknown = await tx.employee.findMany({
          where: { discordId: { in: data.members.absent }, active: true, onServer: null },
          select: {
            name: true,
            discordId: true,
            gameId: true,
            gameGrade: true,
            hiredAt: true,
            playerName: true,
          },
        });
        if (unknown.length) {
          const rules = await readStaffRules(tx);
          await tx.botRequest.createMany({
            data: unknown.map((employee) => noticeRequest(rules, employee, 'account', at)),
          });
        }
        await tx.employee.updateMany({
          where: { discordId: { in: data.members.present } },
          data: { onServer: true },
        });
        await tx.employee.updateMany({
          where: { discordId: { in: data.members.absent } },
          data: { onServer: false },
        });
      }
      if (data.joined.length) {
        await tx.employee.updateMany({
          where: { discordId: { in: data.joined } },
          data: { onServer: true },
        });
      }
      if (data.left.length) {
        // Un employé en poste quitte le serveur : signalé une fois dans son ticket.
        const leaving = await tx.employee.findMany({
          where: { discordId: { in: data.left }, active: true, onServer: { not: false } },
          select: { name: true, discordId: true, gameId: true, gameGrade: true, hiredAt: true },
        });
        if (leaving.length) {
          const rules = await readStaffRules(tx);
          await tx.botRequest.createMany({
            data: leaving.map((employee) => noticeRequest(rules, employee, 'discord', at)),
          });
        }
        await tx.employee.updateMany({
          where: { discordId: { in: data.left } },
          data: { onServer: false },
        });
      }
    },
    { timeout: 30_000 },
  );
}

/**
 * Réserve les montées, annonces et signalements en attente pour vinbot. La réservation revérifie
 * les conditions en une instruction : une montée annulée entre-temps sur le site n'est pas prise.
 */
async function claim(prisma: Database, at: Date) {
  const waiting = {
    kind: { in: VINBOT_KINDS },
    doneAt: null,
    error: null,
    attempts: { lt: MAX_ATTEMPTS },
    OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(at.getTime() - CLAIM_TIMEOUT_MS) } }],
  } satisfies Prisma.BotRequestWhereInput;
  const ids = await prisma.botRequest.findMany({
    where: waiting,
    orderBy: { id: 'asc' },
    take: 10,
    select: { id: true },
  });
  const pending = ids.length
    ? (
        await prisma.botRequest.updateManyAndReturn({
          where: { ...waiting, id: { in: ids.map((row) => row.id) } },
          data: { claimedAt: at, attempts: { increment: 1 } },
        })
      ).sort((a, b) => (a.id < b.id ? -1 : 1))
    : [];
  return {
    promotions: pending.flatMap((row) => {
      if (row.kind !== PROMOTE_KIND) return [];
      const request = promotionRequestSchema.safeParse(row.payload);
      return request.success ? [{ id: String(row.id), request: request.data }] : [];
    }),
    notices: pending.flatMap((row) => {
      if (row.kind !== NOTICE_KIND) return [];
      const notice = staffNoticeSchema.safeParse(row.payload);
      return notice.success ? [{ id: String(row.id), notice: notice.data }] : [];
    }),
    announcements: pending.flatMap((row) => {
      if (row.kind !== ANNOUNCE_KIND) return [];
      const announcement = announcementSchema.safeParse(row.payload);
      return announcement.success ? [{ id: String(row.id), announcement: announcement.data }] : [];
    }),
    sweeps: pending.flatMap((row) => {
      if (row.kind !== SWEEP_KIND) return [];
      const sweep = ticketSweepSchema.safeParse(row.payload);
      return sweep.success ? [{ id: String(row.id), sweep: sweep.data }] : [];
    }),
  };
}
