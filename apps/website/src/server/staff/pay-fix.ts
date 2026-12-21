import { z } from 'zod';

import type { Database, Transaction } from '@heritage/database';

import { readSetting, writeSetting } from '../settings-store';

/**
 * Salaires et primes fixés à la main pour une semaine (Fiche de compta) : par ligne de la fiche
 * (`line.key`, identifiant du jeu ou nom), le montant qui remplace celui calculé, 0 compris. Plafond
 * et report du barème DOT s'appliquent toujours (payroll.ts).
 */

export type PayPart = 'salary' | 'prime';

export const payFixKey = (part: PayPart, week: string) => `${part}Fix:${week}`;

const payFixesSchema = z.record(
  z.string().min(1).max(120),
  z.object({ amount: z.number().int().min(0).max(1_000_000_000), note: z.string().max(200) }),
);
type PayFixes = z.infer<typeof payFixesSchema>;

const readPart = (db: Database | Transaction, part: PayPart, week: string) =>
  readSetting(db, payFixKey(part, week), payFixesSchema, (): PayFixes => ({}));

const amounts = (fixes: PayFixes) =>
  new Map(Object.entries(fixes).map(([key, fix]) => [key, fix.amount]));

/** Montants fixés de la semaine, par ligne, pour le calcul de la paie. */
export async function readPayFixes(db: Database, week: string) {
  const [salary, prime] = await Promise.all([
    readPart(db, 'salary', week),
    readPart(db, 'prime', week),
  ]);
  return { salary: amounts(salary), prime: amounts(prime) };
}
export type PayFixMaps = Awaited<ReturnType<typeof readPayFixes>>;

/** Fixe (ou, avec `null`, rend au calcul) une part de la paie d'une ligne ; renvoie l'ancien montant. */
export async function writePayFix(
  tx: Transaction,
  part: PayPart,
  week: string,
  key: string,
  fix: { amount: number; note: string } | null,
) {
  const fixes: PayFixes = { ...(await readPart(tx, part, week)) };
  const before = fixes[key]?.amount ?? null;
  if (fix) fixes[key] = fix;
  else delete fixes[key];
  const setting = payFixKey(part, week);
  if (Object.keys(fixes).length) await writeSetting(tx, setting, fixes);
  else await tx.setting.deleteMany({ where: { key: setting } });
  return before;
}
