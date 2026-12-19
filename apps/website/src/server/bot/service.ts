import 'server-only';
import type {
  BotLinkRequest,
  BotPollResponse,
  BotViewRequest,
  BotViewResponse,
  CoffreLogsRequest,
  DueReminder,
  MachineView,
  SaleView,
  TombolaView,
} from '@heritage/contracts';
import type { Database, Machine, Prisma, Sale } from '@heritage/database';

import { decideAccess, canOpen } from '../access';
import { PAGES } from '../pages';
import { readAccessRules } from '../site-config';
import { MACHINE_COUNTER_KEY } from '../domain/actions';
import { currentBatch, machineFinish, saleNumber, tombolaRow } from '../domain/records';
import { SALE_ACTIVE_MS } from '../domain/rules';
import { readBotConfig, readSaleChoices } from '../domain/settings';
import { runDomainAction } from '../domain/run';
import { brusselsDay, brusselsInstant, frenchDay, isoDay, mondayOf } from '../domain/time';
import { VINBOT_KINDS } from '../staff/game-sync';

/**
 * Ce que le site fait pour le bot (ADR 0005) : le bot affiche et relaie, le site décide. Aucune
 * règle métier ici, seulement la lecture des fiches et la file des demandes.
 */

const LAST_SEEN_KEY = 'botLastSeen';
const COFFRE_CURSOR_KEY = 'coffreCursor';
const RANKING_MESSAGE_KEY = 'machineRankingMessage';
const AUTO_RESET_KEY = 'salesAutoResetWeek';
/** Un rappel toutes les 15 minutes tant que le lot n'est pas récupéré (comme le bot actuel). */
export const REMINDER_EVERY_MS = 15 * 60_000;
/** Demande prise par le bot mais jamais confirmée : reproposée après ce délai. */
const CLAIM_TIMEOUT_MS = 2 * 60_000;
const MAX_ATTEMPTS = 8;

/** Droits d'un membre Discord pour une page, d'après les rôles lus par le bot au moment du clic. */
export async function discordActorCanUse(
  prisma: Database,
  actor: { id: string; roles: string[] },
  page: string,
  now = new Date(),
) {
  const [roles, block] = await Promise.all([
    prisma.discordRole.findMany({
      where: { id: { in: actor.roles } },
      include: { permissions: { where: { allowed: true }, select: { page: true } } },
    }),
    prisma.accessBlock.findUnique({ where: { memberId: actor.id } }),
  ]);
  const access = decideAccess(
    {
      id: actor.id,
      inGuild: true,
      blocked: block !== null,
      accessAccount: null,
      roles: roles.map((role) => ({
        id: role.id,
        name: role.name,
        position: role.position,
        active: role.active,
        inDomain: role.inDomain,
        pages: new Set(role.permissions.map((permission) => permission.page)),
      })),
    },
    readAccessRules(),
    PAGES,
    now,
  );
  return canOpen(access, page);
}

const day = (value: Date | null) => (value ? frenchDay(value) : '');

export function saleView(sale: Sale, now = Date.now()): SaleView {
  return {
    id: sale.id,
    number: saleNumber(sale.id),
    group: sale.group,
    giver: sale.giver,
    amount: Number(sale.amount),
    receivedDate: day(sale.receivedOn),
    employee: sale.employee,
    status: sale.status,
    manualStatus: sale.manualStatus,
    treated: Number(sale.treated),
    receiver: sale.receiver,
    receiverId: sale.receiverId,
    returnedDate: day(sale.returnedOn),
    expired: now - sale.createdAt.getTime() >= SALE_ACTIVE_MS,
    messageId: sale.discordMessageId,
    channelId: sale.discordChannelId,
    threadId: sale.threadId,
  };
}

export function machineView(machine: Machine): MachineView {
  return {
    id: machine.id,
    amount: Number(machine.amount),
    launchedBy: machine.launchedBy,
    actorId: machine.actorId,
    startedAt: machine.startedAt.toISOString(),
    finishAt: new Date(machineFinish(machine)).toISOString(),
    recovered: machine.recovered,
    recoveredBy: machine.recoveredBy,
    cancelled: machine.cancelled,
    lotLabel: machine.lotLabel,
    lotYear: machine.lotYear,
    messageId: machine.discordMessageId,
    noticeMessageIds: machine.noticeMessageIds,
  };
}

const numericId = (raw: string | undefined) =>
  raw !== undefined && /^\d{1,9}$/.test(raw) ? Number(raw) : null;

/** Message Discord d'un lot : la carte de lancement ou l'un de ses avis. */
async function findMachine(prisma: Database, id?: string, messageId?: string) {
  const number = numericId(id);
  if (number !== null) return prisma.machine.findUnique({ where: { id: number } });
  if (!messageId) return null;
  return prisma.machine.findFirst({
    where: {
      OR: [{ discordMessageId: messageId }, { noticeMessageIds: { has: messageId } }],
    },
  });
}

export async function machineRanking(prisma: Database, now = new Date()) {
  const monday = mondayOf(brusselsDay(now));
  const [counter, message, machines] = await Promise.all([
    prisma.setting.findUnique({ where: { key: MACHINE_COUNTER_KEY } }),
    prisma.setting.findUnique({ where: { key: RANKING_MESSAGE_KEY } }),
    prisma.machine.findMany({
      where: { cancelled: false, historical: false },
      select: { startedAt: true, launchedBy: true, actorId: true },
    }),
  ]);
  // Le lundi à minuit (Bruxelles), ou le dernier « Reset compteur » s'il est plus récent.
  const weekStart = brusselsInstant(monday, 0, 0)?.getTime() ?? monday.getTime();
  const since = Math.max(weekStart, typeof counter?.value === 'number' ? counter.value : 0);
  const counts = new Map<string, { name: string; count: number }>();
  for (const machine of machines) {
    if (isoDay(mondayOf(brusselsDay(machine.startedAt))) !== isoDay(monday)) continue;
    if (machine.startedAt.getTime() < since) continue;
    const key = machine.actorId ?? machine.launchedBy.toLocaleLowerCase('fr');
    const row = counts.get(key) ?? { name: machine.launchedBy, count: 0 };
    row.count += 1;
    counts.set(key, row);
  }
  const stored = message?.value as { weekStart?: string; messageId?: string } | null;
  return {
    weekStart: isoDay(monday),
    rows: [...counts.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'),
    ),
    messageId: stored?.weekStart === isoDay(monday) ? (stored.messageId ?? null) : null,
  };
}

export async function botView(prisma: Database, request: BotViewRequest): Promise<BotViewResponse> {
  switch (request.kind) {
    case 'sale': {
      const number = numericId(request.id);
      const sale =
        number !== null
          ? await prisma.sale.findUnique({ where: { id: number } })
          : request.messageId
            ? await prisma.sale.findUnique({ where: { discordMessageId: request.messageId } })
            : null;
      return { sale: sale && saleView(sale) };
    }
    case 'machine': {
      const machine = await findMachine(prisma, request.id, request.messageId);
      return { machine: machine && machineView(machine) };
    }
    case 'tombola': {
      const record = request.id
        ? await prisma.tombolaRecord.findUnique({
            where: { id: request.id },
            include: { vehicles: true },
          })
        : request.messageId
          ? await prisma.tombolaRecord.findUnique({
              where: { discordMessageId: request.messageId },
              include: { vehicles: true },
            })
          : null;
      if (!record) return { tombola: null };
      const row = tombolaRow(record);
      const view: TombolaView = {
        id: row.id,
        week: isoDay(row.week),
        vehicles: row.vehicles.map(({ name, type, price, bought, paid }) => ({
          name,
          type,
          price,
          bought,
          paid,
        })),
        messageId: record.discordMessageId,
      };
      return { tombola: view };
    }
    case 'machine-pending': {
      const machines = await prisma.machine.findMany();
      const pending = currentBatch(machines);
      return { machine: pending && machineView(pending) };
    }
    case 'machine-ranking':
      return { ranking: await machineRanking(prisma) };
    case 'catalog': {
      const query = request.query.toLocaleLowerCase('fr');
      const names = (
        await prisma.catalogVehicle.findMany({
          where: {
            kind: request.vehicleKind,
            name: { contains: request.query, mode: 'insensitive' },
          },
          select: { name: true },
          orderBy: { name: 'asc' },
        })
      ).map((row) => row.name);
      // Les noms qui commencent par la recherche d'abord (comme le bot actuel), 25 au plus.
      const starts = names.filter((name) => name.toLocaleLowerCase('fr').startsWith(query));
      const rest = names.filter((name) => !name.toLocaleLowerCase('fr').startsWith(query));
      return { names: [...starts, ...rest].slice(0, 25) };
    }
  }
}

/** Le bot enregistre les messages qu'il a publiés. */
export async function linkMessage(prisma: Database, link: BotLinkRequest, now = new Date()) {
  switch (link.kind) {
    case 'sale': {
      const id = numericId(link.id);
      if (id === null) return false;
      const { count } = await prisma.sale.updateMany({
        where: { id },
        data: { discordMessageId: link.messageId, discordChannelId: link.channelId ?? null },
      });
      return count > 0;
    }
    case 'sale-thread': {
      const id = numericId(link.id);
      if (id === null) return false;
      const { count } = await prisma.sale.updateMany({
        where: { id },
        data: { threadId: link.threadId },
      });
      return count > 0;
    }
    case 'machine': {
      const id = numericId(link.id);
      if (id === null) return false;
      const { count } = await prisma.machine.updateMany({
        where: { id },
        data: { discordMessageId: link.messageId },
      });
      return count > 0;
    }
    case 'machine-notice': {
      const id = numericId(link.id);
      if (id === null) return false;
      const machine = await prisma.machine.findUnique({ where: { id } });
      if (!machine) return false;
      await prisma.machine.update({
        where: { id },
        data: {
          noticeMessageIds: [...new Set([...machine.noticeMessageIds, link.messageId])],
          remindersSent: { increment: 1 },
          lastReminderAt: now,
        },
      });
      return true;
    }
    case 'tombola': {
      const { count } = await prisma.tombolaRecord.updateMany({
        where: { id: link.id },
        data: { discordMessageId: link.messageId },
      });
      return count > 0;
    }
    case 'machine-ranking': {
      const value = { weekStart: link.weekStart, messageId: link.messageId };
      await prisma.setting.upsert({
        where: { key: RANKING_MESSAGE_KEY },
        create: { key: RANKING_MESSAGE_KEY, value },
        update: { value },
      });
      return true;
    }
  }
}

/** Lots dont le cycle est fini : premier avis, puis un rappel toutes les 15 minutes. */
export async function dueReminders(prisma: Database, now = Date.now()): Promise<DueReminder[]> {
  // Seul le lot en cours (le plus récent de tous) est rappelé : un ancien lot dont on annule la
  // récupération ne se remet pas à sonner.
  const latest = await prisma.machine.findMany({
    where: { historical: false },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: 1,
  });
  const current = currentBatch(latest);
  if (!current || current.remindersMuted || machineFinish(current) > now) return [];
  const first = current.remindersSent === 0;
  if (
    !first &&
    current.lastReminderAt &&
    now - current.lastReminderAt.getTime() < REMINDER_EVERY_MS
  )
    return [];
  return [{ machineId: current.id, amount: Number(current.amount), first }];
}

/** Passage régulier du bot : demandes faites, nouvelles demandes, rappels dus, réglages. */
export async function poll(
  prisma: Database,
  request: { done: string[]; failed: { id: string; error: string }[] },
  now = new Date(),
): Promise<BotPollResponse> {
  const done = request.done.map(BigInt);
  await prisma.$transaction(async (tx) => {
    if (done.length) {
      await tx.botRequest.updateMany({
        where: { id: { in: done }, doneAt: null },
        data: { doneAt: now, error: null },
      });
    }
    for (const failure of request.failed) {
      await tx.botRequest.updateMany({
        where: { id: BigInt(failure.id), doneAt: null },
        data: { claimedAt: null, error: failure.error },
      });
    }
    await tx.setting.upsert({
      where: { key: LAST_SEEN_KEY },
      create: { key: LAST_SEEN_KEY, value: now.getTime() },
      update: { value: now.getTime() },
    });
  });

  await weeklySalesReset(prisma, now);

  const pending = await prisma.botRequest.findMany({
    where: {
      // Montées de grade, annonces et départs : faits par vinbot, sur le serveur de l'entreprise.
      kind: { notIn: VINBOT_KINDS },
      doneAt: null,
      attempts: { lt: MAX_ATTEMPTS },
      OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - CLAIM_TIMEOUT_MS) } }],
    },
    orderBy: { id: 'asc' },
    take: 25,
  });
  if (pending.length) {
    await prisma.botRequest.updateMany({
      where: { id: { in: pending.map((row) => row.id) } },
      data: { claimedAt: now, attempts: { increment: 1 } },
    });
  }
  const [config, choices, reminders, cursor] = await Promise.all([
    readBotConfig(prisma),
    readSaleChoices(prisma),
    dueReminders(prisma, now.getTime()),
    prisma.setting.findUnique({ where: { key: COFFRE_CURSOR_KEY } }),
  ]);
  return {
    config,
    choices,
    requests: pending.map((row) => ({ id: String(row.id), kind: row.kind, payload: row.payload })),
    reminders,
    coffreCursor: typeof cursor?.value === 'string' ? cursor.value : null,
  };
}

/**
 * « Reset semaine » automatique du lundi à minuit (Bruxelles), comme le bot actuel : les dossiers
 * de la semaine finie sont archivés sous son numéro. Au premier passage, rien n'est archivé.
 */
export async function weeklySalesReset(prisma: Database, now = new Date()) {
  const monday = isoDay(mondayOf(brusselsDay(now)));
  const done = await prisma.setting.findUnique({ where: { key: AUTO_RESET_KEY } });
  if (done?.value === monday) return;
  const claimed = await prisma.setting.upsert({
    where: { key: AUTO_RESET_KEY },
    create: { key: AUTO_RESET_KEY, value: monday },
    update: { value: monday },
  });
  if (!done || claimed.value !== monday) return;
  const open = await prisma.sale.count({ where: { archive: null } });
  if (!open) return;
  await runDomainAction({
    page: 'sales',
    action: 'confirm-sales-reset',
    id: null,
    values: { automatic: true },
    actor: { id: 'bot', name: 'Reset automatique du lundi' },
    source: 'discord',
  });
}

/** Journaux du coffre relayés par le bot ; un journal déjà reçu est ignoré. */
export async function storeCoffreLogs(
  prisma: Database,
  request: CoffreLogsRequest,
  now = new Date(),
) {
  await prisma.$transaction(async (tx) => {
    if (request.logs.length) {
      await tx.coffreLog.createMany({
        data: request.logs.map((log): Prisma.CoffreLogCreateManyInput => ({
          sourceId: log.sourceId,
          messageId: log.messageId,
          eventAt: new Date(log.eventAt),
          action: log.action,
          itemId: log.itemId,
          amount: BigInt(log.amount),
          playerName: log.playerName,
          playerDiscord: log.playerDiscord,
          sourceUrl: log.sourceUrl,
          receivedAt: now,
        })),
        skipDuplicates: true,
      });
    }
    const current = await tx.setting.findUnique({ where: { key: COFFRE_CURSOR_KEY } });
    const previous = typeof current?.value === 'string' ? BigInt(current.value) : 0n;
    if (BigInt(request.cursor) > previous) {
      await tx.setting.upsert({
        where: { key: COFFRE_CURSOR_KEY },
        create: { key: COFFRE_CURSOR_KEY, value: request.cursor },
        update: { value: request.cursor },
      });
    }
  });
}
