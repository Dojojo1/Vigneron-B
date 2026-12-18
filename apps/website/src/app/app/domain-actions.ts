'use server';

import { isDomainAction, type DomainAction } from '@/server/domain/actions';
import { runDomainAction, type ActionResult } from '@/server/domain/run';
import { memberName } from '@/server/identity';
import { requireMember } from '@/server/session';

/**
 * Opération métier lancée depuis une page (bouton ou formulaire). Le membre est relu en base et son
 * droit sur la page vérifié à chaque envoi ; l'auteur vient toujours de la session.
 */
export async function performDomainAction(
  page: string,
  action: string,
  id: string | null,
  values: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<ActionResult> {
  if (!isDomainAction(page, action))
    return { ok: false, error: 'Action interdite pour cet espace.' };
  const { member } = await requireMember(page);
  if (
    (id !== null && (typeof id !== 'string' || id.length > 200)) ||
    !values ||
    typeof values !== 'object' ||
    Array.isArray(values) ||
    Object.keys(values).length > 160
  ) {
    return { ok: false, error: 'Formulaire invalide.' };
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith('_')) continue;
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) {
      return { ok: false, error: 'Formulaire invalide.' };
    }
    if (typeof value === 'string' && value.length > 200) {
      return { ok: false, error: 'Formulaire invalide.' };
    }
    clean[key] = value;
  }
  return runDomainAction({
    page,
    action: action as DomainAction,
    id,
    values: clean,
    actor: { id: member.id, name: memberName(member) },
    idempotencyKey,
  });
}
