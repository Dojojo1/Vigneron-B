import type { Database } from '@heritage/database';

/** Logs du coffre relayés par le bot, du plus récent au plus ancien, 50 par page. */
export async function coffreLogs(db: Database, offset = 0) {
  const limit = 50;
  const total = await db.coffreLog.count();
  const start = Math.max(0, Math.min(offset, total ? Math.floor((total - 1) / limit) * limit : 0));
  const rows = await db.coffreLog.findMany({
    orderBy: [{ eventAt: 'desc' }, { sourceId: 'desc' }],
    skip: start,
    take: limit,
  });
  const exclusions = await db.coffreExclusion.findMany({
    where: { messageId: { in: [...new Set(rows.map((row) => row.messageId))] } },
  });
  const reasons = new Map(exclusions.map((item) => [item.messageId, item.reason]));
  return {
    entries: rows.map((row) => ({
      id: row.sourceId,
      eventAt: row.eventAt.getTime(),
      action: row.action,
      itemId: row.itemId,
      playerName: row.playerName,
      amount: Number(row.amount),
      sourceUrl: /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\//.test(row.sourceUrl)
        ? row.sourceUrl
        : null,
      exclusionReason: reasons.get(row.messageId) ?? null,
    })),
    pagination: { total, offset: start, limit, hasMore: start + limit < total },
  };
}

export type CoffreLogsView = Awaited<ReturnType<typeof coffreLogs>>;
