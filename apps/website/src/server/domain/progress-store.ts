import type { Prisma, Transaction } from '@heritage/database';

import { computeProgress, type Cohort } from './progress';

const COHORT_KEY = 'salesProgressCohort';

function readCohort(value: unknown): Cohort | null {
  if (!value || typeof value !== 'object') return null;
  const { start, createdFrom, memberIds } = value as Record<string, unknown>;
  if (
    typeof start !== 'string' ||
    typeof createdFrom !== 'string' ||
    Number.isNaN(Date.parse(start)) ||
    Number.isNaN(Date.parse(createdFrom)) ||
    !Array.isArray(memberIds) ||
    !memberIds.every((id) => Number.isSafeInteger(id))
  ) {
    return null;
  }
  return { start, createdFrom, memberIds: memberIds as number[] };
}

export interface ProgressChange {
  saleId: number;
  treated: number;
  amount: number;
  /** Le dossier vient d'être entièrement blanchi (ou ne l'est plus). */
  completed: boolean | null;
}

/**
 * Recalcule l'avancement des dossiers et l'enregistre. Renvoie les dossiers changés, pour mettre à
 * jour leurs fiches Discord et annoncer « en attente de récupération ».
 */
export async function refreshProgress(tx: Transaction, now: Date): Promise<ProgressChange[]> {
  const [sales, machines, setting] = await Promise.all([
    tx.sale.findMany({
      select: {
        id: true,
        amount: true,
        createdAt: true,
        receivedOn: true,
        status: true,
        progressDeduction: true,
        treated: true,
        completeNotified: true,
      },
    }),
    tx.machine.findMany({
      select: {
        id: true,
        amount: true,
        recovered: true,
        cancelled: true,
        historical: true,
        startedAt: true,
        recoveredAt: true,
      },
    }),
    tx.setting.findUnique({ where: { key: COHORT_KEY } }),
  ]);
  const result = computeProgress(
    sales.map((sale) => ({
      ...sale,
      amount: Number(sale.amount),
      progressDeduction: Number(sale.progressDeduction),
    })),
    machines.map((machine) => ({ ...machine, amount: Number(machine.amount) })),
    readCohort(setting?.value),
    now,
  );
  if (!result) return [];
  const changes: ProgressChange[] = [];
  for (const sale of sales) {
    const treated = result.treated.get(sale.id);
    if (treated === undefined) continue;
    const amount = Number(sale.amount);
    const complete = sale.status === 'active' && treated >= amount;
    const notify = sale.status === 'active' && complete !== sale.completeNotified;
    if (treated === Number(sale.treated) && !notify) continue;
    await tx.sale.update({
      where: { id: sale.id },
      data: { treated: BigInt(treated), ...(notify ? { completeNotified: complete } : {}) },
    });
    changes.push({ saleId: sale.id, treated, amount, completed: notify ? complete : null });
  }
  const value = result.cohort as unknown as Prisma.InputJsonObject;
  await tx.setting.upsert({
    where: { key: COHORT_KEY },
    create: { key: COHORT_KEY, value },
    update: { value },
  });
  return changes;
}
