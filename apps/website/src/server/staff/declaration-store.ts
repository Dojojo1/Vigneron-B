import 'server-only';
import type { Database, Prisma, Transaction } from '@heritage/database';
import { z } from 'zod';

import { brusselsDay, isoDay } from '../domain/time';
import {
  buildDeclaration,
  statementEditSchema,
  statementRowSchema,
  type StatementLog,
  type StatementRow,
} from './statement';

/** Déclaration enregistrée (ADR 0009) : lue par la page Déclaration et par la Comptabilité. */

export const declarationKey = (week: string) => `declaration:${week}`;
export const CATEGORY_MEMORY_KEY = 'declarationCategories';

const storedSchema = z.object({
  rows: statementRowSchema.array().default([]),
  edits: z.record(z.string(), statementEditSchema).default({}),
});
export type StoredDeclaration = z.infer<typeof storedSchema>;

export async function readDeclaration(db: Database | Transaction, week: string) {
  const row = await db.setting.findUnique({ where: { key: declarationKey(week) } });
  const parsed = storedSchema.safeParse(row?.value ?? {});
  return {
    stored: parsed.success ? parsed.data : { rows: [], edits: {} },
    savedAt: row?.updatedAt ?? null,
  };
}

export async function writeDeclaration(tx: Transaction, week: string, value: StoredDeclaration) {
  const key = declarationKey(week);
  if (!value.rows.length) {
    await tx.setting.deleteMany({ where: { key } });
    return;
  }
  const json = value as unknown as Prisma.InputJsonObject;
  await tx.setting.upsert({
    where: { key },
    create: { key, value: json },
    update: { value: json },
  });
}

export async function readCategoryMemory(db: Database | Transaction) {
  const row = await db.setting.findUnique({ where: { key: CATEGORY_MEMORY_KEY } });
  const parsed = z.record(z.string(), z.string()).safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : {};
}

export async function writeCategoryMemory(tx: Transaction, memory: Record<string, string>) {
  const value = memory as unknown as Prisma.InputJsonObject;
  await tx.setting.upsert({
    where: { key: CATEGORY_MEMORY_KEY },
    create: { key: CATEGORY_MEMORY_KEY, value },
    update: { value },
  });
}

const DAY_MS = 86_400_000;

/** Logs du bot qui peuvent confirmer le relevé : transferts, retraits, salaires, factures d'entreprise. */
export async function statementLogs(db: Database, start: Date, end: Date): Promise<StatementLog[]> {
  const logs = await db.gameLog.findMany({
    // Un jour de marge de chaque côté : le relevé et Discord ne coupent pas les jours à la même heure.
    where: {
      eventAt: { gte: new Date(start.getTime() - DAY_MS), lt: new Date(end.getTime() + DAY_MS) },
      kind: { in: ['transfer', 'salary', 'invoice'] },
    },
    orderBy: { eventAt: 'asc' },
    select: {
      sourceId: true,
      kind: true,
      eventAt: true,
      amount: true,
      details: true,
      targetName: true,
      description: true,
      sourceUrl: true,
    },
  });
  return logs
    .filter((log) => {
      const details = log.details as Record<string, unknown>;
      // Seules les factures d'entreprise arrivent sur le compte du domaine.
      return log.kind !== 'invoice' || details.business === 1;
    })
    .map((log) => {
      const details = log.details as Record<string, unknown>;
      const text = (key: string) => (typeof details[key] === 'string' ? details[key] : null);
      const party =
        log.kind === 'invoice'
          ? text('payer')
          : log.kind === 'salary'
            ? (log.targetName ?? text('recipient'))
            : (text('toJob') ?? text('toAccount'));
      return {
        id: log.sourceId,
        day: isoDay(brusselsDay(log.eventAt)),
        kind: log.kind,
        amount: Number(log.amount ?? 0),
        party: party || null,
        // La raison d'un transfert ou d'un retrait, sinon le texte du log.
        text: (text('reason') || log.description).slice(0, 200),
        sourceUrl: log.sourceUrl,
      };
    });
}

/** Lignes de la Déclaration d'une semaine, rangées et corrigées comme sur sa page. */
export async function weekDeclaration(db: Database, week: { key: string; start: Date; end: Date }) {
  const [{ stored, savedAt }, memory, logs] = await Promise.all([
    readDeclaration(db, week.key),
    readCategoryMemory(db),
    statementLogs(db, week.start, week.end),
  ]);
  const nextKey = isoDay(brusselsDay(week.end));
  const inWeek = (day: string) => day >= week.key && day < nextKey;
  const rows: StatementRow[] = stored.rows.filter((row) => inWeek(row.day));
  const { lines, missing } = buildDeclaration({ rows, edits: stored.edits, memory, logs });
  return { stored, savedAt, rows, lines, missing, inWeek };
}
