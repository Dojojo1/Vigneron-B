import type { Database, Prisma } from '@heritage/database';

import { backupFiles, readSnapshot } from './backup';
import { BackupError, pushBackup, readBackupConfig, type BackupConfig } from './backup-github';

/**
 * Sauvegarde vers GitHub (ADR 0007) : chaque jour vers 7 h (Paris), ou à la demande dans le
 * Conseil des Accès. Le résultat est gardé dans les réglages pour être affiché.
 */

const LAST_AT = 'backupLastAt';
const LAST_ERROR = 'backupLastError';
const HOUR = 3_600_000;

export interface BackupStatus {
  /** Dépôt visé ; null = variables absentes ou invalides. */
  repo: string | null;
  lastAt: string | null;
  lastError: { at: string; message: string } | null;
}

async function remember(prisma: Database, key: string, value: Prisma.InputJsonValue | null) {
  if (value === null) await prisma.setting.deleteMany({ where: { key } });
  else await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function backupStatus(prisma: Database): Promise<BackupStatus> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [LAST_AT, LAST_ERROR] } } });
  const value = (key: string) => rows.find((row) => row.key === key)?.value;
  const lastAt = value(LAST_AT);
  const lastError = value(LAST_ERROR) as { at?: unknown; message?: unknown } | undefined;
  return {
    repo: readBackupConfig(process.env)?.repo ?? null,
    lastAt: typeof lastAt === 'string' ? lastAt : null,
    lastError:
      lastError && typeof lastError.at === 'string' && typeof lastError.message === 'string'
        ? { at: lastError.at, message: lastError.message }
        : null,
  };
}

// Une seule sauvegarde à la fois (bouton pressé pendant la sauvegarde automatique…).
let running: Promise<void> | null = null;

/** Lance une sauvegarde ; renvoie le message d'erreur, ou null si elle est partie. */
export async function runBackup(prisma: Database, config: BackupConfig): Promise<string | null> {
  running ??= (async () => {
    try {
      const snapshot = await readSnapshot(prisma);
      await pushBackup(
        config,
        backupFiles(snapshot),
        `Sauvegarde du ${snapshot.createdAt.slice(0, 16).replace('T', ' à ')} (UTC)`,
      );
      await remember(prisma, LAST_AT, snapshot.createdAt);
      await remember(prisma, LAST_ERROR, null);
    } finally {
      running = null;
    }
  })();
  try {
    await running;
    return null;
  } catch (error) {
    // Seul le message d'une BackupError est affiché : il ne contient jamais le jeton.
    const message =
      error instanceof BackupError ? error.message : 'erreur inattendue (voir les journaux)';
    console.error(
      `Backup failed: ${message}`,
      error instanceof BackupError ? '' : (error as Error)?.name,
    );
    await remember(prisma, LAST_ERROR, { at: new Date().toISOString(), message }).catch(
      () => undefined,
    );
    return message;
  }
}

/** Dernier passage de 7 h à Paris (aujourd'hui, ou hier avant 7 h), heure d'été comprise. */
export function dailySlot(now: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZoneName: 'longOffset',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const offset = String(parts.timeZoneName).replace('GMT', '') || '+00:00';
  const slot = new Date(`${parts.year}-${parts.month}-${parts.day}T07:00:00${offset}`);
  // Avant 7 h : celui d'hier (12 h plus tôt tombe toujours hier après 7 h).
  return slot > now ? dailySlot(new Date(now.getTime() - 12 * HOUR)) : slot;
}

/** À faire si aucune sauvegarde n'a réussi depuis le dernier passage de 7 h. */
export const isBackupDue = (lastAt: string | Date | null, now: Date) =>
  !lastAt || new Date(lastAt) < dailySlot(now);

/**
 * Au démarrage du serveur : vérifie chaque heure, donc la sauvegarde part entre 7 h et 8 h ; une
 * sauvegarde manquée (site arrêté à 7 h) part dès le redémarrage.
 */
export function startBackupSchedule(prisma: Database) {
  const config = readBackupConfig(process.env);
  if (!config) return false;
  const check = async () => {
    try {
      const { lastAt } = await backupStatus(prisma);
      if (isBackupDue(lastAt, new Date())) await runBackup(prisma, config);
    } catch {
      console.error('Backup check failed (database unavailable).');
    }
  };
  // Premier contrôle peu après le démarrage, pour rattraper une sauvegarde manquée.
  setTimeout(() => void check(), 60_000).unref();
  setInterval(() => void check(), HOUR).unref();
  return true;
}
