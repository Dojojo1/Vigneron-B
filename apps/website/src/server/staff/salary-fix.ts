import { z } from 'zod';

import type { Database, Transaction } from '@heritage/database';

import { readSetting, writeSetting } from '../settings-store';

/**
 * Salaires fixés à la main pour une semaine (Fiche de compta) : par ligne de la fiche (`line.key`,
 * identifiant du jeu ou nom), le montant qui remplace le salaire calculé. Plafond et report du
 * barème DOT s'appliquent toujours (payroll.ts).
 */

export const salaryFixKey = (week: string) => `salaryFix:${week}`;

const salaryFixesSchema = z.record(
  z.string().min(1).max(120),
  z.object({ amount: z.number().int().min(0).max(1_000_000_000), note: z.string().max(200) }),
);
export type SalaryFixes = z.infer<typeof salaryFixesSchema>;

export function readSalaryFixes(db: Database | Transaction, week: string) {
  return readSetting(db, salaryFixKey(week), salaryFixesSchema, (): SalaryFixes => ({}));
}

/** Montants seuls, par ligne, pour le calcul de la paie. */
export const fixedAmounts = (fixes: SalaryFixes) =>
  new Map(Object.entries(fixes).map(([key, fix]) => [key, fix.amount]));

/** Fixe (ou, avec `null`, rend au calcul) le salaire d'une ligne ; renvoie l'ancien montant. */
export async function writeSalaryFix(
  tx: Transaction,
  week: string,
  key: string,
  fix: { amount: number; note: string } | null,
) {
  const fixes: SalaryFixes = { ...(await readSalaryFixes(tx, week)) };
  const before = fixes[key]?.amount ?? null;
  if (fix) fixes[key] = fix;
  else delete fixes[key];
  if (Object.keys(fixes).length) await writeSetting(tx, salaryFixKey(week), fixes);
  else await tx.setting.deleteMany({ where: { key: salaryFixKey(week) } });
  return before;
}
