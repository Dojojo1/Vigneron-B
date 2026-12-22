import { z } from 'zod';

import type { Database, Transaction } from '@heritage/database';

import { readSetting, writeSetting } from '../settings-store';

/**
 * Contrôle du compte par la DOT : solde réel du compte entreprise en fin de semaine, saisi par le
 * propriétaire (le site ne le connaît pas en direct), et note pour la DOT. Gardés sur le site par
 * semaine : le solde réel d'une semaine sert de départ au solde attendu de la suivante.
 *
 * Solde attendu = solde réel de la semaine passée + CA total − dépenses déductibles − primes −
 * salaires ¼ h − salaires (colonne « Salaire », versés depuis le compte) − retraits. Les subventions n'y entrent pas : la DOT les connaît déjà. L'écart
 * avec le solde réel est normal (blanchiment) : il est montré, pas corrigé.
 */

export const dotWeekKey = (week: string) => `dotWeek:${week}`;

/** Montant du compte : entier en dollars, négatif possible. */
const balanceSchema = z.number().int().min(-10_000_000_000).max(10_000_000_000);

export const dotWeekSchema = z.object({
  balance: balanceSchema.nullable().default(null),
  note: z.string().max(2000).default(''),
});
export type DotWeek = z.infer<typeof dotWeekSchema>;

const EMPTY: DotWeek = { balance: null, note: '' };

export function readDotWeek(db: Database | Transaction, week: string) {
  return readSetting(db, dotWeekKey(week), dotWeekSchema, () => EMPTY);
}

export async function writeDotWeek(tx: Transaction, week: string, value: DotWeek) {
  if (value.balance === null && !value.note) {
    await tx.setting.deleteMany({ where: { key: dotWeekKey(week) } });
    return;
  }
  await writeSetting(tx, dotWeekKey(week), value);
}

/** Solde tapé à la main (« 6 124 382 », « -12 000 $ ») ; vide : aucun solde. */
export function parseBalance(text: string): number | null | 'invalid' {
  const cleaned = text.replace(/[\s\u00a0\u202f$]/g, '').replace(/[−–]/g, '-');
  if (!cleaned) return null;
  if (!/^-?\d+$/.test(cleaned)) return 'invalid';
  const parsed = balanceSchema.safeParse(Number(cleaned));
  return parsed.success ? parsed.data : 'invalid';
}

export interface AccountCheckInput {
  /** Solde réel saisi pour la semaine passée ; null s'il manque. */
  previousBalance: number | null;
  revenue: number;
  /** Montant payé des dépenses déductibles (pas la part déductible). */
  expenses: number;
  bonuses: number;
  /** Salaires au quart d'heure de la fiche du jeu (colonne « Salaires ¼ h »). */
  salaries: number;
  /** Salaires de la colonne « Salaire » (grade, barème pour la direction), versés depuis le compte. */
  fixedSalaries: number;
  withdrawals: number;
  /** Solde réel saisi pour cette semaine. */
  balance: number | null;
}

/** Solde attendu par la DOT et écart avec le solde réel (null quand une donnée manque). */
export function accountCheck(input: AccountCheckInput) {
  const expected =
    input.previousBalance === null
      ? null
      : input.previousBalance +
        input.revenue -
        input.expenses -
        input.bonuses -
        input.salaries -
        input.fixedSalaries -
        input.withdrawals;
  return {
    ...input,
    expected,
    gap: expected === null || input.balance === null ? null : input.balance - expected,
  };
}
export type AccountCheck = ReturnType<typeof accountCheck>;

export interface AccountAfterPayInput {
  /** Solde réel du compte saisi pour la semaine ; null s'il manque. */
  balance: number | null;
  /** Salaires à verser (colonne « Salaire », plafonnés, report compris). */
  salaries: number;
  /** Primes à verser (plafonnées, report compris). */
  primes: number;
  /** Impôt de la semaine dû à la DOT. */
  tax: number;
}

/**
 * Ce qu'il reste sur le compte une fois la paie de la semaine versée et l'impôt payé à la DOT :
 * solde réel − salaires − primes − impôt (null sans solde réel). Les salaires ¼ h ne comptent pas :
 * le jeu les a déjà pris sur le compte pendant la semaine.
 */
export function accountAfterPay(input: AccountAfterPayInput) {
  const out = input.salaries + input.primes + input.tax;
  return { ...input, out, remaining: input.balance === null ? null : input.balance - out };
}
