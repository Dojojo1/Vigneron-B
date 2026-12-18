'use server';

import type { Prisma } from '@heritage/database';

import { audit } from '@/server/audit';
import { announce } from '@/server/live';
import { PAGES } from '@/server/pages';
import { requireDatabase, requireMember } from '@/server/session';

/** Ordre du menu, choisi par le propriétaire et visible par tout le domaine. */
export async function saveNavigationOrder(
  order: string[],
): Promise<{ ok: boolean; error?: string }> {
  const { member, access } = await requireMember('council');
  if (!access.allowed || access.kind !== 'owner') return { ok: false, error: 'Accès réservé.' };
  const known = new Set<string>(PAGES.map((page) => page.id));
  if (
    !Array.isArray(order) ||
    order.length !== known.size ||
    new Set(order).size !== order.length ||
    order.some((page) => typeof page !== 'string' || !known.has(page))
  ) {
    return { ok: false, error: 'Ordre du menu invalide.' };
  }
  await requireDatabase().$transaction(async (tx) => {
    const previous = await tx.setting.findUnique({ where: { key: 'navigationOrder' } });
    const before = Array.isArray(previous?.value) ? (previous.value as string[]) : [];
    const value = order as Prisma.InputJsonArray;
    await tx.setting.upsert({
      where: { key: 'navigationOrder' },
      create: { key: 'navigationOrder', value },
      update: { value },
    });
    if (JSON.stringify(before) !== JSON.stringify(order)) {
      await audit(tx, {
        actorId: member.id,
        kind: 'navigation_order_changed',
        page: 'council',
        result: 'success',
        detail: { before, after: order },
      });
    }
  });
  announce('access');
  return { ok: true };
}
