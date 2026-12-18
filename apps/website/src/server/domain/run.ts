import 'server-only';
import { createHash } from 'node:crypto';
import type { Prisma } from '@heritage/database';

import { audit } from '../audit';
import { announce } from '../live';
import { requireDatabase } from '../session';
import {
  applyDomainAction,
  type Actor,
  type DomainAction,
  type DomainPage,
  type Values,
} from './actions';
import { DomainError } from './rules';

export type ActionResult =
  { ok: true; duplicate?: boolean; record?: string | null } | { ok: false; error: string };

const IDEMPOTENCY = /^[A-Za-z0-9_-]{16,100}$/;

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

/** Copie JSON (les montants `bigint` deviennent des nombres) pour le journal. */
function plain(value: unknown): Prisma.InputJsonValue | null {
  if (value === undefined || value === null) return null;
  return JSON.parse(
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'bigint' ? Number(item) : item,
    ),
  ) as Prisma.InputJsonValue;
}

/**
 * Exécute une opération métier pour un membre déjà autorisé : clé d'idempotence (le même envoi
 * n'est appliqué qu'une fois), journal permanent, demande au bot pour mettre Discord à jour, puis
 * annonce aux pages ouvertes.
 */
export async function runDomainAction(input: {
  page: DomainPage;
  action: DomainAction;
  id: string | null;
  values: Values;
  actor: Actor;
  idempotencyKey?: string | undefined;
  source?: 'site' | 'discord';
  /** Salon Discord d'où vient l'opération : la nouvelle fiche y est publiée. */
  channelId?: string | undefined;
}): Promise<ActionResult> {
  const { page, action, id, values, actor, idempotencyKey } = input;
  if (idempotencyKey !== undefined && !IDEMPOTENCY.test(idempotencyKey)) {
    return { ok: false, error: 'Identifiant d’envoi invalide.' };
  }
  const print = fingerprint({ page, action, id, values });
  const now = new Date();
  try {
    const result = await requireDatabase().$transaction(async (tx) => {
      if (idempotencyKey) {
        const previous = await tx.idempotencyKey.findUnique({
          where: { memberId_key: { memberId: actor.id, key: idempotencyKey } },
        });
        if (previous) {
          if (previous.fingerprint !== print) {
            throw new DomainError(
              'Cet identifiant d’envoi a déjà servi pour une autre opération.',
              409,
            );
          }
          return { ok: true as const, duplicate: true };
        }
      }
      const outcome = await applyDomainAction(tx, page, action, id, values, actor, now);
      if (outcome.changed) {
        await audit(tx, {
          actorId: actor.id,
          kind: 'business_action',
          page,
          result: 'success',
          detail: {
            action,
            record: outcome.record,
            source: input.source ?? 'site',
            before: plain(outcome.before),
            after: plain(outcome.after),
          },
        });
        await tx.botRequest.create({
          data: {
            kind: 'domain-change',
            payload: plain({
              page,
              action,
              record: outcome.record,
              progress: outcome.progress ?? [],
              actorName: actor.name.slice(0, 100),
              ...(input.channelId ? { channelId: input.channelId } : {}),
            }) as Prisma.InputJsonValue,
          },
        });
      }
      if (idempotencyKey) {
        await tx.idempotencyKey.create({
          data: { memberId: actor.id, key: idempotencyKey, fingerprint: print },
        });
      }
      return outcome.changed
        ? { ok: true as const, record: outcome.record }
        : { ok: true as const, duplicate: true, record: outcome.record };
    });
    if (!result.duplicate) announce('domain', 'bot');
    return result;
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, error: error.message };
    throw error;
  }
}
