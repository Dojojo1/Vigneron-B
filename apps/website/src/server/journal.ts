import type { Database, Prisma } from '@heritage/database';

import { memberName } from './identity';
import { PAGES } from './pages';
import { saleReferences } from './domain/views';
import { brusselsInstant, parseIsoDay, addDays } from './domain/time';

/**
 * Journal permanent (`backend/auditing.py`, `query_log`) : les actions du domaine, leur résultat et
 * la raison d'un échec. Les événements techniques (connexions, sessions) restent hors de cette vue.
 */
export const JOURNAL_KINDS = [
  'business_action',
  'company_history_declared',
  'navigation_order_changed',
  'permissions_changed',
  'access_matrix_changed',
  'access_account_created',
  'access_account_permissions_changed',
  'access_account_code_rotated',
  'access_account_deleted',
  'site_access_revoked',
  'site_access_restored',
] as const;

export const JOURNAL_RESULTS = ['success', 'failure', 'refused', 'duplicate'] as const;

export interface JournalFilters {
  q: string;
  actor: string;
  page: string;
  result: string;
  from: string;
  to: string;
  limit: number;
  before: bigint | null;
}

const text = (value: string | undefined, max = 100) => (value ?? '').trim().slice(0, max);

export function readJournalFilters(search: Record<string, string | undefined>): JournalFilters {
  const limit = Number(search.limit);
  const before = /^-?\d{1,18}$/.test(search.before ?? '') ? BigInt(search.before!) : null;
  const page = text(search.page);
  const result = text(search.result);
  return {
    q: text(search.q),
    actor: text(search.actor),
    page: PAGES.some((item) => item.id === page) ? page : '',
    result: (JOURNAL_RESULTS as readonly string[]).includes(result) ? result : '',
    from: parseIsoDay(search.from) ? search.from! : '',
    to: parseIsoDay(search.to) ? search.to! : '',
    limit: [10, 20, 50].includes(limit) ? limit : 10,
    before,
  };
}

function dayStart(day: string) {
  const civil = parseIsoDay(day);
  return civil && brusselsInstant(civil, 0, 0);
}

export async function queryJournal(db: Database, filters: JournalFilters) {
  const where: Prisma.AuditEntryWhereInput[] = [{ kind: { in: [...JOURNAL_KINDS] } }];
  if (filters.actor) where.push({ actorId: filters.actor });
  if (filters.page) where.push({ page: filters.page });
  if (filters.result) where.push({ result: filters.result });
  if (filters.before !== null) where.push({ id: { lt: filters.before } });
  const from = filters.from && dayStart(filters.from);
  if (from) where.push({ at: { gte: from } });
  const toDay = filters.to && parseIsoDay(filters.to);
  const to = toDay && brusselsInstant(addDays(toDay, 1), 0, 0);
  if (to) where.push({ at: { lt: to } });
  if (filters.q) {
    const people = await db.member.findMany({
      where: {
        OR: [
          { username: { contains: filters.q, mode: 'insensitive' } },
          { displayName: { contains: filters.q, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
      take: 200,
    });
    where.push({
      OR: [
        { actorId: { contains: filters.q, mode: 'insensitive' } },
        { actorId: { in: people.map((person) => person.id) } },
        { kind: { contains: filters.q, mode: 'insensitive' } },
        { detail: { path: ['action'], string_contains: filters.q } },
        { detail: { path: ['record'], string_contains: filters.q } },
      ],
    });
  }
  const rows = await db.auditEntry.findMany({
    where: { AND: where },
    orderBy: { id: 'desc' },
    take: filters.limit + 1,
    select: {
      id: true,
      at: true,
      actorId: true,
      kind: true,
      page: true,
      result: true,
      detail: true,
    },
  });
  const shown = rows.slice(0, filters.limit);
  const actorIds = [
    ...new Set(shown.map((row) => row.actorId).filter((id): id is string => Boolean(id))),
  ];
  const [actors, sales] = await Promise.all([
    db.member.findMany({
      where: { id: { in: actorIds } },
      select: {
        id: true,
        username: true,
        displayName: true,
        accessAccount: { select: { loginName: true } },
      },
    }),
    shown.some((row) => row.page === 'sales')
      ? db.sale.findMany({ select: { id: true, receivedOn: true, createdAt: true } })
      : [],
  ]);
  const names = new Map(
    actors.map((actor) => [
      actor.id,
      memberName({ ...actor, loginName: actor.accessAccount?.loginName ?? null }),
    ]),
  );
  const refs = saleReferences(sales);
  return {
    entries: shown.map((row) => {
      const detail = (row.detail ?? {}) as Record<string, unknown>;
      const record = detail.record ?? detail.recordId ?? null;
      const error = detail.error;
      return {
        id: String(row.id),
        at: row.at.getTime(),
        actorId: row.actorId,
        actorName:
          (row.actorId && names.get(row.actorId)) ||
          (typeof detail.actorName === 'string' ? detail.actorName : null),
        kind: row.kind,
        page: row.page,
        action: typeof detail.action === 'string' ? detail.action : null,
        result: row.result ?? 'success',
        record:
          record === null
            ? null
            : row.page === 'sales' && refs[String(record).padStart(3, '0')]
              ? `Dossier #${refs[String(record).padStart(3, '0')]}`
              : String(record),
        error: typeof error === 'string' ? error.slice(0, 180) : null,
      };
    }),
    nextBefore: rows.length > filters.limit ? String(shown.at(-1)!.id) : null,
  };
}

export type JournalEntry = Awaited<ReturnType<typeof queryJournal>>['entries'][number];

/** Détail complet d'un événement du journal (ouvert à la demande). */
export async function journalEntry(db: Database, id: string) {
  if (!/^-?\d{1,18}$/.test(id)) return null;
  const row = await db.auditEntry.findFirst({
    where: { id: BigInt(id), kind: { in: [...JOURNAL_KINDS] } },
    select: { id: true, kind: true, actorId: true, detail: true },
  });
  return row && { id: String(row.id), kind: row.kind, actorId: row.actorId, detail: row.detail };
}
