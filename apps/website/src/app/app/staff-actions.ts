'use server';

import { staffRulesSchema, type Announcement, type PromotionRequest } from '@heritage/contracts';
import type { Prisma } from '@heritage/database';

import { canOpen } from '@/server/access';
import { audit } from '@/server/audit';
import { announce } from '@/server/live';
import { requireDatabase, requireMember } from '@/server/session';
import { promotionList, promotionMessage, type PromotedPerson } from '@/server/staff/promotion';
import { parseAccountingSheet } from '@/server/staff/sheet';
import {
  quotasPage,
  readStaffRules,
  paidKey,
  PROMOTION_MESSAGE_KEY,
  readSheetPaid,
  type QuotasView,
  sheetKey,
  weekBounds,
  writeStaffRules,
} from '@/server/staff/views';

/** Actions des pages Employés, Quotas & grades et Comptabilité (ADR 0008). */

export type StaffResult = { ok: true } | { ok: false; error: string };

const OWNER_ONLY = 'Cet accès est réservé à l’administrateur suprême.';
const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

export interface EmployeeInput {
  gameId: string;
  name: string;
  discordId: string;
  /** Grade en jeu corrigé à la main ; le prochain log de grade le remplace. */
  gameGrade?: string;
  note: string;
  active: boolean;
  /** Vrai pour ajouter un employé absent des logs. */
  create: boolean;
}

/** Ajoute ou corrige un employé : nom, compte Discord, note, présence dans l'entreprise. */
export async function saveEmployee(input: EmployeeInput): Promise<StaffResult> {
  const { member } = await requireMember('staff');
  const gameId = text(input?.gameId, 12);
  const name = text(input?.name, 100);
  const discordId = text(input?.discordId, 20);
  const note = text(input?.note, 500);
  const gameGrade = text(input?.gameGrade, 60);
  if (!/^\d{1,12}$/.test(gameId)) return { ok: false, error: 'ID en jeu invalide (chiffres).' };
  if (!name) return { ok: false, error: 'Indique le nom en jeu.' };
  if (discordId && !/^\d{17,20}$/.test(discordId)) {
    return { ok: false, error: 'ID Discord invalide (17 à 20 chiffres).' };
  }
  const db = requireDatabase();
  const existing = await db.employee.findUnique({ where: { gameId } });
  if (input.create && existing) return { ok: false, error: 'Cet ID en jeu existe déjà.' };
  if (!input.create && !existing) return { ok: false, error: 'Employé introuvable.' };
  const active = input.active !== false;
  const data = {
    name,
    discordId: discordId || null,
    gameGrade: gameGrade || null,
    // Grade corrigé à la main : seul un log plus récent le remplacera.
    ...((existing?.gameGrade ?? null) !== (gameGrade || null) ? { gradeAt: new Date() } : {}),
    note: note || null,
    active,
    ...(existing && existing.active !== active ? { leftAt: active ? null : new Date() } : {}),
    // Un nouveau compte Discord : ses rôles arriveront à la prochaine synchronisation du bot. Choisi à
    // la main, il n'est plus remplacé par celui des logs ; vidé, les logs peuvent le remplir à nouveau.
    ...(existing && existing.discordId !== (discordId || null)
      ? { discordRoles: [], onServer: null, discordLocked: Boolean(discordId) }
      : {}),
    ...(!existing && discordId ? { discordLocked: true } : {}),
  };
  await db.$transaction(async (tx) => {
    if (existing) await tx.employee.update({ where: { gameId }, data });
    else await tx.employee.create({ data: { gameId, ...data } });
    await audit(tx, {
      actorId: member.id,
      kind: existing ? 'employee_updated' : 'employee_created',
      page: 'staff',
      result: 'success',
      detail: {
        gameId,
        before: existing
          ? {
              name: existing.name,
              discordId: existing.discordId,
              gameGrade: existing.gameGrade,
              active: existing.active,
            }
          : null,
        after: { name, discordId: discordId || null, gameGrade: gameGrade || null, active },
      },
    });
  });
  announce('domain');
  return { ok: true };
}

/** Grades, quotas, primes et salon d'annonce : propriétaire seulement. */
export async function saveStaffRules(input: unknown): Promise<StaffResult> {
  const { member, access } = await requireMember('quotas');
  if (access.kind !== 'owner') return { ok: false, error: OWNER_ONLY };
  const parsed = staffRulesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Réglages invalides : vérifie les nombres.' };
  const roles = parsed.data.grades.flatMap((grade) => (grade.roleId ? [grade.roleId] : []));
  if (new Set(roles).size !== roles.length) {
    return { ok: false, error: 'Un même rôle est choisi pour deux grades.' };
  }
  const db = requireDatabase();
  await db.$transaction(async (tx) => {
    const before = await readStaffRules(tx);
    await writeStaffRules(tx, parsed.data);
    await audit(tx, {
      actorId: member.id,
      kind: 'staff_rules_updated',
      page: 'quotas',
      result: 'success',
      detail: {
        before: before as unknown as Prisma.InputJsonObject,
        after: parsed.data as unknown as Prisma.InputJsonObject,
      },
    });
  });
  announce('domain');
  return { ok: true };
}

/** Correction de la prime d'un employé pour une semaine (positive ou négative, 0 pour l'effacer). */
export async function saveBonusAdjustment(input: {
  week: string;
  gameId: string;
  amount: string;
  note: string;
}): Promise<StaffResult> {
  const { member } = await requireMember('accounting');
  const week = weekBounds(text(input?.week, 10));
  if (week.key !== text(input?.week, 10)) return { ok: false, error: 'Semaine invalide.' };
  const gameId = text(input?.gameId, 12);
  const raw = text(input?.amount, 20).replace(/[\s.$]/g, '');
  if (!/^-?\d{1,10}$/.test(raw)) return { ok: false, error: 'Montant invalide.' };
  const amount = Number(raw);
  const note = text(input?.note, 200);
  const db = requireDatabase();
  if (!(await db.employee.findUnique({ where: { gameId } }))) {
    return { ok: false, error: 'Employé introuvable.' };
  }
  await db.$transaction(async (tx) => {
    const key = { weekStart_gameId: { weekStart: week.key, gameId } };
    const before = await tx.bonusAdjustment.findUnique({ where: key });
    if (amount === 0) {
      if (before) await tx.bonusAdjustment.delete({ where: key });
    } else {
      await tx.bonusAdjustment.upsert({
        where: key,
        create: {
          weekStart: week.key,
          gameId,
          amount: BigInt(amount),
          note: note || null,
          updatedBy: member.id,
        },
        update: { amount: BigInt(amount), note: note || null, updatedBy: member.id },
      });
    }
    await audit(tx, {
      actorId: member.id,
      kind: 'bonus_adjusted',
      page: 'accounting',
      result: 'success',
      detail: {
        week: week.key,
        gameId,
        before: before ? Number(before.amount) : 0,
        after: amount,
        note,
      },
    });
  });
  announce('domain');
  return { ok: true };
}

/** Fiche de compta du jeu collée pour une semaine ; une fiche vide l'efface. */
export async function saveAccountingSheet(input: {
  week: string;
  text: string;
}): Promise<StaffResult> {
  const { member } = await requireMember('accounting');
  const week = weekBounds(text(input?.week, 10));
  if (week.key !== text(input?.week, 10)) return { ok: false, error: 'Semaine invalide.' };
  const raw = typeof input?.text === 'string' ? input.text.slice(0, 200_000) : '';
  const { rows, skipped } = parseAccountingSheet(raw);
  if (raw.trim() && !rows.length) {
    return { ok: false, error: 'Aucune ligne reconnue : colle la fiche avec ses colonnes.' };
  }
  const db = requireDatabase();
  const key = sheetKey(week.key);
  await db.$transaction(async (tx) => {
    if (rows.length) {
      const value = { rows } as unknown as Prisma.InputJsonObject;
      await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    } else {
      await tx.setting.deleteMany({ where: { key } });
    }
    await audit(tx, {
      actorId: member.id,
      kind: 'accounting_sheet_saved',
      page: 'accounting',
      result: 'success',
      detail: { week: week.key, rows: rows.length, skipped },
    });
  });
  announce('domain');
  return { ok: true };
}

/** Case « Versé » d'une ligne de la fiche de compta, pour suivre les versements faits à la main. */
export async function setSheetPaid(input: {
  week: string;
  key: string;
  paid: boolean;
}): Promise<StaffResult> {
  const { member } = await requireMember('accounting');
  const week = weekBounds(text(input?.week, 10));
  if (week.key !== text(input?.week, 10)) return { ok: false, error: 'Semaine invalide.' };
  const lineKey = text(input?.key, 120);
  if (!lineKey) return { ok: false, error: 'Ligne inconnue.' };
  const db = requireDatabase();
  const key = paidKey(week.key);
  await db.$transaction(async (tx) => {
    const kept = new Set(await readSheetPaid(tx, week.key));
    if (input.paid) kept.add(lineKey);
    else kept.delete(lineKey);
    const value = { keys: [...kept].slice(0, 500) } as unknown as Prisma.InputJsonObject;
    await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    await audit(tx, {
      actorId: member.id,
      kind: 'accounting_paid',
      page: 'accounting',
      result: 'success',
      detail: { week: week.key, line: lineKey, paid: Boolean(input.paid) },
    });
  });
  announce('domain');
  return { ok: true };
}

type QuotaRow = QuotasView['rows'][number];

/** Demande de montée pour vinbot : rôles, ticket perso rangé et renommé, annonce seule ou non. */
function promotionRequest(
  view: QuotasView,
  row: QuotaRow,
  alone: boolean,
): { request: PromotionRequest } | { error: string } {
  const promotion = row.promotion;
  if (!promotion || row.gradeIndex === null) {
    return { error: `${row.name} n’est plus proposé pour une montée de grade.` };
  }
  if (promotion.problem || !row.discordId || !promotion.roleId) {
    return { error: `${row.name} : ${promotion.problem ?? 'montée impossible'}.` };
  }
  const target = view.rules.grades[promotion.order]!;
  return {
    request: {
      discordId: row.discordId,
      removeRoleIds: view.rules.grades
        .filter((grade) => grade !== target && grade.roleId)
        .map((grade) => grade.roleId!),
      addRoleId: promotion.roleId,
      channelId: alone ? view.rules.promotionChannelId : null,
      employeeName: row.name,
      fromGrade: row.grade ?? '',
      toGrade: target.name,
      bottles: row.bottles,
      ticketCategoryId: promotion.ticketCategoryId,
      ticketEmoji: promotion.emoji,
      revert: false,
      cancelledAt: null,
    },
  };
}

async function requirePromoter() {
  const session = await requireMember('quotas');
  if (session.access.kind !== 'owner' && !canOpen(session.access, 'promote')) return null;
  return session;
}
const NO_PROMOTE = 'Droit « Valider les montées de grade » requis (Conseil des Accès).';

/**
 * Montée de grade validée : le site vérifie la proposition, puis demande au bot de changer les
 * rôles, de ranger le ticket perso et d'annoncer. Propriétaire, ou rôle autorisé dans le Conseil.
 */
export async function promoteEmployee(input: {
  week: string;
  gameId: string;
}): Promise<StaffResult> {
  const session = await requirePromoter();
  if (!session) return { ok: false, error: NO_PROMOTE };
  const db = requireDatabase();
  const view = await quotasPage(db, text(input?.week, 10));
  const row = view.rows.find((item) => item.gameId === text(input?.gameId, 12));
  if (!row) return { ok: false, error: 'Employé introuvable.' };
  const built = promotionRequest(view, row, true);
  if ('error' in built) return { ok: false, error: built.error };
  const request = built.request;
  await db.$transaction(async (tx) => {
    // Le même clic envoyé deux fois ne crée qu'une demande en attente.
    const pending = await tx.botRequest.findFirst({
      where: {
        kind: 'promote',
        doneAt: null,
        error: null,
        payload: { path: ['discordId'], equals: request.discordId },
      },
    });
    if (pending) return;
    await tx.botRequest.create({
      data: { kind: 'promote', payload: request as unknown as Prisma.InputJsonObject },
    });
    await audit(tx, {
      actorId: session.member.id,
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
  announce('domain', 'bot', 'grades');
  return { ok: true };
}

/**
 * Montée annulée (la personne ne veut pas monter, ou essai) : pas encore prise par vinbot, elle
 * est simplement retirée ; sinon vinbot remet l'ancien grade (rôles, catégorie et emoji du ticket),
 * sans annonce. La personne redevient proposée.
 */
export async function cancelPromotion(input: {
  week: string;
  gameId: string;
}): Promise<StaffResult> {
  const session = await requirePromoter();
  if (!session) return { ok: false, error: NO_PROMOTE };
  const db = requireDatabase();
  const view = await quotasPage(db, text(input?.week, 10));
  const row = view.rows.find((item) => item.gameId === text(input?.gameId, 12));
  const promotion = row?.promotion;
  if (!row || !promotion?.sent || !row.discordId) {
    return { ok: false, error: 'Aucune montée envoyée à annuler pour cette personne.' };
  }
  const target = view.rules.grades[promotion.order]!;
  const current = row.gradeIndex === null ? null : view.rules.grades[row.gradeIndex];
  const sent = (
    await db.botRequest.findMany({
      where: {
        kind: 'promote',
        error: null,
        createdAt: { gte: view.week.start },
        payload: { path: ['discordId'], equals: row.discordId },
      },
      orderBy: { id: 'desc' },
    })
  ).find((request) => {
    const payload = request.payload as Partial<PromotionRequest>;
    return !payload.revert && !payload.cancelledAt && payload.toGrade === target.name;
  });
  if (!sent) return { ok: false, error: 'Montée introuvable : recharge la page.' };
  const untouched = !sent.doneAt && !sent.claimedAt;
  if (!untouched && (!current?.roleId || !promotion.back?.roleId)) {
    return {
      ok: false,
      error: `Rôle Discord du grade « ${current?.name ?? row.grade ?? '?'} » à choisir dans les réglages.`,
    };
  }
  const now = new Date();
  await db.$transaction(async (tx) => {
    const payload = {
      ...(sent.payload as Prisma.JsonObject),
      cancelledAt: now.toISOString(),
    };
    await tx.botRequest.update({
      where: { id: sent.id },
      // Pas encore prise : vinbot ne la recevra jamais.
      data: untouched ? { payload, doneAt: now } : { payload },
    });
    if (!untouched) {
      const back: PromotionRequest = {
        discordId: row.discordId!,
        removeRoleIds: view.rules.grades
          .filter((grade) => grade !== current && grade.roleId)
          .map((grade) => grade.roleId!),
        addRoleId: current!.roleId!,
        channelId: null,
        employeeName: row.name,
        fromGrade: target.name,
        toGrade: current!.name,
        bottles: row.bottles,
        ticketCategoryId: promotion.back!.ticketCategoryId,
        ticketEmoji: promotion.back!.emoji,
        revert: true,
        cancelledAt: null,
      };
      await tx.botRequest.create({
        data: { kind: 'promote', payload: back as unknown as Prisma.InputJsonObject },
      });
    }
    await audit(tx, {
      actorId: session.member.id,
      kind: 'promotion_cancelled',
      page: 'quotas',
      result: 'success',
      detail: { week: view.week.key, gameId: row.gameId, name: row.name, to: target.name },
    });
  });
  announce('domain', 'bot', 'grades');
  return { ok: true };
}

/**
 * Montée de grade groupée (ADR 0012) : tous les promus cochés d'un coup (rôles, ticket rangé et
 * renommé), puis une seule annonce dans le salon des grades avec le message réglé, gardé pour la
 * prochaine fois.
 */
export async function promoteAll(input: {
  week: string;
  gameIds: string[];
  message: string;
}): Promise<StaffResult> {
  const session = await requirePromoter();
  if (!session) return { ok: false, error: NO_PROMOTE };
  const db = requireDatabase();
  const view = await quotasPage(db, text(input?.week, 10));
  const channelId = view.rules.promotionChannelId;
  if (!channelId) {
    return {
      ok: false,
      error: 'Indique l’ID du salon d’annonce des grades dans « Réglages des grades ».',
    };
  }
  const wanted = new Set(
    (Array.isArray(input?.gameIds) ? input.gameIds : []).map((id) => text(id, 12)),
  );
  const rows = view.rows.filter((row) => wanted.has(row.gameId));
  if (!rows.length) return { ok: false, error: 'Coche au moins une personne à monter de grade.' };
  const requests: PromotionRequest[] = [];
  const people: PromotedPerson[] = [];
  for (const row of rows) {
    if (row.promotion?.sent) {
      return { ok: false, error: `${row.name} : montée déjà envoyée cette semaine.` };
    }
    const built = promotionRequest(view, row, false);
    if ('error' in built) return { ok: false, error: built.error };
    requests.push(built.request);
    people.push({
      name: row.name,
      discordId: built.request.discordId,
      order: row.promotion!.order,
      grade: built.request.toGrade,
      emoji: row.promotion!.emoji,
    });
  }
  const template = typeof input?.message === 'string' ? input.message.trim().slice(0, 6000) : '';
  const content = promotionMessage(
    template,
    promotionList(people, (person) => `<@${person.discordId}>`),
  );
  if (content.length > 8000)
    return { ok: false, error: 'Message trop long (8 000 caractères au plus).' };
  const announcement: Announcement = {
    channelId,
    content,
    mentionIds: people.map((person) => person.discordId).slice(0, 100),
  };
  await db.$transaction(async (tx) => {
    // Rôles et tickets d'abord, l'annonce ensuite : vinbot les fait dans cet ordre.
    await tx.botRequest.createMany({
      data: requests.map((request) => ({
        kind: 'promote',
        payload: request as unknown as Prisma.InputJsonObject,
      })),
    });
    await tx.botRequest.create({
      data: { kind: 'announce', payload: announcement as unknown as Prisma.InputJsonObject },
    });
    if (template) {
      await tx.setting.upsert({
        where: { key: PROMOTION_MESSAGE_KEY },
        create: { key: PROMOTION_MESSAGE_KEY, value: template },
        update: { value: template },
      });
    }
    await audit(tx, {
      actorId: session.member.id,
      kind: 'employees_promoted',
      page: 'quotas',
      result: 'success',
      detail: {
        week: view.week.key,
        promotions: requests.map((request) => ({
          name: request.employeeName,
          from: request.fromGrade,
          to: request.toGrade,
        })),
      },
    });
  });
  announce('domain', 'bot', 'grades');
  return { ok: true };
}
