import type { Database } from '@heritage/database';

import {
  currentBatch,
  machineFinish,
  machineRow,
  saleNumber,
  saleRow,
  tombolaRow,
  type MachineRow,
  type SaleRow,
} from './records';
import { RULES, splitAmounts } from './rules';
import { readSaleChoices } from './settings';
import { addDays, brusselsDay, brusselsParts, isoDay, isoWeek, mondayOf } from './time';

/**
 * Lectures des pages du domaine (`backend/views.py` du site actuel), calculées côté serveur. Les
 * montants sont des nombres de dollars ; une valeur `null` signifie « Indisponible ».
 */

export interface Pagination {
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export function paginate<T>(rows: readonly T[], offset: number, limit: number) {
  const total = rows.length;
  // Une suppression sur la dernière page ne doit pas laisser une page vide isolée.
  const start = Math.max(0, Math.min(offset, total ? Math.floor((total - 1) / limit) * limit : 0));
  return {
    rows: rows.slice(start, start + limit),
    pagination: {
      total,
      offset: start,
      limit,
      hasMore: start + limit < total,
    } satisfies Pagination,
  };
}

export const readOffset = (raw: string | undefined) => {
  const value = Number(raw ?? 0);
  return Number.isSafeInteger(value) && value >= 0 && value <= 10_000_000 ? value : 0;
};

const search = (value: unknown) => String(value ?? '').toLocaleLowerCase('fr');

/** Jour d'un dossier pour sa référence : jour reçu, sinon jour de création (Bruxelles). */
const saleDay = (sale: Pick<SaleRow, 'receivedOn' | 'createdAt'>) =>
  sale.receivedOn ?? brusselsDay(sale.createdAt);

/** Références courtes par semaine (S26-47-01), sans changer les numéros de dossier. */
export function saleReferences(sales: readonly Pick<SaleRow, 'id' | 'receivedOn' | 'createdAt'>[]) {
  const groups = new Map<string, Pick<SaleRow, 'id' | 'receivedOn' | 'createdAt'>[]>();
  for (const sale of sales) {
    const { year, week } = isoWeek(saleDay(sale));
    const key = `${year}-${week}`;
    groups.set(key, [...(groups.get(key) ?? []), sale]);
  }
  const result: Record<string, string> = {};
  for (const rows of groups.values()) {
    rows
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id)
      .forEach((sale, index) => {
        const { year, week } = isoWeek(saleDay(sale));
        result[saleNumber(sale.id)] =
          `S${String(year % 100).padStart(2, '0')}-${String(week).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
      });
  }
  return result;
}

export interface Financial {
  gross: number;
  company: number;
  group: number;
  loss: number;
  treated: number;
  pending: number;
  restitute: number;
}

export function financial(sales: readonly SaleRow[]): Financial {
  const valid = sales.filter((sale) => sale.status !== 'cancelled');
  const gross = valid.reduce((sum, sale) => sum + sale.amount, 0);
  const open = valid.filter((sale) => sale.status === 'active');
  return {
    gross,
    ...splitAmounts(gross),
    treated: valid.reduce((sum, sale) => sum + Math.min(sale.amount, sale.treated), 0),
    pending: open.reduce((sum, sale) => sum + Math.max(0, sale.amount - sale.treated), 0),
    restitute: open
      .filter((sale) => sale.treated >= sale.amount)
      .reduce((sum, sale) => sum + splitAmounts(sale.amount).group, 0),
  };
}

const loadSales = async (db: Database) => (await db.sale.findMany()).map(saleRow);
const loadMachines = async (db: Database) => (await db.machine.findMany()).map(machineRow);

/** Lot affiché avec son heure de fin (les dates passent en millisecondes vers la page). */
export function machineView(machine: MachineRow) {
  return {
    id: saleNumber(machine.id),
    amount: machine.amount,
    launchedBy: machine.launchedBy,
    start: machine.startedAt.getTime(),
    finishAt: machineFinish(machine),
    recovered: machine.recovered,
    recoveredBy: machine.recoveredBy,
    recoveredAt: machine.recoveredAt?.getTime() ?? null,
    cancelled: machine.cancelled,
    machineCount: machine.machineCount,
    lotLabel: machine.lotLabel,
    lotYear: machine.lotYear,
    historical: machine.historical,
  };
}
export type MachineView = ReturnType<typeof machineView>;

export function saleView(sale: SaleRow, refs: Record<string, string>) {
  return {
    id: saleNumber(sale.id),
    ref: refs[saleNumber(sale.id)] ?? saleNumber(sale.id),
    group: sale.group,
    giver: sale.giver,
    amount: sale.amount,
    treated: Math.min(sale.amount, sale.treated),
    receivedDate: sale.receivedOn ? isoDay(sale.receivedOn).split('-').reverse().join('/') : null,
    employee: sale.employee,
    employeeId: sale.employeeId,
    created: sale.createdAt.getTime(),
    status: sale.status,
    manualStatus: sale.manualStatus,
    receiver: sale.receiver,
    returnedDate: sale.returnedOn ? isoDay(sale.returnedOn).split('-').reverse().join('/') : null,
    archive: sale.archive,
  };
}
export type SaleView = ReturnType<typeof saleView>;

/** Mouvements du domaine depuis le lundi, à Bruxelles. */
const thisMonday = (now: Date) => mondayOf(brusselsDay(now));

/**
 * Gain de l'entreprise : sa part (15 %) du montant blanchi par les lots lancés, soit 150 000 $ pour
 * un lot de 1 000 000 $ (5 machines à 200 000 $). L'ancien site comptait 150 000 $ par machine.
 */
export function companyGain(lots: readonly Pick<MachineRow, 'amount'>[]) {
  return Math.round(lots.reduce((sum, lot) => sum + lot.amount, 0) * (RULES.split.company / 100));
}

export function overviewMetrics(
  sales: readonly SaleRow[],
  machines: readonly MachineRow[],
  now: Date,
) {
  // Les dossiers archivés restent comptés tant que leur blanchiment n'est pas fini.
  const current = sales.filter(
    (sale) =>
      sale.status !== 'cancelled' &&
      (!sale.archive || (sale.status === 'active' && sale.treated < sale.amount)),
  );
  const monday = thisMonday(now).getTime();
  const today = brusselsDay(now).getTime();
  const cycles = machines.filter((machine) => {
    if (machine.cancelled || machine.historical) return false;
    const day = brusselsDay(machine.startedAt).getTime();
    return day >= monday && day <= today;
  });
  return {
    received: current.reduce((sum, sale) => sum + sale.amount, 0),
    processed: current.reduce((sum, sale) => sum + Math.min(sale.amount, sale.treated), 0),
    companyGain: companyGain(cycles),
  };
}

export async function botConnection(db: Database, now = Date.now()) {
  const seen = await db.setting.findUnique({ where: { key: 'botLastSeen' } });
  const at = typeof seen?.value === 'number' ? seen.value : null;
  const enabled = Boolean(process.env.API_SERVICE_CREDENTIAL);
  return { enabled, online: Boolean(enabled && at && now - at < 90_000), lastSeen: at };
}

export async function overviewPage(db: Database, now = new Date()) {
  const [sales, machines, bot] = await Promise.all([
    loadSales(db),
    loadMachines(db),
    botConnection(db),
  ]);
  const batch = currentBatch(machines);
  return {
    metrics: overviewMetrics(sales, machines, now),
    batch: batch && machineView(batch),
    botConnection: bot,
  };
}

/** Lot en cours, pour les rappels de la barre du haut et la page Machines. */
export async function activeBatch(db: Database) {
  const batch = currentBatch(await loadMachines(db));
  return batch && machineView(batch);
}

export type SalesScope = string;

export async function salesPage(
  db: Database,
  {
    scope = 'current',
    query = '',
    offset = 0,
  }: { scope?: string; query?: string; offset?: number },
  now = new Date(),
) {
  const [sales, archives, sheets, coffre, choices] = await Promise.all([
    loadSales(db),
    db.salesArchive.findMany(),
    db.archiveSheet.findMany({ include: { _count: { select: { rows: true } } } }),
    coffreCheck(db),
    readSaleChoices(db),
  ]);
  const refs = saleReferences(sales);
  const importedArchives = sheets
    .map((sheet) => ({ id: String(sheet.sheetId), name: sheet.name, count: sheet._count.rows }))
    .sort((a, b) => Number(b.name.slice(1)) - Number(a.name.slice(1)));
  const salesArchives = archives
    .map((archive) => ({
      name: archive.name,
      year: archive.year,
      week: archive.week,
      sequence: archive.sequence,
      closedAt: archive.closedAt?.getTime() ?? null,
    }))
    .sort((a, b) => (a.closedAt ?? 0) - (b.closedAt ?? 0) || a.name.localeCompare(b.name));
  const q = search(query.trim());
  const base = { refs, salesArchives, importedArchives, coffreCheck: coffre, scope, choices };

  const sheet = sheets.find(
    (item) =>
      scope === `sheet:${item.sheetId}` ||
      scope.toLocaleLowerCase('fr') === item.name.toLowerCase(),
  );
  if (sheet) {
    const rows = (
      await db.archiveRow.findMany({ where: { sheetId: sheet.sheetId }, orderBy: { row: 'asc' } })
    ).map((row) => ({
      row: row.row,
      amount: row.amount === null ? null : Number(row.amount),
      receivedDate: row.receivedDate,
      returnedDate: row.returnedDate,
      group: row.group,
      employee: row.employee,
      giver: row.giver,
      receiver: row.receiver,
      status: row.status,
    }));
    const known = rows.every((row) => row.amount !== null);
    const gross = known ? rows.reduce((sum, row) => sum + (row.amount ?? 0), 0) : null;
    const filtered = rows.filter((row) =>
      search([row.row, row.group, row.employee, row.giver, row.receivedDate].join(' ')).includes(q),
    );
    const page = paginate(filtered, offset, 50);
    return {
      ...base,
      kind: 'sheet' as const,
      sheet: { id: String(sheet.sheetId), name: sheet.name, count: rows.length },
      archiveRows: page.rows,
      pagination: page.pagination,
      scopeCount: rows.length,
      totals: gross === null ? null : { gross, ...splitAmounts(gross) },
      archiveIncomplete: !known,
    };
  }

  const week = isoWeek(brusselsDay(now));
  const selected = sales.filter((sale) => {
    if (scope === 'all') return true;
    if (scope === 'open') return sale.status === 'active';
    if (scope === 'current') {
      const saleWeek = isoWeek(saleDay(sale));
      return (
        !sale.archive &&
        (sale.status === 'active' || (saleWeek.year === week.year && saleWeek.week === week.week))
      );
    }
    return sale.archive === scope;
  });
  const totals = financial(selected);
  const filtered = selected
    .filter((sale) =>
      search(
        [
          saleNumber(sale.id),
          sale.group,
          sale.employee,
          sale.giver,
          refs[saleNumber(sale.id)],
        ].join(' '),
      ).includes(q),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id);
  const page = paginate(filtered, offset, 50);
  return {
    ...base,
    kind: 'sales' as const,
    week,
    sales: page.rows.map((sale) => saleView(sale, refs)),
    pagination: page.pagination,
    scopeCount: selected.length,
    totals: {
      gross: totals.gross,
      company: totals.company,
      group: totals.group,
      loss: totals.loss,
    },
  };
}

export type MachineStatus = 'running' | 'ready' | 'recovered' | 'cancelled' | 'unconfirmed';

export function machineStatus(machine: MachineView, now = Date.now()): MachineStatus {
  if (machine.cancelled) return 'cancelled';
  if (machine.recovered) return 'recovered';
  if (machine.historical) return 'unconfirmed';
  return machine.finishAt <= now ? 'ready' : 'running';
}

const MACHINE_STATUSES = ['all', 'running', 'ready', 'recovered', 'cancelled', 'unconfirmed'];

export async function machinesPage(
  db: Database,
  { status = 'all', query = '', offset = 0 }: { status?: string; query?: string; offset?: number },
  now = new Date(),
) {
  const machines = await loadMachines(db);
  const views = machines.map(machineView);
  const batch = currentBatch(machines);
  const filter = MACHINE_STATUSES.includes(status) ? status : 'all';
  const q = search(query.trim());
  const rows = views
    .filter(
      (machine) =>
        search(
          [
            machine.id,
            machine.lotLabel,
            machine.lotYear,
            machine.launchedBy,
            machine.recoveredBy,
          ].join(' '),
        ).includes(q) &&
        (filter === 'all' || machineStatus(machine, now.getTime()) === filter),
    )
    .sort((a, b) => b.start - a.start);
  const page = paginate(rows, offset, 5);
  const month = brusselsParts(now);
  const inMonth = (instant: number | null) => {
    if (instant === null) return false;
    const p = brusselsParts(instant);
    return p.year === month.year && p.month === month.month;
  };
  const tracked = views.filter((machine) => !machine.cancelled && !machine.historical);
  const recovered = tracked.filter((machine) => machine.recovered && inMonth(machine.recoveredAt));
  return {
    batch: batch && machineView(batch),
    history: page.rows,
    pagination: page.pagination,
    total: views.length,
    status: filter,
    month: {
      launched: tracked.filter((machine) => inMonth(machine.start)).length,
      recovered: recovered.length,
      amount: recovered.reduce((sum, machine) => sum + machine.amount, 0),
    },
    sheetCount: await db.machineSheetRow.count(),
  };
}

export async function machineSheetRows(db: Database, offset = 0) {
  const rows = await db.machineSheetRow.findMany({ orderBy: [{ sheet: 'asc' }, { row: 'asc' }] });
  const page = paginate(
    rows.map((row) => ({ ...row, amount: Number(row.amount) })),
    offset,
    50,
  );
  return page;
}

export async function tombolaPage(db: Database, week: string | undefined, now = new Date()) {
  const current = isoDay(thisMonday(now));
  const records = (
    await db.tombolaRecord.findMany({ include: { vehicles: true }, orderBy: { createdAt: 'asc' } })
  ).map(tombolaRow);
  const weeks = [...new Set([current, ...records.map((record) => isoDay(record.week))])]
    .sort()
    .reverse();
  const selected = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : current;
  return {
    weeks,
    week: selected,
    records: records
      .filter((record) => isoDay(record.week) === selected)
      .map((record) => ({ ...record, week: isoDay(record.week) })),
  };
}

export async function vehicleCatalog(db: Database) {
  const rows = await db.catalogVehicle.findMany({ orderBy: { name: 'asc' } });
  return {
    voitures: rows.filter((row) => row.kind === 'voitures').map((row) => row.name),
    motos: rows.filter((row) => row.kind === 'motos').map((row) => row.name),
  };
}

export async function historyEvents(db: Database, { offset = 0, all = false } = {}) {
  const [total, sales] = await Promise.all([db.domainEvent.count(), loadSales(db)]);
  const limit = all ? Math.max(total, 1) : 50;
  const start = Math.max(0, Math.min(offset, total ? Math.floor((total - 1) / limit) * limit : 0));
  const events = await db.domainEvent.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: start,
    take: limit,
  });
  return {
    events: events.map((event) => ({
      id: event.id,
      created: event.createdAt.getTime(),
      action: event.action,
      target: event.target,
      title: event.title,
      detail: event.detail,
      author: event.author,
    })),
    refs: saleReferences(sales),
    pagination: { total, offset: start, limit, hasMore: start + limit < total },
  };
}

/** Dernier total déclaré par le propriétaire et total actualisé avec les nouveaux dossiers. */
export async function companyHistory(db: Database, sales?: readonly SaleRow[]) {
  const reference = await db.companyHistory.findFirst({ orderBy: { recordedAt: 'desc' } });
  if (!reference) return null;
  const rows = sales ?? (await loadSales(db));
  let gross = Number(reference.gross);
  let operations = Number(reference.operations);
  let deltaGross = 0;
  let completed = true;
  const opening = await db.sale.findMany({
    where: { openingRef: reference.id },
    select: { id: true, openingAmount: true },
  });
  const covered = new Map(opening.map((sale) => [sale.id, sale.openingAmount]));
  for (const sale of rows) {
    const current = sale.status === 'cancelled' ? 0 : sale.amount;
    if (covered.has(sale.id)) {
      const before = covered.get(sale.id);
      if (before === null || before === undefined) continue;
      deltaGross += current - Number(before);
      operations += Number(sale.status !== 'cancelled') - Number(Number(before) > 0);
    } else if (sale.createdAt > reference.recordedAt) {
      deltaGross += current;
      operations += Number(sale.status !== 'cancelled');
      if (sale.status === 'active') completed = false;
    }
  }
  gross += deltaGross;
  return {
    id: reference.id,
    asOf: isoDay(reference.asOf),
    declared: {
      gross: Number(reference.gross),
      company: Number(reference.company),
      group: Number(reference.group),
      operations: Number(reference.operations),
    },
    total: {
      gross,
      company: Number(reference.company) + (deltaGross * RULES.split.company) / 100,
      group: Number(reference.group) + (deltaGross * RULES.split.group) / 100,
      operations,
    },
    completed,
    additionalOperations: operations - Number(reference.operations),
  };
}
export type CompanyHistoryView = NonNullable<Awaited<ReturnType<typeof companyHistory>>>;

export function monthlySales(sales: readonly SaleRow[], now: Date) {
  const p = brusselsParts(now);
  const rows: SaleRow[] = [];
  let undated = 0;
  for (const sale of sales) {
    if (sale.status === 'cancelled') continue;
    if (!sale.receivedOn) {
      undated++;
      continue;
    }
    const monday = mondayOf(sale.receivedOn);
    if (monday.getUTCFullYear() === p.year && monday.getUTCMonth() + 1 === p.month) rows.push(sale);
  }
  const gross = rows.reduce((sum, sale) => sum + sale.amount, 0);
  return {
    month: `${p.year}-${String(p.month).padStart(2, '0')}`,
    count: rows.length,
    received: gross,
    company: Math.floor((gross * 15) / 100),
    group: Math.floor((gross * 80) / 100),
    treated: rows.reduce((sum, sale) => sum + Math.min(sale.amount, sale.treated), 0),
    undatedCount: undated,
  };
}

const DAY_LABELS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

export async function statsPage(db: Database, now = new Date()) {
  const sales = await loadSales(db);
  const today = brusselsDay(now);
  const days = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6)).map((day) => ({
    label: DAY_LABELS[(day.getUTCDay() + 6) % 7]!,
    amount: sales
      .filter(
        (sale) =>
          sale.status !== 'cancelled' && brusselsDay(sale.createdAt).getTime() === day.getTime(),
      )
      .reduce((sum, sale) => sum + sale.amount, 0),
  }));
  return {
    summary: financial(sales),
    monthly: monthlySales(sales, now),
    days,
    companyHistory: await companyHistory(db, sales),
  };
}

export interface RankingRow {
  id: string;
  name: string;
  count: number;
}

export async function rankingsPage(db: Database, now = new Date()) {
  const [machines, legacy] = await Promise.all([loadMachines(db), db.machineWeekCount.findMany()]);
  const current = isoDay(thisMonday(now));
  const weeks = new Map<string, Map<string, RankingRow>>();
  const add = (week: string, id: string, name: string, count: number) => {
    const rows = weeks.get(week) ?? new Map<string, RankingRow>();
    const row = rows.get(id) ?? { id, name, count: 0 };
    row.name = name;
    row.count += count;
    rows.set(id, row);
    weeks.set(week, rows);
  };
  for (const machine of machines) {
    if (machine.cancelled || machine.historical || !machine.launchedBy) continue;
    const week = isoDay(mondayOf(brusselsDay(machine.startedAt)));
    add(
      week,
      machine.actorId ?? `legacy:${machine.launchedBy.toLocaleLowerCase('fr')}`,
      machine.launchedBy,
      1,
    );
  }
  // Anciens compteurs : seulement pour les semaines sans lot suivi.
  const tracked = new Set(weeks.keys());
  for (const row of legacy) {
    const week = isoDay(row.weekStart);
    if (!tracked.has(week) && row.count > 0) add(week, row.memberKey, row.name, row.count);
  }
  if (!weeks.has(current)) weeks.set(current, new Map());
  const sorted = (rows: Iterable<RankingRow>) =>
    [...rows].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id),
    );
  const reports = [...weeks.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([week, rows]) => ({
      key: week === current ? 'current' : week,
      weekStart: week,
      rows: sorted(rows.values()),
    }));
  const all = new Map<string, RankingRow>();
  for (const rows of weeks.values()) {
    for (const [id, row] of rows) {
      const total = all.get(id) ?? { ...row, count: 0 };
      total.name = row.name;
      total.count += row.count;
      all.set(id, total);
    }
  }
  return { reports, global: sorted(all.values()) };
}

/** Le contrôle commence au premier log suivi (16/11/2026 à 20 h 11 min 33 s, heure de Bruxelles). */
const CONTROL_EVENT = new Date('2026-11-16T20:11:33+01:00');

/**
 * Contrôle du coffre (`backend/coffre.py`) : la progression des dossiers suivis depuis le départ
 * du contrôle ne doit pas dépasser les lots lancés depuis et récupérés.
 */
export async function coffreCheck(db: Database) {
  const targets = await db.coffreCheck.findMany();
  if (!targets.length) return null;
  const excluded = (await db.coffreExclusion.findMany({ select: { messageId: true } })).map(
    (row) => row.messageId,
  );
  const [sales, machines, movements] = await Promise.all([
    db.sale.findMany({ where: { id: { in: targets.map((target) => target.saleId) } } }),
    loadMachines(db),
    db.coffreLog.groupBy({
      by: ['itemId', 'action'],
      where: { eventAt: { gte: CONTROL_EVENT }, messageId: { notIn: excluded } },
      _sum: { amount: true },
    }),
  ]);
  const byId = new Map(sales.map((sale) => [sale.id, saleRow(sale)]));
  const ordered = [...targets].sort(
    (a, b) =>
      (byId.get(a.saleId)?.createdAt.getTime() ?? 0) -
        (byId.get(b.saleId)?.createdAt.getTime() ?? 0) || a.saleId - b.saleId,
  );
  const started = Math.min(...targets.map((target) => target.startedAt.getTime()));
  let recovered = 0;
  for (const machine of machines) {
    if (!machine.recovered || machine.cancelled || machine.historical) continue;
    if (machine.startedAt.getTime() < started || machine.amount <= 0) continue;
    if (machine.recoveredAt && machine.recoveredAt < machine.startedAt) continue;
    recovered += machine.amount;
  }
  const entries = ordered.map((target) => {
    const sale = byId.get(target.saleId);
    const treated = sale ? Math.min(sale.amount, sale.treated) : null;
    return {
      id: saleNumber(target.saleId),
      baseline: Number(target.baselineTreated),
      delta: treated === null ? null : treated - Number(target.baselineTreated),
      sameAmount: sale?.amount === Number(target.baselineAmount),
      issue: null as { unexplained: number; available: number } | null,
    };
  });
  const known = entries.every(
    (entry) => entry.delta !== null && entry.delta >= 0 && entry.sameAmount,
  );
  const delta = known ? entries.reduce((sum, entry) => sum + (entry.delta ?? 0), 0) : null;
  if (known) {
    let allocated = 0;
    for (const entry of entries) {
      const available = Math.max(0, recovered - allocated);
      if ((entry.delta ?? 0) > available) {
        entry.issue = { unexplained: (entry.delta ?? 0) - available, available };
      }
      allocated += entry.delta ?? 0;
    }
  }
  const status =
    delta === null
      ? 'unavailable'
      : delta > recovered
        ? 'mismatch'
        : delta === 0 && recovered === 0
          ? 'waiting'
          : delta === recovered
            ? 'matched'
            : 'unmatched';
  const totals = { money: 0, saleMoney: 0 };
  for (const row of movements) {
    const value = Number(row._sum.amount ?? 0n) * (row.action === 'depot' ? 1 : -1);
    if (row.itemId === 'money' || row.itemId === 'saleMoney') totals[row.itemId] += value;
  }
  return {
    status,
    tracked: entries,
    treatedDelta: delta,
    recoveredAmount: recovered,
    startedAt: new Date(started).toISOString(),
    coffreMovements: totals,
  };
}
export type CoffreCheckView = Awaited<ReturnType<typeof coffreCheck>>;
