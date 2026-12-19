import 'server-only';
import {
  promotionRequestSchema,
  type GameStaffRequest,
  type GameStaffResponse,
} from '@heritage/contracts';
import type { Database } from '@heritage/database';

import { listen } from '../live';

/** Une montée réservée mais non confirmée est rendue à vinbot après ce délai. */
const CLAIM_TIMEOUT_MS = 2 * 60_000;
/** Au-delà, la montée reste en erreur sur le site au lieu d'être retentée sans fin. */
const MAX_ATTEMPTS = 5;
/** Durée d'attente d'une demande ouverte de vinbot (sous le délai de 30 s de son côté). */
export const WAIT_MS = 25_000;

/**
 * Passage de vinbot (ADR 0008). Les employés et leurs rôles de grade sont sur le serveur Discord de
 * l'entreprise, où seul vinbot se trouve : il envoie les rôles de ce serveur et fait les montées de
 * grade validées sur le site. Il garde une demande ouverte : le site y répond dès qu'une montée est
 * validée, sinon au bout de WAIT_MS (2 à 3 petites demandes par minute).
 */
export async function gameStaffSync(
  prisma: Database,
  data: GameStaffRequest,
  now = () => new Date(),
  waitMs = WAIT_MS,
): Promise<GameStaffResponse> {
  // L'écoute commence avant la lecture : une montée validée entre les deux n'est pas manquée.
  let wake: () => void = () => {};
  let signalled = false;
  const stop = listen((topics) => {
    if (!topics.includes('grades')) return;
    signalled = true;
    wake();
  });
  try {
    await report(prisma, data, now());
    let promotions = await claim(prisma, now());
    if (!promotions.length && data.wait && !signalled) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, waitMs);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      promotions = await claim(prisma, now());
    }
    return { status: 'ok', promotions };
  } finally {
    stop();
  }
}

async function report(prisma: Database, data: GameStaffRequest, at: Date) {
  await prisma.$transaction(
    async (tx) => {
      const done = data.done.map(BigInt);
      if (done.length) {
        await tx.botRequest.updateMany({
          where: { id: { in: done }, kind: 'promote', doneAt: null },
          data: { doneAt: at, error: null },
        });
      }
      for (const failure of data.failed) {
        await tx.botRequest.updateMany({
          where: { id: BigInt(failure.id), kind: 'promote', doneAt: null },
          data: { claimedAt: null, error: failure.error },
        });
      }
      if (data.roles) {
        const ids = data.roles.map((role) => role.id);
        await tx.gameRole.deleteMany({ where: { id: { notIn: ids } } });
        for (const role of data.roles) {
          const { id, ...rest } = role;
          await tx.gameRole.upsert({ where: { id }, create: role, update: rest });
        }
      }
    },
    { timeout: 30_000 },
  );
}

/** Réserve les montées en attente pour vinbot. */
async function claim(prisma: Database, at: Date) {
  const pending = await prisma.botRequest.findMany({
    where: {
      kind: 'promote',
      doneAt: null,
      error: null,
      attempts: { lt: MAX_ATTEMPTS },
      OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(at.getTime() - CLAIM_TIMEOUT_MS) } }],
    },
    orderBy: { id: 'asc' },
    take: 10,
  });
  if (!pending.length) return [];
  await prisma.botRequest.updateMany({
    where: { id: { in: pending.map((row) => row.id) } },
    data: { claimedAt: at, attempts: { increment: 1 } },
  });
  return pending.flatMap((row) => {
    const request = promotionRequestSchema.safeParse(row.payload);
    return request.success ? [{ id: String(row.id), request: request.data }] : [];
  });
}
