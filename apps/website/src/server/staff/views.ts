import 'server-only';
import { gameCategorySchema, staffRulesSchema, type StaffRules } from '@heritage/contracts';
import type { Database, Transaction } from '@heritage/database';

import {
  addDays,
  brusselsDay,
  brusselsInstant,
  isoDay,
  isoWeek,
  mondayOf,
  parseIsoDay,
} from '../domain/time';
import { nameKey } from './parse';
import { mergeSheet, rankLines, sheetRowSchema, sheetText, type SheetRow } from './sheet';
import { CARRY_START_WEEK, carryOutOf, payroll, type Carry } from './payroll';
import { weekDeclaration } from './declaration-store';
import { accountAfterPay, accountCheck, readDotWeek } from './dot-week';
import type { StatementTab } from './statement';
import { ticketEmoji } from './promotion';
import {
  PROMOTE_KIND,
  readPromotionMessage,
  sentKey,
  sentPromotions,
  type GradeTarget,
} from './promotion-store';
import { bracketMargin, deductibleShare, weekProfit, type TaxBracket } from './tax';
import { matchPayments } from './payments';
import { readPayFixes } from './pay-fix';
import {
  findGrade,
  gradeRank,
  gradesFromLogs,
  leaderOf,
  staffWeek,
  type EmployeeWeek,
  type WeekLog,
} from './week';
import { readSetting, writeSetting } from '../settings-store';

/** Pages Employés, Quotas & grades, Recrutements et Comptabilité (ADR 0008). */

export const STAFF_RULES_KEY = 'staffRules';
/** Catégories du serveur de l'entreprise, envoyées par vinbot. */
export const CATEGORIES_KEY = 'gameCategories';

export function readStaffRules(db: Database | Transaction): Promise<StaffRules> {
  return readSetting(db, STAFF_RULES_KEY, staffRulesSchema, () => staffRulesSchema.parse({}));
}

/** Catégories du serveur de l'entreprise (envoyées par vinbot), dans l'ordre du serveur. */
export async function readGameCategories(db: Database) {
  const categories = await readSetting(db, CATEGORIES_KEY, gameCategorySchema.array(), () => []);
  return categories.sort((a, b) => a.position - b.position).map(({ id, name }) => ({ id, name }));
}

export async function writeStaffRules(tx: Transaction, rules: StaffRules) {
  await writeSetting(tx, STAFF_RULES_KEY, staffRulesSchema.parse(rules));
}

/** Lignes de la fiche de compta cochées « Versé » pour une semaine (repères `SheetLine.key`). */
export const paidKey = (week: string) => `accountingPaid:${week}`;

export async function readSheetPaid(db: Database | Transaction, week: string) {
  const row = await db.setting.findUnique({ where: { key: paidKey(week) } });
  const keys = (row?.value as { keys?: unknown } | undefined)?.keys;
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : [];
}

/** Fiche de compta du jeu collée pour une semaine (lignes lues, sans les heures). */
export const sheetKey = (week: string) => `accountingSheet:${week}`;

export async function readAccountingSheet(db: Database | Transaction, week: string) {
  const row = await db.setting.findUnique({ where: { key: sheetKey(week) } });
  const value = row?.value as { rows?: unknown } | undefined;
  const parsed = sheetRowSchema.array().safeParse(value?.rows ?? []);
  return {
    rows: parsed.success ? parsed.data : ([] as SheetRow[]),
    savedAt: row?.updatedAt ?? null,
  };
}

export interface WeekBounds {
  key: string;
  start: Date;
  end: Date;
  previous: string;
  next: string | null;
  /** Numéro de la semaine dans l'année (semaine ISO : « 51 »). */
  number: number;
}

/** Semaine du lundi demandé (« 2026-12-14 »), sinon la semaine en cours, à Bruxelles. */
export function weekBounds(requested: string | undefined, now = new Date()): WeekBounds {
  const current = mondayOf(brusselsDay(now));
  const asked = parseIsoDay(requested);
  const monday = asked && mondayOf(asked) <= current ? mondayOf(asked) : current;
  const start = brusselsInstant(monday, 0, 0)!;
  const end = brusselsInstant(addDays(monday, 7), 0, 0)!;
  const following = addDays(monday, 7);
  return {
    key: isoDay(monday),
    start,
    end,
    previous: isoDay(addDays(monday, -7)),
    next: following <= current ? isoDay(following) : null,
    number: isoWeek(monday).week,
  };
}

/**
 * Paie d'une semaine : versée la semaine suivante (le lundi ou le mardi en général), donc les
 * salaires et primes versés du lundi qui suit au lundi d'après, à Bruxelles.
 */
export function payBounds(week: WeekBounds) {
  const monday = parseIsoDay(week.key)!;
  return { start: week.end, end: brusselsInstant(addDays(monday, 14), 0, 0)! };
}

const num = (value: bigint | null) => (value === null ? null : Number(value));

/** Reports de paie déjà calculés pendant une même page, par lundi de la semaine qui les donne. */
type CarryMemo = Map<string, Promise<ReadonlyMap<string, Carry>>>;

/**
 * Report de paie reçu par `week` (payroll.ts) : le surplus de la semaine passée, calculée de la même
 * façon depuis la S51.
 */
function carryInto(
  db: Database,
  week: WeekBounds,
  now: Date,
  memo: CarryMemo,
): Promise<ReadonlyMap<string, Carry>> {
  if (week.previous < CARRY_START_WEEK) return Promise.resolve(new Map());
  let carry = memo.get(week.previous);
  if (!carry) {
    carry = weekData(db, weekBounds(week.previous, now), now, memo).then((data) => data.carryOut);
    memo.set(week.previous, carry);
  }
  return carry;
}

async function weekData(db: Database, week: WeekBounds, now: Date, memo: CarryMemo = new Map()) {
  const [current, gradeLogs, logs, rules, adjustments, payFixes] = await Promise.all([
    db.employee.findMany(),
    db.gameLog.findMany({
      where: { eventAt: { lt: week.end }, kind: { in: ['hire', 'grade'] } },
      select: { kind: true, eventAt: true, targetGameId: true, details: true },
    }),
    db.gameLog.findMany({
      where: {
        eventAt: { gte: week.start, lt: week.end },
        kind: { in: ['wine-sale', 'invoice', 'hire', 'service-start', 'service-end'] },
      },
      select: {
        kind: true,
        eventAt: true,
        actorGameId: true,
        targetGameId: true,
        amount: true,
        quantity: true,
      },
    }),
    readStaffRules(db),
    db.bonusAdjustment.findMany({ where: { weekStart: week.key } }),
    readPayFixes(db, week.key),
  ]);
  // Grade tenu à la fin de la semaine : une montée faite après ne change ni la prime, ni le quota,
  // ni le salaire de cette semaine. Sans log d'avant, le grade actuel.
  const weekGrades = gradesFromLogs(gradeLogs);
  const employees = current.map((employee) => ({
    ...employee,
    gameGrade: weekGrades.get(employee.gameId) ?? employee.gameGrade,
  }));
  // Colonne « Factures » de la fiche du jeu collée, rattachée aux employés par leur nom.
  const sheet = await readAccountingSheet(db, week.key);
  const invoicesByName = new Map(sheet.rows.map((row) => [nameKey(row.name), row.invoices]));
  const sales = new Map<string, number>();
  for (const employee of employees) {
    const value = invoicesByName.get(nameKey(employee.name));
    if (value !== undefined) sales.set(employee.gameId, value);
  }
  const measured = staffWeek({
    start: week.start,
    end: week.end,
    now,
    employees,
    logs: logs.map((log): WeekLog => ({ ...log, amount: num(log.amount) })),
    rules,
    sales,
    adjustments: new Map(adjustments.map((row) => [row.gameId, Number(row.amount)])),
  });
  const gameGrades = new Map(employees.map((employee) => [employee.gameId, employee.gameGrade]));
  const gradeOf = (row: EmployeeWeek) =>
    (row.gradeIndex !== null ? rules.grades[row.gradeIndex]?.name : null) ??
    gameGrades.get(row.gameId) ??
    null;
  const gradeSalary = (grade: string | null) => {
    if (leaderOf(grade)) return 0;
    const index = findGrade(rules, grade);
    return index === null ? 0 : (rules.grades[index]?.salary ?? 0);
  };

  // Bénéfice de la semaine (barème DOT) : il donne la prime du Patron et du Co-Patron.
  const declaration = await weekDeclaration(db, week);
  const kept = declaration.lines.filter((line) => !line.deleted);
  const tabTotal = (tab: StatementTab) =>
    kept
      .filter((line) => line.tab === tab)
      .reduce((total, line) => total + Math.abs(line.amount), 0);
  const preview = mergeSheet(
    sheet.rows,
    measured.map((row) => ({ ...row, grade: gradeOf(row) })),
    undefined,
    gradeSalary,
  );
  // Paie plafonnée par la tranche, avec le report de la semaine passée.
  const carryIn = await carryInto(db, week, now, memo);
  const primeToSalary = (grade: string | null) => {
    const index = findGrade(rules, grade);
    return index !== null && (rules.grades[index]?.primeToSalary ?? false);
  };
  const payAt = (row: TaxBracket | null) =>
    payroll(preview, row, carryIn, leaderOf, payFixes, primeToSalary);
  const computed = weekProfit({
    employeeRevenue: sheet.rows.reduce((total, row) => total + row.company, 0),
    income: tabTotal('income'),
    expenses: Math.round(
      kept
        .filter((line) => line.tab === 'deductible')
        .reduce((total, line) => total + Math.abs(line.amount) * deductibleShare(line.category), 0),
    ),
    salaries: (row) => payAt(row).reduce((total, line) => total + line.salary, 0),
  });
  // Ce que la Déclaration de la semaine apporte, et ce qu'elle contient sans entrer dans le calcul.
  const profit = {
    ...computed,
    declaration: {
      saved: declaration.rows.length > 0,
      lines: kept.length,
      incomeLines: kept.filter((line) => line.tab === 'income').length,
      deductibleLines: kept.filter((line) => line.tab === 'deductible').length,
      /** Retraits « #2 » : non déductibles. */
      /** Dépenses « #1 » au montant payé (le calcul n'en déduit que la part de leur catégorie). */
      deductibleSpent: tabTotal('deductible'),
      withdrawals: tabTotal('withdrawal'),
      grants: tabTotal('grant'),
      /** Lignes « Salaire / Prime » du relevé : déjà comptées par la fiche de compta. */
      paid: tabTotal('salary'),
    },
  };
  const lines = payAt(profit.bracket);
  // Prime versée (plafonnée, report compris) reprise par les pages Primes, Quotas et Employés.
  const paidById = new Map(lines.flatMap((line) => (line.gameId ? [[line.gameId, line]] : [])));
  const rows = measured.map((row): EmployeeWeek => {
    const line = paidById.get(row.gameId);
    if (!line) return row;
    return { ...row, bonus: { ...row.bonus, computed: line.prime, total: line.total } };
  });
  return {
    employees,
    rows,
    rules,
    adjustments,
    sheet,
    gradeOf,
    lines,
    carryOut: carryOutOf(lines),
    profit,
  };
}

async function gradeNames(db: Database, rules: StaffRules) {
  // Rôles du serveur de l'entreprise (envoyés par vinbot) pour les montées, grades en jeu connus.
  const [roles, held] = await Promise.all([
    db.gameRole.findMany({ select: { id: true, name: true, position: true } }),
    db.employee.findMany({
      where: { active: true, gameGrade: { not: null } },
      select: { gameGrade: true },
      distinct: ['gameGrade'],
    }),
  ]);
  return {
    roles: roles
      .sort((a, b) => b.position - a.position)
      .map((role) => ({ id: role.id, name: role.name })),
    grades: rules.grades.map((grade) => grade.name),
    known: held.map((row) => row.gameGrade!).sort((a, b) => a.localeCompare(b, 'fr')),
  };
}

export async function staffListPage(db: Database, now = new Date()) {
  const week = weekBounds(undefined, now);
  const { employees, rows, rules } = await weekData(db, week, now);
  const { grades } = await gradeNames(db, rules);
  const thisWeek = new Map(rows.map((row) => [row.gameId, row]));
  const names = new Map(employees.map((employee) => [employee.gameId, employee.name]));
  const lastService = await db.gameLog.groupBy({
    by: ['actorGameId'],
    where: { kind: 'service-start' },
    _max: { eventAt: true },
  });
  const lastSeen = new Map(lastService.map((row) => [row.actorGameId, row._max.eventAt]));
  const categories = await readGameCategories(db);
  return {
    categories,
    /** Salon des transcripts réglé : les tickets d'une catégorie peuvent être vidés. */
    canSweep: Boolean(rules.departures.transcriptChannelId),
    employees: employees
      .map((employee) => {
        const week = thisWeek.get(employee.gameId);
        return {
          gameId: employee.gameId,
          name: employee.name,
          discordId: employee.discordId,
          playerName: employee.playerName,
          onServer: employee.onServer,
          grade: week?.gradeIndex != null ? (grades[week.gradeIndex] ?? null) : null,
          gameGrade: employee.gameGrade,
          recruitedBy: employee.recruitedById ? (names.get(employee.recruitedById) ?? null) : null,
          hiredAt: employee.hiredAt?.getTime() ?? null,
          leftAt: employee.leftAt?.getTime() ?? null,
          active: employee.active,
          note: employee.note,
          lastService: lastSeen.get(employee.gameId)?.getTime() ?? null,
          bottles: week?.bottles ?? 0,
          serviceMs: week?.serviceMs ?? 0,
        };
      })
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) ||
          gradeRank(rules, a.gameGrade) - gradeRank(rules, b.gameGrade) ||
          a.name.localeCompare(b.name, 'fr', { numeric: true }),
      ),
  };
}
/** Page Réglages des grades : règles, rôles du serveur de l'entreprise, grades en jeu connus. */
export async function gradesPage(db: Database) {
  const rules = await readStaffRules(db);
  const [{ roles, known }, held, categories] = await Promise.all([
    gradeNames(db, rules),
    db.employee.groupBy({ by: ['gameGrade'], where: { active: true }, _count: { _all: true } }),
    readGameCategories(db),
  ]);
  const counts = held.flatMap((row) =>
    row.gameGrade ? [{ name: row.gameGrade, count: row._count._all }] : [],
  );
  return { rules, roles, known, counts, categories };
}
export type GradesView = Awaited<ReturnType<typeof gradesPage>>;

export type StaffListView = Awaited<ReturnType<typeof staffListPage>>;

export async function quotasPage(db: Database, requested: string | undefined, now = new Date()) {
  const week = weekBounds(requested, now);
  const { rows, rules, employees } = await weekData(db, week, now);
  const { roles, grades, known } = await gradeNames(db, rules);
  const gameGrades = new Map(employees.map((employee) => [employee.gameId, employee.gameGrade]));
  // Ventes dont le vendeur n'a pas été reconnu : à relier à la main.
  const orphanSales = await db.gameLog.groupBy({
    by: ['actorName'],
    where: { kind: 'wine-sale', actorGameId: null, eventAt: { gte: week.start, lt: week.end } },
    _sum: { quantity: true },
  });
  const [failedPromotions, sent, categories, promotionText] = await Promise.all([
    db.botRequest.findMany({
      where: { kind: PROMOTE_KIND, error: { not: null }, createdAt: { gte: week.start } },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, createdAt: true, payload: true, error: true },
    }),
    sentPromotions(db, week.start),
    readGameCategories(db),
    readPromotionMessage(db),
  ]);
  const roleName = new Map(roles.map((role) => [role.id, role.name]));
  const categoryName = new Map(categories.map((category) => [category.id, category.name]));
  // Un grade tel que vinbot l'applique : rôle, catégorie et emoji du ticket perso.
  const targetOf = (index: number | null): GradeTarget | null => {
    const grade = index === null ? undefined : rules.grades[index];
    if (!grade) return null;
    const role = grade.roleId ? roleName.get(grade.roleId) : null;
    const first = grade.ticketCategoryIds[0];
    const category = first ? categoryName.get(first) : null;
    return {
      name: grade.name,
      roleId: grade.roleId,
      ticketCategoryIds: grade.ticketCategoryIds,
      emoji: ticketEmoji(grade, role, category),
    };
  };
  return {
    week,
    rules,
    roles,
    grades,
    known,
    categories,
    promotionMessage: promotionText,
    rows: rows.map((row) => {
      const target = targetOf(row.promoteTo);
      return {
        ...row,
        // Grade en jeu absent des réglages : affiché tel quel, sans quota ni prime.
        grade:
          row.gradeIndex === null
            ? (gameGrades.get(row.gameId) ?? null)
            : (grades[row.gradeIndex] ?? null),
        nextGrade: target?.name ?? null,
        promotion:
          target && row.promoteTo !== null
            ? {
                order: row.promoteTo,
                target,
                // Grade actuel : remis par « Annuler la montée ».
                current: targetOf(row.gradeIndex),
                // Ce qui empêche la montée : compte Discord ou rôle du grade manquant.
                problem: !row.discordId
                  ? 'Compte Discord à relier dans Employés'
                  : !target.roleId
                    ? `Rôle Discord du grade « ${target.name} » à choisir dans les réglages`
                    : null,
                sent: row.discordId
                  ? (sent.get(sentKey(row.discordId, target.name)) ?? null)
                  : null,
              }
            : null,
      };
    }),
    orphanSales: orphanSales
      .map((row) => ({ name: row.actorName ?? '?', bottles: row._sum.quantity ?? 0 }))
      .sort((a, b) => b.bottles - a.bottles),
    failedPromotions: failedPromotions.map((row) => {
      const payload = row.payload as { employeeName?: string; toGrade?: string };
      return {
        id: String(row.id),
        at: row.createdAt.getTime(),
        employee: payload.employeeName ?? '?',
        toGrade: payload.toGrade ?? '?',
        error: row.error ?? '',
      };
    }),
  };
}
export type QuotasView = Awaited<ReturnType<typeof quotasPage>>;

export async function recruitmentPage(
  db: Database,
  requested: string | undefined,
  now = new Date(),
) {
  const week = weekBounds(requested, now);
  const [hires, employees] = await Promise.all([
    db.gameLog.findMany({
      where: { kind: 'hire' },
      orderBy: { eventAt: 'desc' },
      select: {
        sourceId: true,
        eventAt: true,
        actorGameId: true,
        actorName: true,
        targetGameId: true,
        targetName: true,
        sourceUrl: true,
      },
    }),
    db.employee.findMany({ select: { gameId: true, active: true } }),
  ]);
  const active = new Map(employees.map((employee) => [employee.gameId, employee.active]));
  const counts = new Map<string, { name: string; total: number; week: number; stayed: number }>();
  for (const hire of hires) {
    const key = hire.actorGameId ?? hire.actorName ?? '?';
    const row = counts.get(key) ?? { name: hire.actorName ?? '?', total: 0, week: 0, stayed: 0 };
    row.total += 1;
    if (hire.eventAt >= week.start && hire.eventAt < week.end) row.week += 1;
    if (hire.targetGameId && active.get(hire.targetGameId)) row.stayed += 1;
    counts.set(key, row);
  }
  return {
    week,
    recruiters: [...counts.values()].sort(
      (a, b) =>
        b.week - a.week ||
        b.total - a.total ||
        a.name.localeCompare(b.name, 'fr', { numeric: true }),
    ),
    hires: hires.slice(0, 200).map((hire) => ({
      id: hire.sourceId,
      at: hire.eventAt.getTime(),
      recruiter: hire.actorName ?? '?',
      recruit: hire.targetName ?? '?',
      stillHere: hire.targetGameId ? (active.get(hire.targetGameId) ?? false) : false,
      sourceUrl: hire.sourceUrl,
    })),
  };
}
export type RecruitmentView = Awaited<ReturnType<typeof recruitmentPage>>;

export async function accountingPage(
  db: Database,
  requested: string | undefined,
  now = new Date(),
) {
  const week = weekBounds(requested, now);
  const memo: CarryMemo = new Map();
  const { rows, rules, sheet: stored, lines, profit } = await weekData(db, week, now, memo);
  // Semaine passée, pour comparer les chiffres DOT (ses reports sont déjà calculés : `memo`).
  const before = await weekData(db, weekBounds(week.previous, now), now, memo);
  const sheetLines = rankLines(lines, (grade) => gradeRank(rules, grade));
  // La page de la S50 montre la paie versée pendant la S51 (payBounds).
  const pay = payBounds(week);
  const logs = await db.gameLog.findMany({
    where: {
      OR: [
        {
          eventAt: { gte: week.start, lt: week.end },
          kind: { in: ['transfer', 'invoice', 'wine-sale', 'other-company', 'unknown'] },
        },
        { eventAt: { gte: pay.start, lt: pay.end }, kind: 'salary' },
      ],
    },
    orderBy: { eventAt: 'desc' },
    select: {
      sourceId: true,
      kind: true,
      channel: true,
      eventAt: true,
      actorName: true,
      targetName: true,
      targetGameId: true,
      amount: true,
      quantity: true,
      details: true,
      description: true,
      sourceUrl: true,
    },
  });
  const sum = (kind: string) =>
    logs
      .filter((log) => log.kind === kind)
      .reduce((total, log) => total + Number(log.amount ?? 0), 0);
  const detail = (log: (typeof logs)[number], key: string) => {
    const value = (log.details as Record<string, unknown>)[key];
    return typeof value === 'string' || typeof value === 'number' ? value : null;
  };
  const transfers = logs.filter((log) => log.kind === 'transfer');
  const balance = transfers[0] ? detail(transfers[0], 'balance') : null;
  const salaries = logs.filter((log) => log.kind === 'salary');
  const paid = new Map<string, number>();
  for (const log of salaries) {
    if (log.targetGameId) {
      paid.set(log.targetGameId, (paid.get(log.targetGameId) ?? 0) + Number(log.amount ?? 0));
    }
  }
  // Tous les employés de la semaine, y compris les départs (« Démission », 0 %).
  const bonuses = rows;
  const bonusTotal = bonuses.reduce((total, row) => total + row.bonus.total, 0);
  const paidLogs = salaries.map((log) => ({
    id: log.sourceId,
    at: log.eventAt.getTime(),
    by: log.actorName ?? '?',
    to: log.targetName ?? String(detail(log, 'recipient') ?? '?'),
    toGameId: log.targetGameId,
    amount: Number(log.amount ?? 0),
    sourceUrl: log.sourceUrl,
  }));
  const beforeBonuses = before.rows.reduce((total, row) => total + row.bonus.total, 0);
  const [dotWeek, previousDotWeek] = await Promise.all([
    readDotWeek(db, week.key),
    readDotWeek(db, week.previous),
  ]);
  return {
    week,
    totals: {
      wineCompany: sum('wine-sale'),
      bottles: logs
        .filter((log) => log.kind === 'wine-sale')
        .reduce((total, log) => total + (log.quantity ?? 0), 0),
      invoices: sum('invoice'),
      transfers: sum('transfer'),
      salaries: sum('salary'),
      bonuses: bonusTotal,
      balance: typeof balance === 'number' ? balance : null,
    },
    transfers: transfers.map((log) => ({
      id: log.sourceId,
      at: log.eventAt.getTime(),
      by: log.actorName ?? '?',
      amount: Number(log.amount ?? 0),
      to: [detail(log, 'toJob'), detail(log, 'toAccount')].filter(Boolean).join(' · ') || '?',
      reason: String(detail(log, 'reason') ?? ''),
      sourceUrl: log.sourceUrl,
    })),
    invoices: logs
      .filter((log) => log.kind === 'invoice')
      .map((log) => ({
        id: log.sourceId,
        at: log.eventAt.getTime(),
        seller: log.actorName ?? '?',
        client: log.targetName ?? String(detail(log, 'payer') ?? '?'),
        business: detail(log, 'business') === 1,
        amount: Number(log.amount ?? 0),
        sourceUrl: log.sourceUrl,
      })),
    bonuses: bonuses.map((row: EmployeeWeek) => ({
      gameId: row.gameId,
      name: row.name,
      bottles: row.bottles,
      recruits: row.recruits,
      invoiceTotal: row.invoiceTotal,
      status: row.status,
      computed: row.bonus.computed,
      adjustment: row.bonus.adjustment,
      total: row.bonus.total,
      paid: paid.get(row.gameId) ?? 0,
    })),
    profit: {
      ...profit,
      /** Employés payés d'un salaire cette semaine (direction comprise). */
      salaried: sheetLines.filter((line) => line.salary > 0).length,
      /** Primes de la semaine : non déductibles, retirées après les impôts. */
      bonuses: bonusTotal,
      afterBonuses: profit.profit - profit.tax - bonusTotal,
      /** Bénéfice restant avant la tranche suivante (approché) ; null en dernière tranche. */
      margin: bracketMargin(profit.profit),
      /** Les mêmes chiffres la semaine passée, pour la comparaison du bandeau. */
      previous: {
        revenue: before.profit.revenue,
        deductible: before.profit.deductible,
        profit: before.profit.profit,
        tax: before.profit.tax,
        afterBonuses: before.profit.profit - before.profit.tax - beforeBonuses,
      },
    },
    /** Contrôle du compte par la DOT : solde attendu et écart avec le solde réel saisi. */
    account: {
      ...accountCheck({
        previousBalance: previousDotWeek.balance,
        revenue: profit.revenue,
        expenses: profit.declaration.deductibleSpent,
        bonuses: bonusTotal,
        // Colonne « Salaires ¼ h » de la fiche du jeu : ce qui est sorti du compte pour le service.
        salaries: sheetLines.reduce((total, line) => total + line.salaries, 0),
        fixedSalaries: sheetLines.reduce((total, line) => total + line.salary, 0),
        withdrawals: profit.declaration.withdrawals,
        balance: dotWeek.balance,
      }),
      note: dotWeek.note,
      previousWeek: week.previous,
      /** Reste sur le compte après la paie et l'impôt de la semaine. */
      afterPay: accountAfterPay({
        balance: dotWeek.balance,
        salaries: sheetLines.reduce((total, line) => total + line.salary, 0),
        primes: sheetLines.reduce((total, line) => total + line.total, 0),
        tax: profit.tax,
      }),
    },
    sheet: {
      savedAt: stored.savedAt?.getTime() ?? null,
      lines: sheetLines,
      text: sheetText(sheetLines),
      paid: await readSheetPaid(db, week.key),
      /** Versements vus dans le jeu (semaine suivante), par ligne, et ceux sans ligne. */
      payments: matchPayments(sheetLines, paidLogs),
    },
    salaries: paidLogs,
    toCheck: logs
      .filter((log) => log.kind === 'unknown' || log.kind === 'other-company')
      .map((log) => ({
        id: log.sourceId,
        at: log.eventAt.getTime(),
        channel: log.channel,
        text: log.description.slice(0, 300),
        sourceUrl: log.sourceUrl,
      })),
  };
}
export type AccountingView = Awaited<ReturnType<typeof accountingPage>>;
