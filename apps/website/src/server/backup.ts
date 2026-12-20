import { gunzipSync, gzipSync } from 'node:zlib';
import { Prisma as Schema, type Database } from '@heritage/database';

/**
 * Sauvegarde de la base (ADR 0007, repris de Carter Family) : toutes les données du domaine dans
 * un fichier JSON compressé, `sauvegardes/<date>.json.gz`, même disposition sur GitHub et sur le
 * disque. Les montants (`bigint`), photos (`Bytes`) et dates gardent leur type.
 */

/**
 * Tables sauvegardées, dans l'ordre où la restauration les remplit (une table après celles
 * qu'elle référence). Un test vérifie qu'aucune table du schéma n'est oubliée.
 */
export const BACKUP_TABLES = [
  'discordRole',
  'pagePermission',
  'member',
  'memberRole',
  'accessAccount',
  'accessBlock',
  'setting',
  'auditEntry',
  'salesArchive',
  'sale',
  'machine',
  'tombolaRecord',
  'tombolaVehicle',
  'catalogVehicle',
  'domainEvent',
  'companyHistory',
  'archiveSheet',
  'archiveRow',
  'machineSheetRow',
  'machineWeekCount',
  'coffreLog',
  'coffreExclusion',
  'coffreCheck',
  'gameLog',
  'employee',
  'gameRole',
  'bonusAdjustment',
] as const;

/**
 * Tables passagères, volontairement hors sauvegarde : sessions (chacun se reconnecte), états de
 * connexion Discord, clés d'envoi, file des demandes au bot (il relit le site à son retour),
 * captures du relevé (lourdes, gardées 5 semaines, ADR 0013).
 */
export const SKIPPED_TABLES = [
  'session',
  'oAuthState',
  'idempotencyKey',
  'botRequest',
  'statementCapture',
] as const;

/** Tables que la base refuse de vider (journal permanent, historique de l'entreprise). */
const PERMANENT_TABLES = new Set<BackupTable>(['auditEntry', 'companyHistory']);

type BackupTable = (typeof BACKUP_TABLES)[number];

/** Tables du schéma ni sauvegardées ni écartées : doit rester vide (vérifié par un test). */
export const forgottenTables = () =>
  Object.values(Schema.ModelName)
    .map((model) => model[0]!.toLowerCase() + model.slice(1))
    .filter(
      (name) =>
        !(BACKUP_TABLES as readonly string[]).includes(name) &&
        !(SKIPPED_TABLES as readonly string[]).includes(name),
    );

type Row = Record<string, unknown>;

export interface Snapshot {
  version: 1;
  createdAt: string;
  /** Dernière migration appliquée : la restauration exige le même schéma. */
  migration: string | null;
  tables: Record<BackupTable, Row[]>;
}

export const SNAPSHOT_DIR = 'sauvegardes';

/** Accès générique à une table : chaque délégué Prisma a les mêmes méthodes de base. */
interface Delegate {
  findMany(args?: object): Promise<Row[]>;
  createMany(args: { data: Row[] }): Promise<unknown>;
  deleteMany(): Promise<unknown>;
  count(): Promise<number>;
}
const table = (prisma: Database, name: BackupTable) => prisma[name] as unknown as Delegate;

async function latestMigration(prisma: Database) {
  const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL ORDER BY finished_at DESC, migration_name DESC LIMIT 1`;
  return rows[0]?.migration_name ?? null;
}

export async function readSnapshot(prisma: Database, now = new Date()): Promise<Snapshot> {
  const tables = {} as Snapshot['tables'];
  for (const name of BACKUP_TABLES) tables[name] = await table(prisma, name).findMany();
  return {
    version: 1,
    createdAt: now.toISOString(),
    migration: await latestMigration(prisma),
    tables,
  };
}

/** `2026-12-18T07-05-00Z.json.gz` : trié par nom = trié par date. */
export const snapshotPath = (snapshot: Snapshot) =>
  `${SNAPSHOT_DIR}/${snapshot.createdAt.replace(/\.\d+Z$/, 'Z').replaceAll(':', '-')}.json.gz`;

// Types que JSON ne garde pas : marqués à l'écriture, rendus à la lecture.
const BIGINT = '$heritage:bigint';
const BYTES = '$heritage:bytes';
const DATE = '$heritage:date';

export function encodeSnapshot(snapshot: Snapshot) {
  const json = JSON.stringify(snapshot, function (key, value: unknown) {
    const raw = (this as Record<string, unknown>)[key];
    if (typeof raw === 'bigint') return { [BIGINT]: raw.toString() };
    if (raw instanceof Date) return { [DATE]: raw.toISOString() };
    if (raw instanceof Uint8Array) return { [BYTES]: Buffer.from(raw).toString('base64') };
    return value;
  });
  return new Uint8Array(gzipSync(json));
}

export function decodeSnapshot(data: Uint8Array): Snapshot {
  const parsed = JSON.parse(gunzipSync(data).toString('utf8'), (_key, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const tagged = value as Record<string, unknown>;
      if (typeof tagged[BIGINT] === 'string') return BigInt(tagged[BIGINT]);
      if (typeof tagged[DATE] === 'string') return new Date(tagged[DATE]);
      if (typeof tagged[BYTES] === 'string')
        return new Uint8Array(Buffer.from(tagged[BYTES], 'base64'));
    }
    return value;
  }) as Snapshot;
  if (parsed.version !== 1 || typeof parsed.tables !== 'object')
    throw new Error("Ce fichier n'est pas une sauvegarde de L'Héritage.");
  return parsed;
}

/** Les fichiers d'une sauvegarde (un seul : toutes les tables). */
export function backupFiles(snapshot: Snapshot) {
  const data = encodeSnapshot(snapshot);
  return [{ path: snapshotPath(snapshot), read: async () => data }];
}

/**
 * Remplit une base **neuve** (migrations appliquées, encore inutilisée) depuis une sauvegarde, en
 * une seule transaction : en cas d'erreur, la base reste comme avant.
 */
export async function restoreSnapshot(prisma: Database, snapshot: Snapshot) {
  const migration = await latestMigration(prisma);
  if (migration !== snapshot.migration)
    throw new Error(
      `Schéma différent : la sauvegarde attend la migration « ${snapshot.migration} », ` +
        `la base est à « ${migration} ».`,
    );
  const used =
    (await prisma.member.count()) +
    (await prisma.sale.count()) +
    (await prisma.machine.count()) +
    (await prisma.auditEntry.count()) +
    (await prisma.companyHistory.count());
  if (used > 0) throw new Error('La base contient déjà des données : restauration refusée.');

  await prisma.$transaction(
    async (tx) => {
      const db = tx as Database;
      // Seules les lignes posées par les migrations peuvent exister : on les remplace.
      for (const name of [...BACKUP_TABLES].reverse())
        if (!PERMANENT_TABLES.has(name)) await table(db, name).deleteMany();
      for (const name of BACKUP_TABLES) {
        const rows = snapshot.tables[name] ?? [];
        for (let start = 0; start < rows.length; start += 1000)
          await table(db, name).createMany({ data: rows.slice(start, start + 1000) });
      }
      // Les numéros automatiques reprennent après les lignes restaurées.
      for (const name of ['AuditEntry', 'BotRequest'])
        await db.$executeRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('"${name}"', 'id'), ` +
            `GREATEST(COALESCE((SELECT max(id) FROM "${name}"), 0), 1))`,
        );
    },
    { timeout: 10 * 60_000 },
  );
  return Object.fromEntries(BACKUP_TABLES.map((name) => [name, snapshot.tables[name].length]));
}
