import { z } from 'zod';

import type { Database, Transaction } from '@heritage/database';

import { readSetting, writeSetting } from '../settings-store';

/**
 * Salaires et primes fixés à la main pour une semaine (Fiche de compta) : par ligne de la fiche
 * (`line.key`, identifiant du jeu ou nom), le montant qui remplace celui calculé, 0 compris. Plafond
 * et report du barème DOT s'appliquent toujours (payroll.ts), sauf report annulé à la main
 * (`dropCarry` : report reçu de la semaine passée mis à zéro, après une erreur de saisie).
 */

export type PayPart = 'salary' | 'prime';

export const payFixKey = (part: PayPart, week: string) => `${part}Fix:${week}`;

const payFixesSchema = z.record(
  z.string().min(1).max(120),
  z.object({
    /** null : montant calculé gardé (seul le report est annulé). */
    amount: z.number().int().min(0).max(1_000_000_000).nullable(),
    note: z.string().max(200),
    dropCarry: z.boolean().default(false),
  }),
);
type PayFixes = z.infer<typeof payFixesSchema>;

const readPart = (db: Database | Transaction, part: PayPart, week: string) =>
  readSetting(db, payFixKey(part, week), payFixesSchema, (): PayFixes => ({}));

const amounts = (fixes: PayFixes) =>
  new Map(
    Object.entries(fixes).flatMap(([key, fix]) =>
      fix.amount === null ? [] : [[key, fix.amount] as const],
    ),
  );
const dropped = (fixes: PayFixes) =>
  new Set(Object.entries(fixes).flatMap(([key, fix]) => (fix.dropCarry ? [key] : [])));

/** Montants fixés de la semaine, par ligne, pour le calcul de la paie. */
export async function readPayFixes(db: Database, week: string) {
  const [salary, prime] = await Promise.all([
    readPart(db, 'salary', week),
    readPart(db, 'prime', week),
  ]);
  return {
    salary: amounts(salary),
    prime: amounts(prime),
    dropCarry: { salary: dropped(salary), prime: dropped(prime) },
  };
}
export type PayFixMaps = Awaited<ReturnType<typeof readPayFixes>>;

/**
 * Fixe une part de la paie d'une ligne (montant et/ou report annulé) ou, avec `null`, la rend au
 * calcul ; renvoie l'ancien réglage.
 */
export async function writePayFix(
  tx: Transaction,
  part: PayPart,
  week: string,
  key: string,
  fix: { amount: number | null; note: string; dropCarry: boolean } | null,
) {
  const fixes: PayFixes = { ...(await readPart(tx, part, week)) };
  const before = fixes[key] ?? null;
  if (fix) fixes[key] = fix;
  else delete fixes[key];
  const setting = payFixKey(part, week);
  if (Object.keys(fixes).length) await writeSetting(tx, setting, fixes);
  else await tx.setting.deleteMany({ where: { key: setting } });
  return before;
}
