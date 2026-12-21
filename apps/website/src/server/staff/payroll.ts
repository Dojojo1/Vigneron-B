import type { SheetLine } from './sheet';
import type { TaxBracket } from './tax';

/**
 * Paie plafonnée par le barème DOT (ADR 0011) : chaque employé touche au plus le salaire et la prime
 * maximum de la tranche de la semaine (« patron » pour le Patron, « employé » pour tous les autres,
 * Co-Patron compris). Ce qui dépasse est reporté à la semaine suivante dans la même case (salaire en
 * salaire, prime en prime), plafonné à nouveau, et ainsi de suite. Sous le barème (bénéfice sous
 * 100 $), rien ne peut être versé : tout est reporté.
 *
 * Le Patron et le Co-Patron reçoivent d'office le salaire et la prime maximum de leur tranche. Un
 * employé parti garde son report : il lui est versé, dans la limite du barème, et sa ligne est
 * signalée pour que le propriétaire décide.
 *
 * Un salaire ou une prime fixés à la main pour la semaine remplacent le montant calculé (grade,
 * recrutements, direction, correction comprise), 0 compris ; le plafond et le report s'appliquent
 * toujours.
 */

export interface Carry {
  salary: number;
  prime: number;
}
export const NO_CARRY: Carry = { salary: 0, prime: 0 };

/** Premier lundi dont le surplus est reporté : la S51 (reporté en S52). */
export const CARRY_START_WEEK = '2026-12-14';

export type Leader = 'patron' | 'copatron' | null;

export function capsOf(row: TaxBracket | null, leader: Leader): Carry {
  if (!row) return NO_CARRY;
  return leader === 'patron'
    ? { salary: row.salaryBoss, prime: row.primeBoss }
    : { salary: row.salaryEmployee, prime: row.primeEmployee };
}

export interface PaidLine extends SheetLine {
  /** Report reçu de la semaine passée. */
  carryIn: Carry;
  /** Surplus reporté à la semaine suivante. */
  carryOut: Carry;
  /** Parti avec un report en attente : versé, mais à vérifier. */
  leftWithCarry: boolean;
  /** Salaire calculé (avant plafond et report), et salaire fixé à la main s'il y en a un. */
  salaryComputed: number;
  salaryFixed: number | null;
  /** Prime fixée à la main s'il y en a une (elle remplace prime et correction). */
  primeFixed: number | null;
}

const NO_FIXES = { salary: new Map<string, number>(), prime: new Map<string, number>() };

const split = (wanted: number, cap: number) => {
  const paid = Math.max(0, Math.min(wanted, cap));
  return { paid, over: Math.max(0, wanted - cap) };
};

/**
 * Lignes de la fiche payées selon la tranche `row`. `line.salary` porte le salaire fixe du grade et
 * les recrutements, `line.prime` la prime calculée, `line.adjustment` la correction à la main.
 */
export function payroll(
  lines: readonly SheetLine[],
  row: TaxBracket | null,
  carryIn: ReadonlyMap<string, Carry>,
  leaderOf: (rank: string | null) => Leader,
  /** Salaires et primes fixés à la main, par ligne (`line.key`). */
  fixes: Readonly<Record<'salary' | 'prime', ReadonlyMap<string, number>>> = NO_FIXES,
): PaidLine[] {
  return lines.map((line) => {
    const carry = carryIn.get(line.key) ?? NO_CARRY;
    const left = line.status === 'left';
    const leader = left ? null : leaderOf(line.rank || null);
    const caps = capsOf(row, leaderOf(line.rank || null));
    const computed = (leader ? caps.salary : 0) + line.salary;
    const fixed = fixes.salary.get(line.key) ?? null;
    const salary = split((fixed ?? computed) + carry.salary, caps.salary);
    const basePrime = leader ? caps.prime : line.prime;
    const primeFixed = fixes.prime.get(line.key) ?? null;
    const prime = split((primeFixed ?? basePrime + line.adjustment) + carry.prime, caps.prime);
    return {
      ...line,
      prime: basePrime,
      salary: salary.paid,
      total: prime.paid,
      pay: salary.paid + prime.paid,
      carryIn: carry,
      carryOut: { salary: salary.over, prime: prime.over },
      leftWithCarry: left && carry.salary + carry.prime > 0,
      salaryComputed: computed,
      salaryFixed: fixed,
      primeFixed,
    };
  });
}

/** Reports à transmettre à la semaine suivante (lignes avec un surplus seulement). */
export function carryOutOf(lines: readonly PaidLine[]) {
  return new Map(
    lines
      .filter((line) => line.carryOut.salary + line.carryOut.prime > 0)
      .map((line) => [line.key, line.carryOut]),
  );
}
