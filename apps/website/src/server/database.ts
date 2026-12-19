import 'server-only';
import { createDatabase, type DatabaseConnection } from '@heritage/database';
import { z } from 'zod';

const databaseUrlSchema = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined)
  .pipe(
    z
      .url()
      .refine(
        (value) =>
          URL.canParse(value) && ['postgres:', 'postgresql:'].includes(new URL(value).protocol),
      )
      .optional(),
  );

// Une seule connexion par processus : en développement, le rechargement à chaud réévalue ce module ;
// sans ce cache global, chaque rechargement ouvrirait un nouveau pool sans fermer l'ancien.
const cache = globalThis as typeof globalThis & {
  heritageDatabase?: DatabaseConnection | null;
};

/** Connexion partagée, créée au premier besoin ; null si DATABASE_URL est absente. */
export function getDatabase(): DatabaseConnection | null {
  if (cache.heritageDatabase !== undefined) return cache.heritageDatabase;
  const parsed = databaseUrlSchema.safeParse(process.env.DATABASE_URL);
  // Ne jamais inclure la valeur reçue : elle contient le mot de passe.
  if (!parsed.success) throw new Error('Invalid DATABASE_URL configuration');
  const pool = z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .catch(5)
    .parse(process.env.DATABASE_POOL_MAX ?? 5);
  cache.heritageDatabase = parsed.data
    ? createDatabase(parsed.data, { maxConnections: pool })
    : null;
  return cache.heritageDatabase;
}

/**
 * Tests d'intégration : le site prend la connexion du test au lieu d'ouvrir la sienne (la base
 * jetable locale supporte mal plusieurs connexions) ; null la rend.
 */
export function shareTestDatabase(connection: DatabaseConnection | null) {
  if (connection) cache.heritageDatabase = connection;
  else delete cache.heritageDatabase;
}
