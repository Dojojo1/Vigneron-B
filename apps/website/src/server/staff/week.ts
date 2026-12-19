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

/** « left » : parti pendant la semaine (démission ou renvoi), quota et prime à 0 %. */
export type QuotaStatus = 'done' | 'missed' | 'no-service' | 'left';

export interface EmployeeWeek {
  gameId: string;
  name: string;
  discordId: string | null;
  /** Rang du grade dans les règles (0 = plus bas) ; null : aucun grade reconnu. */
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
}

export interface WeekInput {
  start: Date;
  end: Date;
  now: Date;
  employees: readonly WeekEmployee[];
  logs: readonly WeekLog[];
  rules: StaffRules;
  adjustments: ReadonlyMap<string, number>;
  /** Nom du rôle Discord de chaque grade des règles (même ordre), pour le relier au grade en jeu. */
  gradeNames?: readonly (string | null)[];
}

/** Nom de grade comparable : lettres seules, sans accents ni casse (« 🍇 Saisonnier » = « saisonnier »). */
const gradeKey = (name: string) => nameKey(name).replace(/[^\p{L}]/gu, '');

/** Grade de l'employé : son grade en jeu, relié au rôle Discord du même nom ; null s'il est inconnu. */
function gradeOf(employee: WeekEmployee, names: readonly (string | null)[]) {
  if (!employee.gameGrade) return null;
  const wanted = gradeKey(employee.gameGrade);
  const keys = names.map((name) => (name ? gradeKey(name) : ''));
  const exact = keys.findIndex((key) => key !== '' && key === wanted);
  if (exact !== -1) return exact;
  const close = keys.findIndex((key) => key !== '' && wanted !== '' && key.includes(wanted));
  return close === -1 ? null : close;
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
  const lowest = rules.grades[0]?.minimum ?? 0;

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
      const gradeIndex = gradeOf(employee, input.gradeNames ?? []);
      const grade = gradeIndex === null ? null : rules.grades[gradeIndex];
      const minimum = grade?.minimum ?? lowest;
      // Parti pendant la semaine : « Démission », 0 %, mais gardé dans la compta de la semaine.
      const left =
        !employee.active &&
        employee.leftAt !== null &&
        employee.leftAt >= input.start &&
        employee.leftAt < input.end;
      const status: QuotaStatus = left
        ? 'left'
        : !serviceTaken
          ? 'no-service'
          : bottles >= minimum
            ? 'done'
            : 'missed';
      const next = gradeIndex === null ? null : gradeIndex + 1;
      const promoteTo =
        grade &&
        grade.promoteAt !== null &&
        status === 'done' &&
        bottles >= grade.promoteAt &&
        next !== null &&
        next < rules.grades.length
          ? next
          : null;
      const computed = left
        ? 0
        : bottles * rules.bonus.perBottle +
          recruits * rules.bonus.perRecruit +
          (status === 'done' ? rules.bonus.quotaReached : 0) +
          Math.round((invoiceTotal * rules.bonus.invoicePercent) / 100);
      const adjustment = input.adjustments.get(employee.gameId) ?? 0;
      return {
        gameId: employee.gameId,
        name: employee.name,
        discordId: employee.discordId,
        gradeIndex,
        bottles,
        companyMoney,
        serviceMs: serviceTime(services, input.start, input.end, input.now),
        serviceTaken,
        recruits,
        invoices,
        invoiceTotal,
        minimum,
        status,
        promoteTo,
        bonus: { computed, adjustment, total: computed + adjustment },
      };
    })
    .sort(
      (a, b) =>
        (b.gradeIndex ?? -1) - (a.gradeIndex ?? -1) ||
        b.bottles - a.bottles ||
        a.name.localeCompare(b.name, 'fr'),
    );
}
