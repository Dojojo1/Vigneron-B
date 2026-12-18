import type { Prisma, Transaction } from '@heritage/database';

/** Ligne du journal permanent (jamais modifiée ni supprimée : la base le refuse). */
export interface AuditInput {
  actorId: string | null;
  kind: string;
  page?: string;
  result?: string;
  detail?: Prisma.InputJsonObject;
}

export async function audit(tx: Transaction, entry: AuditInput) {
  await tx.auditEntry.create({
    data: {
      actorId: entry.actorId,
      kind: entry.kind,
      page: entry.page ?? null,
      result: entry.result ?? null,
      detail: entry.detail ?? {},
    },
  });
}
