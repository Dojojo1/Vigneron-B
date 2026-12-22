import type { StaffRules } from '@heritage/contracts';

import { nameKey } from './parse';

/**
 * Semaine d'un employé (ADR 0008), calculée à partir des logs du jeu : bouteilles vendues, heures de
 * service, recrutements, factures, quota, montée de grade proposée et prime. Fonction pure : la
 * page et les tests lui donnent les mêmes entrées.
 */

/** Une prise de service sans fin n'est comptée au plus que 12 h. */
const LONGEST_SHIFT_MS = 12 * 3_600_000;

export interface WeekEmployee {
  gameId: string;
  name: string;
  discordId: string | null;
  /** Grade en jeu, lu dans les logs « Modification du grade ». */
  gameGrade: string | null;
  active: boolean;
  hiredAt: Date | null;
  leftAt: Date | null;
}

export interface WeekLog {
  kind: string;
  eventAt: Date;
  actorGameId: string | null;
  targetGameId: string | null;
  amount: number | null;
  quantity: number | null;
}

/**
 * « partial » : au moins 85 % du minimum, prime à moitié. « left » : parti pendant la semaine
 * (démission ou renvoi), quota et prime à 0 %. « new-hire » : recruté le jeudi ou après sans quota
 * fait : quota non exigé (pas d'averto), prime entière s'il s'est mis en service, sinon rien.
 */
export type QuotaStatus = 'done' | 'partial' | 'missed' | 'no-service' | 'left' | 'new-hire';

/** Recruté à partir du jeudi 00:00 (heure de Bruxelles) : quota non exigé cette semaine-là. */
const LATE_HIRE_MS = 3 * 24 * 3600 * 1000;

/** Part du minimum qui donne la moitié de la prime. */
export const PARTIAL_QUOTA = 0.85;

export interface EmployeeWeek {
  gameId: string;
  name: string;
  discordId: string | null;
  /** Rang du grade dans les règles (0 = plus haut) ; null : aucun grade reconnu. */
  gradeIndex: number | null;
  bottles: number;
  companyMoney: number;
  serviceMs: number;
  serviceTaken: boolean;
  recruits: number;
  invoices: number;
  invoiceTotal: number;
  minimum: number;
  status: QuotaStatus;
  /** Grade suivant proposé (rang) ; null : pas de montée cette semaine. */
  promoteTo: number | null;
  bonus: { computed: number; adjustment: number; total: number };
  /** Recrutements × montant par recrutement du grade : payés en salaire, pas en prime. */
  recruitPay: number;
  /** Heures de service minimum du grade (0 : aucune). */
  minHours: number;
  /** Salaire fixe du grade dû : minimum d'heures fait (ou recrue du jeudi ou après). */
  salaryEarned: boolean;
}

export interface WeekInput {
  start: Date;
  end: Date;
  now: Date;
  employees: readonly WeekEmployee[];
  logs: readonly WeekLog[];
  rules: StaffRules;
  /** Colonne « Factures » de la fiche du jeu collée, par employé. */
  sales?: ReadonlyMap<string, number>;
  adjustments: ReadonlyMap<string, number>;
}

/** Grade d'une recrue dans le jeu, jusqu'à son premier changement de grade. */
export const NEW_HIRE_GRADE = 'Employé';

/** Log d'embauche ou de changement de grade, tel que gardé en base. */
export interface GradeLog {
  kind: string;
  eventAt: Date;
  targetGameId: string | null;
  details: unknown;
}

/**
 * Grade de chaque employé d'après ses logs (embauche : Employé ; puis chaque « Modification du
 * grade »), le plus récent l'emportant. Donné les logs d'avant la fin d'une semaine : le grade tenu
 * cette semaine-là, qu'une montée faite après ne change plus.
 */
export function gradesFromLogs(logs: readonly GradeLog[]): Map<string, string> {
  const grades = new Map<string, string>();
  const ordered = [...logs].sort((a, b) => a.eventAt.getTime() - b.eventAt.getTime());
  for (const log of ordered) {
    if (!log.targetGameId) continue;
    if (log.kind === 'hire') grades.set(log.targetGameId, NEW_HIRE_GRADE);
    if (log.kind === 'grade') {
      const grade = (log.details as Record<string, unknown> | null)?.grade;
      if (typeof grade === 'string' && grade) grades.set(log.targetGameId, grade);
    }
  }
  return grades;
}

/** Nom de grade comparable : lettres seules, sans accents ni casse (« 🍇 Saisonnier » = « saisonnier »). */
const gradeKey = (name: string) => nameKey(name).replace(/[^\p{L}]/gu, '');

/** Rang d'un nom de grade dans les règles (nom identique, sans accents, casse ni emojis). */
export function findGrade(rules: StaffRules, name: string | null) {
  const wanted = name ? gradeKey(name) : '';
  if (!wanted) return null;
  const index = rules.grades.findIndex((grade) => gradeKey(grade.name) === wanted);
  return index === -1 ? null : index;
}

/** Grades de direction, toujours en tête même s'ils ne sont pas dans les règles. */
const LEADERS = ['patron', 'copatron', 'drh', 'rh'];

/** Patron ou Co-Patron (prime du barème DOT), d'après le nom du grade ; sinon null. */
export function leaderOf(name: string | null): 'patron' | 'copatron' | null {
  const key = name ? gradeKey(name) : '';
  return key === 'patron' || key === 'copatron' ? key : null;
}

/**
 * Place d'un grade dans les listes : Patron, Co-Patron, DRH, RH d'abord, puis les grades des
 * règles (du plus haut au plus bas), puis les grades inconnus.
 */
export function gradeRank(rules: StaffRules, name: string | null) {
  const key = name ? gradeKey(name) : '';
  const leader = LEADERS.indexOf(key);
  if (leader !== -1) return leader - LEADERS.length;
  return findGrade(rules, name) ?? Number.MAX_SAFE_INTEGER;
}

/** Durée de service : chaque prise jusqu'à la fin suivante, bornée à la semaine et à maintenant. */
function serviceTime(events: readonly WeekLog[], start: Date, end: Date, now: Date) {
  const limit = Math.min(end.getTime(), now.getTime());
  let total = 0;
  let openedAt: number | null = null;
  for (const event of [...events].sort((a, b) => a.eventAt.getTime() - b.eventAt.getTime())) {
    const at = event.eventAt.getTime();
    if (event.kind === 'service-start') {
      if (openedAt !== null) total += Math.min(at - openedAt, LONGEST_SHIFT_MS);
      openedAt = at;
    } else if (event.kind === 'service-end') {
      // Une fin sans prise (service commencé la semaine d'avant) compte depuis lundi.
      const from = openedAt ?? start.getTime();
      total += Math.min(at - from, LONGEST_SHIFT_MS);
      openedAt = null;
    }
  }
  if (openedAt !== null) total += Math.max(0, Math.min(limit - openedAt, LONGEST_SHIFT_MS));
  return Math.max(0, total);
}

export function inWeek(employee: WeekEmployee, start: Date, end: Date) {
  if (employee.hiredAt && employee.hiredAt >= end) return false;
  if (!employee.active && (!employee.leftAt || employee.leftAt < start)) return false;
  return true;
}

export function staffWeek(input: WeekInput): EmployeeWeek[] {
  const { rules } = input;
  const logs = input.logs.filter((log) => log.eventAt >= input.start && log.eventAt < input.end);
  const byActor = new Map<string, WeekLog[]>();
  for (const log of logs) {
    if (!log.actorGameId) continue;
    const list = byActor.get(log.actorGameId) ?? [];
    list.push(log);
    byActor.set(log.actorGameId, list);
  }
  const gradeIndexOf = (employee: WeekEmployee) => findGrade(rules, employee.gameGrade);
  const ranks = new Map(
    input.employees.map((employee) => [employee.gameId, gradeRank(rules, employee.gameGrade)]),
  );

  return input.employees
    .filter((employee) => inWeek(employee, input.start, input.end))
    .map((employee): EmployeeWeek => {
      const own = byActor.get(employee.gameId) ?? [];
      const sum = (kind: string, pick: (log: WeekLog) => number | null) =>
        own.filter((log) => log.kind === kind).reduce((total, log) => total + (pick(log) ?? 0), 0);
      const bottles = sum('wine-sale', (log) => log.quantity);
      const companyMoney = sum('wine-sale', (log) => log.amount);
      const invoiceTotal = sum('invoice', (log) => log.amount);
      const invoices = own.filter((log) => log.kind === 'invoice').length;
      const recruits = own.filter((log) => log.kind === 'hire').length;
      const services = own.filter((log) => log.kind.startsWith('service-'));
      const serviceTaken = services.length > 0;
      const gradeIndex = gradeIndexOf(employee);
      const grade = gradeIndex === null ? null : rules.grades[gradeIndex];
      const minimum = grade?.minimum ?? 0;
      // Parti pendant la semaine : « Démission », 0 %, mais gardé dans la compta de la semaine.
      const left =
        !employee.active &&
        employee.leftAt !== null &&
        employee.leftAt >= input.start &&
        employee.leftAt < input.end;
      // Lundi 00:00 + 3 jours = jeudi 00:00 : le changement d'heure tombe toujours un dimanche.
      const lateHire =
        employee.hiredAt !== null &&
        employee.hiredAt.getTime() >= input.start.getTime() + LATE_HIRE_MS &&
        employee.hiredAt < input.end;
      const measured: QuotaStatus = !serviceTaken
        ? 'no-service'
        : bottles >= minimum
          ? 'done'
          : bottles >= minimum * PARTIAL_QUOTA
            ? 'partial'
            : 'missed';
      const status: QuotaStatus = left
        ? 'left'
        : lateHire && measured !== 'done'
          ? 'new-hire'
          : measured;
      const next = grade?.next ? findGrade(rules, grade.next) : null;
      const promoteTo =
        grade &&
        grade.promoteAt !== null &&
        status === 'done' &&
        bottles >= grade.promoteAt &&
        next !== null &&
        next !== gradeIndex
          ? next
          : null;
      // Prime du grade : entière si le quota est fait (ou recruté jeudi ou après), moitié à 85 %,
      // rien sinon ni pour un départ.
      const sales = input.sales?.get(employee.gameId) ?? 0;
      const full = grade
        ? grade.bonus + bottles * grade.perBottle + (sales * grade.salesPercent) / 100
        : 0;
      // Recrue du jeudi ou après : prime entière seulement si elle s'est mise en service.
      const share =
        status === 'done' || (status === 'new-hire' && serviceTaken)
          ? 1
          : status === 'partial'
            ? 0.5
            : 0;
      const computed = Math.round(full * share);
      // Recrutements : un salaire (règle du propriétaire), dû même sans quota, sauf au départ.
      const recruitPay = grade && status !== 'left' ? recruits * grade.perRecruit : 0;
      const adjustment = input.adjustments.get(employee.gameId) ?? 0;
      const serviceMs = serviceTime(services, input.start, input.end, input.now);
      // Quota d'heures : sous le minimum du grade, pas de salaire fixe (les recrutements restent).
      const minHours = grade?.minHours ?? 0;
      const salaryEarned =
        status === 'new-hire' || minHours === 0 || serviceMs >= minHours * 3_600_000;
      return {
        gameId: employee.gameId,
        name: employee.name,
        discordId: employee.discordId,
        gradeIndex,
        bottles,
        companyMoney,
        serviceMs,
        serviceTaken,
        recruits,
        invoices,
        invoiceTotal,
        minimum,
        status,
        promoteTo,
        bonus: { computed, adjustment, total: computed + adjustment },
        recruitPay,
        minHours,
        salaryEarned,
      };
    })
    .sort(
      (a, b) =>
        ranks.get(a.gameId)! - ranks.get(b.gameId)! ||
        b.bottles - a.bottles ||
        a.name.localeCompare(b.name, 'fr', { numeric: true }),
    );
}
