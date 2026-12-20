import 'server-only';
import type { Database } from '@heritage/database';

import { audit } from '../audit';
import { sniffImage } from '../images';

/**
 * Captures du relevé du jeu gardées sur le site (ADR 0013), une liste par semaine : elles
 * reviennent sur tout appareil connecté. Chaque image est vérifiée à ses premiers octets ; les
 * semaines de plus de 5 semaines sont effacées à chaque ajout.
 */

/** Une capture : 10 Mo au plus, comme une photo de profil. */
export const MAX_CAPTURE_BYTES = 10 * 1024 * 1024;
/** Captures par semaine au plus. */
export const MAX_CAPTURES_PER_WEEK = 60;
const KEPT_WEEKS = 5;

export class CaptureRefused extends Error {}

/** Identifiants des captures de la semaine, dans l'ordre d'ajout. */
export async function listCaptures(db: Database, week: string) {
  const rows = await db.statementCapture.findMany({
    where: { week },
    orderBy: { position: 'asc' },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

export function readCapture(db: Database, id: string) {
  return db.statementCapture.findUnique({ where: { id }, select: { type: true, data: true } });
}

/** Ajoute une capture à la semaine ; renvoie son identifiant. */
export async function addCapture(
  db: Database,
  week: string,
  bytes: Uint8Array<ArrayBuffer>,
  actorId: string,
) {
  if (!bytes.length || bytes.length > MAX_CAPTURE_BYTES) {
    throw new CaptureRefused('Capture trop lourde (10 Mo au plus).');
  }
  const type = sniffImage(bytes);
  if (!type) throw new CaptureRefused('Ce fichier n’est pas une image PNG, JPG ou WebP.');
  return db.$transaction(async (tx) => {
    const last = await tx.statementCapture.aggregate({
      where: { week },
      _max: { position: true },
      _count: { _all: true },
    });
    if (last._count._all >= MAX_CAPTURES_PER_WEEK) {
      throw new CaptureRefused(`${MAX_CAPTURES_PER_WEEK} captures au plus par semaine.`);
    }
    const { id } = await tx.statementCapture.create({
      data: {
        week,
        position: (last._max.position ?? -1) + 1,
        type,
        data: bytes,
        addedById: actorId,
      },
      select: { id: true },
    });
    // Les semaines sont des lundis « AAAA-MM-JJ » : l'ordre du texte est celui des dates.
    await tx.statementCapture.deleteMany({ where: { week: { lt: oldestKept(week) } } });
    return id;
  });
}

/** Efface les captures de la semaine (« Effacer les captures »). */
export async function clearCaptures(db: Database, week: string, actorId: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.statementCapture.deleteMany({ where: { week } });
    if (count) {
      await audit(tx, {
        actorId,
        kind: 'statement_captures_cleared',
        page: 'declaration',
        detail: { week, count },
      });
    }
  });
}

/** Lundi le plus ancien gardé : KEPT_WEEKS semaines avant celle donnée. */
export function oldestKept(week: string) {
  const day = new Date(`${week}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 7 * KEPT_WEEKS);
  return day.toISOString().slice(0, 10);
}
