import 'server-only';
import {
  announcementSchema,
  promotionRequestSchema,
  type Announcement,
  type PromotionRequest,
  type StaffRules,
} from '@heritage/contracts';
import type { Database, Prisma, Transaction } from '@heritage/database';

import { audit } from '../audit';
import { DEFAULT_PROMOTION_MESSAGE, promotionList, promotionMessage } from './promotion';
import type { QuotasView } from './views';
import { writeSetting } from '../settings-store';

// Montées de grade (ADR 0008, 0012) : demandes à vinbot, annonce groupée et annulation.

export const PROMOTE_KIND = 'promote';
/** Montée annulée sur le site : vinbot ne la reçoit plus, elle ne compte plus comme envoyée. */
const CANCELLED_KIND = 'promote-cancelled';
export const ANNOUNCE_KIND = 'announce';
export const PROMOTION_MESSAGE_KEY = 'promotionMessage';

/** Un grade tel que vinbot l'applique : rôle à donner, catégorie et emoji du ticket perso. */
export interface GradeTarget {
  name: string;
  roleId: string | null;
  ticketCategoryIds: string[];
  emoji: string | null;
}

export interface SentPromotion {
  id: string;
  status: 'pending' | 'done';
}

type QuotaRow = QuotasView['rows'][number];
type Result = { ok: true } | { ok: false; error: string };

/** Règle métier qui refuse l'opération ; levée dans une transaction, elle la défait. */
class Refused extends Error {}

export async function readPromotionMessage(db: Database | Transaction): Promise<string> {
  const row = await db.setting.findUnique({ where: { key: PROMOTION_MESSAGE_KEY } });
  return typeof row?.value === 'string' && row.value.trim() ? row.value : DEFAULT_PROMOTION_MESSAGE;
}

export const sentKey = (discordId: string, grade: string) => `${discordId}:${grade}`;

/**
 * Montées envoyées depuis `since`, par `sentKey`. Un retour à l'ancien grade vise le grade
 * actuel : il ne compte jamais comme la montée.
 */
export async function sentPromotions(db: Database, since: Date) {
  const rows = await db.botRequest.findMany({
    where: { kind: PROMOTE_KIND, error: null, createdAt: { gte: since } },
    orderBy: { id: 'asc' },
    select: { id: true, payload: true, doneAt: true },
  });
  const sent = new Map<string, SentPromotion>();
  for (const row of rows) {
    // Annulées par la version du 2026-12-19 (marque dans le contenu) : inutile après le 2026-12-28,
    // `since` ne remonte qu'au lundi de la semaine.
    if ((row.payload as { cancelledAt?: unknown }).cancelledAt) continue;
    const request = promotionRequestSchema.safeParse(row.payload);
    if (!request.success) continue;
    sent.set(sentKey(request.data.discordId, request.data.toGrade), {
      id: String(row.id),
      status: row.doneAt ? 'done' : 'pending',
    });
  }
  return sent;
}

const withRole = (grade: GradeTarget | null): grade is GradeTarget & { roleId: string } =>
  Boolean(grade?.roleId);

/**
 * Demande à vinbot : passer du grade `from` au grade `to` (rôles des autres grades retirés,
 * ticket rangé et renommé) ; `channelId` : annonce seule, ou aucune.
 */
function gradeChange(
  rules: StaffRules,
  row: QuotaRow,
  discordId: string,
  change: { from: string; to: GradeTarget & { roleId: string } },
  channelId: string | null,
): PromotionRequest {
  const { from, to } = change;
  return {
    discordId,
    // Deux grades peuvent partager un rôle (Vendeur, Vendeur confirmé) : celui donné n'est pas retiré.
    removeRoleIds: [
      ...new Set(
        rules.grades.flatMap((grade) =>
          grade.roleId && grade.roleId !== to.roleId ? [grade.roleId] : [],
        ),
      ),
    ],
    addRoleId: to.roleId,
    channelId,
    employeeName: row.name,
    fromGrade: from,
    toGrade: to.name,
    bottles: row.bottles,
    ticketCategoryIds: to.ticketCategoryIds,
    ticketEmoji: to.emoji,
  };
}

/** Montée prête à partir ; sinon Refused avec ce qui l'en empêche. */
function promotionOf(view: QuotasView, row: QuotaRow, channelId: string | null) {
  const promotion = row.promotion;
  if (!promotion) throw new Refused(`${row.name} n’est plus proposé pour une montée de grade.`);
  if (promotion.sent) throw new Refused(`${row.name} : montée déjà envoyée cette semaine.`);
  if (promotion.problem || !row.discordId || !withRole(promotion.target)) {
    throw new Refused(`${row.name} : ${promotion.problem ?? 'montée impossible'}.`);
  }
  const change = { from: row.grade ?? '', to: promotion.target };
  return gradeChange(view.rules, row, row.discordId, change, channelId);
}

const payload = (value: PromotionRequest | Announcement) =>
  value as unknown as Prisma.InputJsonObject;

/** Crée les montées, sauf si l'une est déjà en base (clic en double, deux onglets). */
async function createPromotions(tx: Transaction, since: Date, requests: PromotionRequest[]) {
  for (const request of requests) {
    const existing = await tx.botRequest.findFirst({
      where: {
        kind: PROMOTE_KIND,
        error: null,
        createdAt: { gte: since },
        AND: [
          { payload: { path: ['discordId'], equals: request.discordId } },
          { payload: { path: ['toGrade'], equals: request.toGrade } },
        ],
      },
      select: { id: true },
    });
    if (existing) throw new Refused(`${request.employeeName} : montée déjà envoyée cette semaine.`);
  }
  await tx.botRequest.createMany({
    data: requests.map((request) => ({ kind: PROMOTE_KIND, payload: payload(request) })),
  });
}

/** Lance l'opération ; un refus devient un message pour la page, le reste remonte. */
async function attempt(run: () => Promise<unknown>): Promise<Result> {
  try {
    await run();
    return { ok: true };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.message };
    throw error;
  }
}

/** Une montée, avec son annonce seule (bouton de la ligne). */
export function queuePromotion(db: Database, view: QuotasView, row: QuotaRow, actorId: string) {
  return attempt(async () => {
    const request = promotionOf(view, row, view.rules.promotionChannelId);
    await db.$transaction(async (tx) => {
      await createPromotions(tx, view.week.start, [request]);
      await audit(tx, {
        actorId,
        kind: 'employee_promoted',
        page: 'quotas',
        result: 'success',
        detail: {
          week: view.week.key,
          gameId: row.gameId,
          name: row.name,
          from: request.fromGrade,
          to: request.toGrade,
          bottles: row.bottles,
        },
      });
    });
  });
}

/**
 * Montée groupée (ADR 0012) : les montées sans annonce individuelle, puis une seule annonce ;
 * vinbot les fait dans cet ordre. Le message réglé est gardé pour la prochaine fois.
 */
export function queuePromotions(
  db: Database,
  view: QuotasView,
  rows: QuotaRow[],
  template: string,
  actorId: string,
) {
  return attempt(async () => {
    const channelId = view.rules.promotionChannelId;
    if (!channelId) {
      throw new Refused('Indique l’ID du salon d’annonce des grades dans « Réglages des grades ».');
    }
    if (!rows.length) throw new Refused('Coche au moins une personne à monter de grade.');
    const promoted = rows.map((row) => {
      const request = promotionOf(view, row, null);
      const person = {
        name: row.name,
        discordId: request.discordId,
        order: row.promotion!.order,
        grade: request.toGrade,
        emoji: request.ticketEmoji,
      };
      return { request, person };
    });
    const requests = promoted.map(({ request }) => request);
    const list = promotionList(
      promoted.map(({ person }) => person),
      (person) => `<@${person.discordId}>`,
    );
    const announcement = announcementSchema.safeParse({
      channelId,
      content: promotionMessage(template, list),
      mentionIds: requests.map((request) => request.discordId),
    });
    if (!announcement.success) {
      throw new Refused('Annonce trop longue (8 000 caractères et 100 promus au plus).');
    }
    await db.$transaction(async (tx) => {
      await createPromotions(tx, view.week.start, requests);
      await tx.botRequest.create({
        data: { kind: ANNOUNCE_KIND, payload: payload(announcement.data) },
      });
      if (template.trim()) {
        await writeSetting(tx, PROMOTION_MESSAGE_KEY, template);
      }
      await audit(tx, {
        actorId,
        kind: 'employees_promoted',
        page: 'quotas',
        result: 'success',
        detail: {
          week: view.week.key,
          promotions: requests.map(({ employeeName, fromGrade, toGrade }) => ({
            name: employeeName,
            from: fromGrade,
            to: toGrade,
          })),
        },
      });
    });
  });
}

/**
 * Montée annulée (la personne ne veut pas monter, ou essai). Pas encore prise par vinbot : elle
 * est retirée. Déjà prise ou faite : vinbot remet le grade actuel (rôles, ticket), sans annonce.
 * Tout se décide dans la transaction : vinbot peut la prendre entre la lecture et l'écriture.
 */
export function cancelPromotion(db: Database, view: QuotasView, row: QuotaRow, actorId: string) {
  return attempt(async () => {
    const promotion = row.promotion;
    if (!promotion?.sent || !row.discordId) {
      throw new Refused('Aucune montée envoyée à annuler pour cette personne.');
    }
    const id = BigInt(promotion.sent.id);
    const discordId = row.discordId;
    const back = promotion.current;
    await db.$transaction(async (tx) => {
      // Une instruction : vinbot ne peut plus la réserver (game-sync revérifie le type), et on sait
      // s'il l'avait déjà prise. Déjà annulée (page restée ouverte) : rien.
      const [cancelled] = await tx.botRequest.updateManyAndReturn({
        where: { id, kind: PROMOTE_KIND },
        data: { kind: CANCELLED_KIND },
        select: { claimedAt: true, doneAt: true },
      });
      if (!cancelled) throw new Refused('Aucune montée envoyée à annuler pour cette personne.');
      if (cancelled.claimedAt || cancelled.doneAt) {
        if (!withRole(back)) {
          throw new Refused(
            `Rôle Discord du grade « ${back?.name ?? row.grade ?? '?'} » à choisir dans les réglages.`,
          );
        }
        const change = { from: promotion.target.name, to: back };
        const request = gradeChange(view.rules, row, discordId, change, null);
        await tx.botRequest.create({ data: { kind: PROMOTE_KIND, payload: payload(request) } });
      }
      await audit(tx, {
        actorId,
        kind: 'promotion_cancelled',
        page: 'quotas',
        result: 'success',
        detail: {
          week: view.week.key,
          gameId: row.gameId,
          name: row.name,
          to: promotion.target.name,
        },
      });
    });
  });
}
