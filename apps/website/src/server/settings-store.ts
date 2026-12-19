import type { Database, Prisma, Transaction } from '@heritage/database';
import type { z } from 'zod';

/** Réglages du site, rangés par clé dans la table `Setting` (valeur JSON). */

type Db = Database | Transaction;
/** Valeur JSON d'un réglage : déjà validée par son schéma, ou simple texte, nombre… */
type SettingValue = string | number | boolean | object;

/** Réglage lu s'il a la forme attendue ; absent ou abîmé : `fallback()`. */
export async function readSetting<T>(
  db: Db,
  key: string,
  schema: z.ZodType<T>,
  fallback: () => T,
): Promise<T> {
  const row = await db.setting.findUnique({ where: { key } });
  const parsed = schema.safeParse(row?.value);
  return parsed.success ? parsed.data : fallback();
}

/** Écrit un réglage (créé au besoin) ; renvoie la ligne enregistrée. */
export function writeSetting(db: Db, key: string, value: SettingValue) {
  const json = value as Prisma.InputJsonValue;
  return db.setting.upsert({
    where: { key },
    create: { key, value: json },
    update: { value: json },
  });
}
