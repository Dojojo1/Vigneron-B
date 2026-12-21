'use server';

import { staffRulesSchema } from '@heritage/contracts';
import type { Prisma } from '@heritage/database';

import { canOpen } from '@/server/access';
import { audit } from '@/server/audit';
import { announce } from '@/server/live';
import { text } from '@/server/input';
import { requireDatabase, requireMember } from '@/server/session';
import {
  cancelPromotion as cancel,
  queuePromotion,
  queuePromotions,
} from '@/server/staff/promotion-store';
import { parseAccountingSheet, sheetRowSchema, type SheetRow } from '@/server/staff/sheet';
import {
  quotasPage,
  readStaffRules,
  paidKey,
  readSheetPaid,
  sheetKey,
  weekBounds,
  writeStaffRules,
} from '@/server/staff/views';
import { writeSetting } from '@/server/settings-store';
import { parseBalance, writeDotWeek } from '@/server/staff/dot-week';
import { writeSalaryFix } from '@/server/staff/salary-fix';

/** Actions des pages Employés, Quotas & grades et Comptabilité (ADR 0008). */

export type StaffResult = { ok: true } | { ok: false; error: string };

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
/** Libellé de chaque case de la page Réglages des grades, pour dire laquelle est refusée. */
const RULE_FIELDS: Record<string, string> = {
  name: 'Grade en jeu',
  minimum: 'Minimum',
  promoteAt: 'Palier',
  next: 'Grade suivant',
  salary: 'Salaire fixe',
  bonus: 'Prime fixe',
  perRecruit: 'Par recrutement',
  perBottle: 'Par bouteille',
  salesPercent: '% des factures',
  ticketEmoji: 'Emoji du ticket',
};

/** Réglage refusé, dit comme sur la page : « Vendeur, case Salaire fixe : valeur refusée. » */
function rulesProblem(input: unknown, path: readonly PropertyKey[] = []) {
  const [section, index, field] = path;
  if (section !== 'grades' || typeof index !== 'number') {
    return 'Réglages refusés : une valeur des réglages communs n’est pas valable.';
  }
  const grades = (input as { grades?: { name?: unknown }[] }).grades;
  const name = typeof grades?.[index]?.name === 'string' ? grades[index].name : `n° ${index + 1}`;
  const label = typeof field === 'string' ? RULE_FIELDS[field] : undefined;
  return `Grade « ${name} »${label ? `, case ${label}` : ''} : valeur refusée (nombre trop grand ou mal écrit).`;
}

export async function saveStaffRules(input: unknown): Promise<StaffResult> {
  const { member } = await requireMember('grades');
  const parsed = staffRulesSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: rulesProblem(input, parsed.error.issues[0]?.path) };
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

/**
 * Salaire d'une ligne de la fiche fixé à la main pour la semaine ; un montant vide rend le salaire
 * calculé. Plafond et report du barème DOT s'appliquent toujours.
 */
export async function saveSalaryFix(input: {
  week: string;
  key: string;
  amount: string;
  note: string;
}): Promise<StaffResult> {
  const { member } = await requireMember('accounting');
  const week = weekBounds(text(input?.week, 10));
  if (week.key !== text(input?.week, 10)) return { ok: false, error: 'Semaine invalide.' };
  const key = text(input?.key, 120);
  if (!key) return { ok: false, error: 'Ligne inconnue.' };
  const raw = text(input?.amount, 20).replace(/[\s.$\u00a0\u202f]/g, '');
  if (raw && !/^\d{1,10}$/.test(raw)) return { ok: false, error: 'Montant invalide.' };
  const note = text(input?.note, 200);
  const fix = raw ? { amount: Number(raw), note } : null;
  if (fix && fix.amount > 1_000_000_000) return { ok: false, error: 'Montant trop grand.' };
  const db = requireDatabase();
  await db.$transaction(async (tx) => {
    const before = await writeSalaryFix(tx, week.key, key, fix);
    await audit(tx, {
      actorId: member.id,
      kind: 'salary_fixed',
      page: 'accounting',
      result: 'success',
      detail: { week: week.key, line: key, before, after: fix?.amount ?? null, note },
    });
  });
  announce('domain');
  return { ok: true };
}

/** Enregistre les lignes de la fiche de compta d'une semaine ; aucune ligne l'efface. */
async function storeSheet(
  actorId: string,
  week: string,
  rows: SheetRow[],
  kind: 'accounting_sheet_saved' | 'accounting_sheet_edited',
  detail: Record<string, number>,
) {
  const db = requireDatabase();
  const key = sheetKey(week);
  await db.$transaction(async (tx) => {
    if (rows.length) {
      await writeSetting(tx, key, { rows });
    } else {
      await tx.setting.deleteMany({ where: { key } });
    }
    await audit(tx, {
      actorId,
      kind,
      page: 'accounting',
      result: 'success',
      detail: { week, rows: rows.length, ...detail },
    });
  });
  announce('domain');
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
  await storeSheet(member.id, week.key, rows, 'accounting_sheet_saved', { skipped });
  return { ok: true };
}

const editedSheetSchema = sheetRowSchema.array().max(300);

/** Fiche de compta corrigée dans le tableau de la page : elle remplace la fiche de la semaine. */
export async function editAccountingSheet(input: {
  week: string;
  rows: unknown;
}): Promise<StaffResult> {
  const { member } = await requireMember('accounting');
  const week = weekBounds(text(input?.week, 10));
  if (week.key !== text(input?.week, 10)) return { ok: false, error: 'Semaine invalide.' };
  const parsed = editedSheetSchema.safeParse(input?.rows);
  if (!parsed.success) {
    return { ok: false, error: 'Fiche illisible : un nom manque ou un montant est invalide.' };
  }
  const rows = parsed.data.map((row) => ({
    ...row,
    name: row.name.trim(),
    rank: row.rank.trim() === '-' ? '' : row.rank.trim(),
  }));
  if (rows.some((row) => !row.name)) return { ok: false, error: 'Chaque ligne doit avoir un nom.' };
  await storeSheet(member.id, week.key, rows, 'accounting_sheet_edited', {});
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
    await writeSetting(tx, key, { keys: [...kept].slice(0, 500) });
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

/** Solde réel du compte en fin de semaine et note pour la DOT (contrôle du compte, Barème DOT). */
export async function saveDotWeek(input: {
  week: string;
  balance: string;
  note: string;
}): Promise<StaffResult> {
  const { member } = await requireMember('accounting');
  const week = weekBounds(text(input?.week, 10));
  if (week.key !== text(input?.week, 10)) return { ok: false, error: 'Semaine invalide.' };
  const balance = parseBalance(
    typeof input?.balance === 'string' ? input.balance.slice(0, 40) : '',
  );
  if (balance === 'invalid') {
    return { ok: false, error: 'Solde illisible : écris seulement le montant, par ex. 6 124 382.' };
  }
  const note = typeof input?.note === 'string' ? input.note.trim().slice(0, 2000) : '';
  const db = requireDatabase();
  await db.$transaction(async (tx) => {
    await writeDotWeek(tx, week.key, { balance, note });
    await audit(tx, {
      actorId: member.id,
      kind: 'dot_week_saved',
      page: 'accounting',
      result: 'success',
      detail: { week: week.key, balance, note: note.length },
    });
  });
  announce('domain');
  return { ok: true };
}

/**
 * Montées de grade (ADR 0008, 0012) : propriétaire, ou rôle autorisé par la case « Valider les
 * montées de grade » du Conseil des Accès. Les règles sont dans server/staff/promotion-store.
 */
async function promotionContext(week: unknown) {
  const { member, access } = await requireMember('quotas');
  if (access.kind !== 'owner' && !canOpen(access, 'promote')) return null;
  const db = requireDatabase();
  return { db, actorId: member.id, view: await quotasPage(db, text(week, 10)) };
}
const NO_PROMOTE: StaffResult = {
  ok: false,
  error: 'Droit « Valider les montées de grade » requis (Conseil des Accès).',
};
const NO_EMPLOYEE: StaffResult = { ok: false, error: 'Employé introuvable.' };

/** Une montée : rôles, ticket perso rangé et renommé, annonce seule. */
export async function promoteEmployee(input: {
  week: string;
  gameId: string;
}): Promise<StaffResult> {
  const context = await promotionContext(input?.week);
  if (!context) return NO_PROMOTE;
  const row = context.view.rows.find((item) => item.gameId === text(input?.gameId, 12));
  if (!row) return NO_EMPLOYEE;
  const result = await queuePromotion(context.db, context.view, row, context.actorId);
  if (result.ok) announce('domain', 'bot', 'grades');
  return result;
}

/** Montée groupée des promus cochés, puis une seule annonce avec le message réglé. */
export async function promoteAll(input: {
  week: string;
  gameIds: string[];
  message: string;
}): Promise<StaffResult> {
  const context = await promotionContext(input?.week);
  if (!context) return NO_PROMOTE;
  const wanted = new Set(
    (Array.isArray(input?.gameIds) ? input.gameIds : []).map((id) => text(id, 12)),
  );
  const rows = context.view.rows.filter((row) => wanted.has(row.gameId));
  const template = text(input?.message, 6000);
  const result = await queuePromotions(context.db, context.view, rows, template, context.actorId);
  if (result.ok) announce('domain', 'bot', 'grades');
  return result;
}

/** Montée annulée : retirée, ou ancien grade remis par vinbot ; la personne redevient proposée. */
export async function cancelPromotion(input: {
  week: string;
  gameId: string;
}): Promise<StaffResult> {
  const context = await promotionContext(input?.week);
  if (!context) return NO_PROMOTE;
  const row = context.view.rows.find((item) => item.gameId === text(input?.gameId, 12));
  if (!row) return NO_EMPLOYEE;
  const result = await cancel(context.db, context.view, row, context.actorId);
  if (result.ok) announce('domain', 'bot', 'grades');
  return result;
}
