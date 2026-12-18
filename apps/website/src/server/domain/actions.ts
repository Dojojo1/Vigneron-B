import type { Prisma } from '@heritage/database';
import { type Transaction } from '@heritage/database';

import { refreshProgress, type ProgressChange } from './progress-store';
import { currentBatch, machineRow, saleNumber, saleRow, tombolaRow } from './records';
import { DomainError, MACHINE_DURATION_MS, parseAmount, RULES, SALE_ACTIVE_MS } from './rules';
import { employeeGameId, readSaleChoices, writeSaleChoices } from './settings';
import {
  brusselsDay,
  brusselsInstant,
  brusselsParts,
  isoWeek,
  mondayOf,
  parseFrenchDay,
  parseIsoDay,
} from './time';

/**
 * Opérations métier du site actuel (`backend/domain.py`, `mutate`), appliquées dans une transaction.
 * Le bot appelle les mêmes opérations par l'API : une seule version des règles.
 */

export const ACTIONS = {
  sales: [
    'add-sale',
    'sale-detail',
    'finish-sale',
    'sale-waiting',
    'sale-progress',
    'cancel-sale',
    'confirm-sales-reset',
    'add-choice',
    'remove-choice',
  ],
  machines: [
    'add-machine',
    'edit-machine-time',
    'recover',
    'unrecover',
    'cancel-machine',
    'mute-reminders',
    'reset-counter',
  ],
  tombola: [
    'raffle-record',
    'add-vehicle',
    'vehicle-buy',
    'vehicle-pay',
    'pay-all',
    'reset-payments',
    'delete-vehicle',
    'delete-tombola-week',
  ],
} as const;

export type DomainPage = keyof typeof ACTIONS;
export type DomainAction = (typeof ACTIONS)[DomainPage][number];

export function isDomainAction(page: string, action: string): page is DomainPage {
  return page in ACTIONS && (ACTIONS[page as DomainPage] as readonly string[]).includes(action);
}

export interface Actor {
  /** Identifiant Discord ou du code d'accès. */
  id: string;
  name: string;
}

export type Values = Record<string, unknown>;

export interface ActionOutcome {
  /** Faux : rien n'a changé (action déjà faite). */
  changed: boolean;
  /** Fiche concernée (numéro de dossier ou de lot, fiche de tombola…), `null` pour une semaine. */
  record: string | null;
  before: unknown;
  after: unknown;
  /** Dossiers dont l'avancement a changé. */
  progress?: ProgressChange[];
}

const EVENT_TITLES: Partial<Record<string, string>> = {
  'add-sale': 'Sale ajouté',
  'add-machine': 'Lot lancé · 5 machines',
  recover: 'Lot récupéré',
  'finish-sale': 'Restitution confirmée',
  'confirm-sales-reset': 'Semaine archivée',
  'add-choice': 'Liste des menus modifiée',
  'remove-choice': 'Liste des menus modifiée',
  'mute-reminders': 'Rappels des machines coupés',
  'reset-counter': 'Compteur de la semaine remis à zéro',
};

/** Début du compteur de la semaine des machines (« Reset compteur » du panneau Discord). */
export const MACHINE_COUNTER_KEY = 'machineCounterResetAt';

const text = (value: unknown) =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

function recordId(raw: string | null, label = 'Fiche introuvable.') {
  if (raw === null || !/^\d{1,9}$/.test(raw)) throw new DomainError(label, 404);
  return Number(raw);
}

function noTarget(id: string | null) {
  if (id !== null) throw new DomainError('Cette opération ne cible pas une fiche existante.');
}

function giverId(value: unknown) {
  const giver = text(value).trim();
  if (!/^[0-9]{1,20}$/.test(giver) || /^0+$/.test(giver)) {
    throw new DomainError('ID du donneur invalide.');
  }
  return giver;
}

/** Ajoute ou retire une personne (nom + numéro en jeu) ou un groupe des menus Sales. */
async function changeChoices(
  tx: Transaction,
  action: 'add-choice' | 'remove-choice',
  values: Values,
): Promise<ActionOutcome> {
  const before = await readSaleChoices(tx);
  const kind = text(values.kind);
  if (kind !== 'employee' && kind !== 'group') throw new DomainError('Choix invalide.');
  const name = text(values.name).trim();
  if (!name || name.length > (kind === 'employee' ? 70 : 100)) {
    throw new DomainError('Le nom est obligatoire.');
  }
  const after = { employees: [...before.employees], groups: [...before.groups] };
  if (action === 'remove-choice') {
    if (kind === 'employee') after.employees = after.employees.filter((e) => e.label !== name);
    else after.groups = after.groups.filter((group) => group !== name);
    if (
      after.employees.length === before.employees.length &&
      after.groups.length === before.groups.length
    ) {
      return { changed: false, record: null, before: null, after: null };
    }
  } else if (kind === 'employee') {
    const gameId = text(values.gameId).trim();
    if (!/^\d{1,20}$/.test(gameId)) {
      throw new DomainError('L’ID du joueur doit contenir uniquement des chiffres.');
    }
    const folded = name.toLocaleLowerCase('fr');
    const taken = before.employees.some(
      (employee) =>
        employee.gameId === gameId ||
        [employee.label, employee.label.replace(/ \S+$/, '')].some(
          (label) => label.toLocaleLowerCase('fr') === folded,
        ),
    );
    if (taken) throw new DomainError('Cette personne ou cet ID existe déjà.');
    if (before.employees.length >= 25) {
      throw new DomainError('Le menu Discord est limité à 25 personnes.');
    }
    after.employees.push({ label: `${name} ${gameId}`, gameId });
  } else {
    const folded = name.toLocaleLowerCase('fr');
    if (before.groups.some((group) => group.toLocaleLowerCase('fr') === folded)) {
      throw new DomainError('Ce groupe existe déjà.');
    }
    if (before.groups.length >= 25)
      throw new DomainError('Le menu Discord est limité à 25 groupes.');
    after.groups.push(name);
  }
  await writeSaleChoices(tx, after);
  return { changed: true, record: null, before, after };
}

async function applySale(
  tx: Transaction,
  action: DomainAction,
  id: string | null,
  values: Values,
  actor: Actor,
  now: Date,
): Promise<ActionOutcome> {
  if (action === 'confirm-sales-reset') {
    noTarget(id);
    // Le reset automatique du lundi archive la semaine qui vient de finir, sous son numéro.
    const automatic = values.automatic === true;
    const { year, week } = isoWeek(brusselsDay(automatic ? now.getTime() - 86_400_000 : now));
    const base = `${year}-s${String(week).padStart(2, '0')}`;
    const names = new Set(
      (await tx.salesArchive.findMany({ select: { name: true } })).map((a) => a.name),
    );
    let name = base;
    let sequence = 1;
    while (names.has(name)) name = `${base}-${++sequence}`;
    await tx.salesArchive.create({
      data: { name, year, week, sequence, closedAt: now, mode: automatic ? 'auto' : 'manual' },
    });
    const { count } = await tx.sale.updateMany({
      where: { archive: null },
      data: { archive: name },
    });
    return { changed: true, record: name, before: null, after: { archive: name, sales: count } };
  }
  if (action === 'add-choice' || action === 'remove-choice') {
    noTarget(id);
    return changeChoices(tx, action, values);
  }
  const choices = await readSaleChoices(tx);
  if (action === 'add-sale') {
    noTarget(id);
    const group = text(values.group);
    if (!choices.groups.includes(group)) throw new DomainError('Groupe inconnu.');
    // Depuis Discord, l'employé est choisi dans la liste ; sur le site, c'est le membre connecté.
    const chosen = text(values.employee);
    const chosenId = chosen ? employeeGameId(choices, chosen) : null;
    if (chosen && !chosenId)
      throw new DomainError('Cette personne a été supprimée. Rouvre le menu.');
    const last = await tx.sale.aggregate({ _max: { id: true } });
    const sale = await tx.sale.create({
      data: {
        id: Math.max(41, last._max.id ?? 0) + 1,
        group,
        giver: giverId(values.giver ?? chosenId),
        amount: BigInt(parseAmount(values.amount, { fallback: RULES.saleDefault })),
        receivedOn: parseFrenchDay(values.receivedDate, { now: now.getTime() }),
        employee: chosen || actor.name,
        employeeId: actor.id,
        createdAt: now,
        status: 'active',
        manualStatus: 'waiting',
      },
    });
    return { changed: true, record: saleNumber(sale.id), before: null, after: saleRow(sale) };
  }

  const sale = await tx.sale.findUnique({ where: { id: recordId(id) } });
  if (!sale) throw new DomainError('Fiche introuvable.', 404);
  if (sale.status === 'cancelled' || now.getTime() - sale.createdAt.getTime() >= SALE_ACTIVE_MS) {
    throw new DomainError('Cette fiche est annulée ou expirée.', 409);
  }
  let data: Prisma.SaleUpdateInput;
  switch (action) {
    case 'sale-detail': {
      const group = text(values.group);
      if (!choices.groups.includes(group) && group !== sale.group) {
        throw new DomainError('Groupe inconnu.');
      }
      const employee = text(values.employee).trim();
      if (employee && employee !== sale.employee && !employeeGameId(choices, employee)) {
        throw new DomainError('Cette personne a été supprimée. Rouvre le menu.');
      }
      data = {
        ...(employee ? { employee } : {}),
        group,
        giver: giverId(values.giver ?? sale.giver),
        amount: BigInt(parseAmount(values.amount)),
        receivedOn: parseFrenchDay(values.receivedDate, { required: true, now: now.getTime() }),
      };
      break;
    }
    case 'finish-sale': {
      const receiver = text(values.receiver);
      const receiverId = employeeGameId(choices, receiver);
      if (!receiverId) throw new DomainError('Cette personne a été supprimée. Rouvre le menu.');
      if (sale.status === 'finished') {
        throw new DomainError(
          'Ce sale a déjà été clôturé. Rouvre la fiche pour vérifier son état.',
          409,
        );
      }
      data = {
        receiver,
        receiverId,
        returnedOn: parseFrenchDay(values.returnedDate, { now: now.getTime() }),
        status: 'finished',
      };
      break;
    }
    case 'cancel-sale':
      data = { status: 'cancelled' };
      break;
    case 'sale-waiting':
    case 'sale-progress':
      data = {
        status: 'active',
        manualStatus: action === 'sale-progress' ? 'progress' : 'waiting',
      };
      break;
    default:
      throw new DomainError('Action interdite pour cet espace.', 403);
  }
  const updated = await tx.sale.update({ where: { id: sale.id }, data });
  return {
    changed: true,
    record: saleNumber(sale.id),
    before: saleRow(sale),
    after: saleRow(updated),
  };
}

async function applyMachine(
  tx: Transaction,
  action: DomainAction,
  id: string | null,
  values: Values,
  actor: Actor,
  now: Date,
): Promise<ActionOutcome> {
  if (action === 'add-machine') {
    noTarget(id);
    const amount = parseAmount(values.amount, {
      fallback: RULES.machineDefault,
      maximum: RULES.machineMaximum,
    });
    const machines = await tx.machine.findMany({
      select: { startedAt: true, historical: true, recovered: true, cancelled: true },
    });
    if (currentBatch(machines)) {
      throw new DomainError(
        'Le lot précédent n’a pas été récupéré. Récupère-le avant de lancer un nouveau lot.',
        409,
      );
    }
    const last = await tx.machine.aggregate({ _max: { id: true } });
    // Nom du lot comme le bot actuel : « lot-s51-3 » = 3e lot de la semaine ISO 51.
    const { year, week } = isoWeek(brusselsDay(now));
    const prefix = `lot-s${String(week).padStart(2, '0')}-`;
    const sameWeek = await tx.machine.findMany({
      where: { lotYear: String(year), lotLabel: { startsWith: prefix } },
      select: { lotLabel: true },
    });
    const sequence =
      Math.max(0, ...sameWeek.map(({ lotLabel }) => Number(lotLabel?.slice(prefix.length)) || 0)) +
      1;
    const machine = await tx.machine.create({
      data: {
        id: Math.max(23, last._max.id ?? 0) + 1,
        amount: BigInt(amount),
        launchedBy: actor.name,
        actorId: actor.id,
        startedAt: now,
        machineCount: RULES.machineCount,
        unitAmount: BigInt(RULES.machineUnitAmount),
        lotLabel: `${prefix}${sequence}`,
        lotYear: String(year),
      },
    });
    return {
      changed: true,
      record: saleNumber(machine.id),
      before: null,
      after: machineRow(machine),
    };
  }

  if (action === 'mute-reminders') {
    noTarget(id);
    const { count } = await tx.machine.updateMany({
      where: { remindersMuted: false, recovered: false, cancelled: false, historical: false },
      data: { remindersMuted: true },
    });
    return { changed: true, record: null, before: null, after: { muted: count } };
  }
  if (action === 'reset-counter') {
    noTarget(id);
    await tx.setting.upsert({
      where: { key: MACHINE_COUNTER_KEY },
      create: { key: MACHINE_COUNTER_KEY, value: now.getTime() },
      update: { value: now.getTime() },
    });
    return { changed: true, record: null, before: null, after: { since: now.toISOString() } };
  }

  const machine = await tx.machine.findUnique({ where: { id: recordId(id) } });
  if (!machine) throw new DomainError('Fiche introuvable.', 404);
  if (machine.cancelled) throw new DomainError('Lot annulé.', 409);
  if (machine.historical) throw new DomainError('Ce lot ancien n’est pas suivi.', 409);
  let data: Prisma.MachineUpdateInput;
  switch (action) {
    case 'recover':
      if (machine.recovered)
        return { changed: false, record: saleNumber(machine.id), before: null, after: null };
      if (now.getTime() < machine.startedAt.getTime() + MACHINE_DURATION_MS) {
        throw new DomainError(
          'Ce lot est encore en cours. Attends la fin du compteur de 4 h 45 avant de le récupérer.',
          409,
        );
      }
      data = { recovered: true, recoveredBy: actor.name, recoveredAt: now };
      break;
    case 'unrecover': {
      const machines = await tx.machine.findMany({
        select: { id: true, startedAt: true, historical: true, recovered: true, cancelled: true },
      });
      const other = currentBatch(machines);
      if (other && other.id !== machine.id)
        throw new DomainError('Un autre lot est déjà actif.', 409);
      data = { recovered: false, recoveredBy: null, recoveredAt: null };
      break;
    }
    case 'cancel-machine':
      data = { cancelled: true };
      break;
    case 'edit-machine-time': {
      const match = /^(\d{1,2}):(\d{2})$/.exec(text(values.launchTime).trim());
      if (!match) throw new DomainError('Utilise HH:MM.');
      const [hour, minute] = [Number(match[1]), Number(match[2])];
      if (hour > 23 || minute > 59) throw new DomainError('Utilise HH:MM.');
      const started = brusselsInstant(brusselsDay(machine.startedAt), hour, minute);
      if (!started) throw new DomainError('Heure inexistante à Bruxelles.');
      data = { startedAt: started, remindersSent: 0, lastReminderAt: null };
      break;
    }
    default:
      throw new DomainError('Action interdite pour cet espace.', 403);
  }
  const updated = await tx.machine.update({ where: { id: machine.id }, data });
  return {
    changed: true,
    record: saleNumber(machine.id),
    before: machineRow(machine),
    after: machineRow(updated),
  };
}

const VEHICLE_KINDS = ['voiture', 'moto'] as const;

function vehicleName(value: unknown) {
  if (typeof value !== 'string') throw new DomainError('Véhicule invalide.');
  const name = value.trim();
  if (!name || name.length > 100) throw new DomainError('Véhicule invalide.');
  return name;
}

function vehicleKind(value: unknown) {
  const kind = value === undefined ? 'voiture' : value;
  if (!VEHICLE_KINDS.includes(kind as 'voiture')) throw new DomainError('Véhicule invalide.');
  return kind as (typeof VEHICLE_KINDS)[number];
}

function vehiclePrice(value: unknown) {
  return text(value).trim() ? BigInt(parseAmount(value, { allowZero: true })) : null;
}

async function remember(tx: Transaction, vehicles: { name: string; type: string }[]) {
  if (!vehicles.length) return;
  await tx.catalogVehicle.createMany({
    data: vehicles.map((vehicle) => ({
      kind: vehicle.type === 'moto' ? 'motos' : 'voitures',
      name: vehicle.name,
    })),
    skipDuplicates: true,
  });
}

const loadRecord = (tx: Transaction, id: string) =>
  tx.tombolaRecord.findUnique({ where: { id }, include: { vehicles: true } });

async function applyTombola(
  tx: Transaction,
  action: DomainAction,
  id: string | null,
  values: Values,
  now: Date,
): Promise<ActionOutcome> {
  if (action === 'delete-tombola-week') {
    const week = parseIsoDay(id);
    if (!week || week.getUTCDay() !== 1) throw new DomainError('Semaine invalide.');
    const records = await tx.tombolaRecord.findMany({
      where: { week },
      include: { vehicles: true },
    });
    await tx.tombolaRecord.deleteMany({ where: { week } });
    return { changed: true, record: id, before: records.map(tombolaRow), after: null };
  }
  if (action === 'raffle-record') {
    const week = mondayOf(parseFrenchDay(values.weekDate, { now: now.getTime() }));
    const existing = id === null ? null : await loadRecord(tx, id);
    if (id !== null && !existing) throw new DomainError('Fiche introuvable.', 404);
    const previous = existing ? tombolaRow(existing).vehicles : [];
    const vehicles: {
      name: string;
      type: string;
      price: bigint | null;
      bought: boolean;
      paid: boolean;
    }[] = [];
    for (let index = 0; index < 50 && `vehicle${index}` in values; index++) {
      vehicles.push({
        name: vehicleName(values[`vehicle${index}`]),
        type: vehicleKind(values[`type${index}`]),
        price: vehiclePrice(values[`price${index}`]),
        bought: previous[index]?.bought ?? false,
        paid: previous[index]?.paid ?? false,
      });
    }
    if (!vehicles.length || (!existing && vehicles.length < 2)) {
      throw new DomainError('Configure au moins deux véhicules pour une nouvelle fiche.');
    }
    const clash = await tx.tombolaRecord.findFirst({
      where: { week, ...(existing ? { id: { not: existing.id } } : {}) },
    });
    if (clash) {
      throw new DomainError(
        existing
          ? 'Cette semaine possède déjà une fiche.'
          : 'Cette semaine possède déjà une fiche. Ajoute un véhicule à la fiche existante.',
        409,
      );
    }
    const record = existing
      ? await tx.tombolaRecord.update({ where: { id: existing.id }, data: { week } })
      : await tx.tombolaRecord.create({ data: { week } });
    await tx.tombolaVehicle.deleteMany({ where: { recordId: record.id } });
    await tx.tombolaVehicle.createMany({
      data: vehicles.map((vehicle, position) => ({ recordId: record.id, position, ...vehicle })),
    });
    await remember(tx, vehicles);
    const after = await loadRecord(tx, record.id);
    return {
      changed: true,
      record: record.id,
      before: existing ? tombolaRow(existing) : null,
      after: after && tombolaRow(after),
    };
  }

  const [recordKey, , indexText] = (id ?? '').split(/(\|)/);
  const record = recordKey ? await loadRecord(tx, recordKey) : null;
  if (!record) throw new DomainError('Fiche introuvable.', 404);
  const before = tombolaRow(record);
  const position =
    indexText === undefined ? null : /^\d{1,2}$/.test(indexText) ? Number(indexText) : -1;
  const vehicle = position === null ? null : before.vehicles[position];
  switch (action) {
    case 'add-vehicle': {
      if (before.vehicles.length >= 50) {
        throw new DomainError('Cette fiche ne peut plus recevoir de véhicule.', 409);
      }
      const added = {
        name: vehicleName(values.vehicleName),
        type: vehicleKind(values.vehicleType),
        price: vehiclePrice(values.vehiclePrice),
      };
      await tx.tombolaVehicle.create({
        data: { recordId: record.id, position: before.vehicles.length, ...added },
      });
      await remember(tx, [added]);
      break;
    }
    case 'vehicle-buy':
    case 'vehicle-pay': {
      if (!vehicle) throw new DomainError('Véhicule introuvable.', 404);
      const key = action === 'vehicle-buy' ? 'bought' : 'paid';
      await tx.tombolaVehicle.update({
        where: { recordId_position: { recordId: record.id, position: vehicle.position } },
        data: { [key]: !vehicle[key] },
      });
      break;
    }
    case 'pay-all':
    case 'reset-payments':
      await tx.tombolaVehicle.updateMany({
        where: { recordId: record.id },
        data: action === 'pay-all' ? { paid: true } : { paid: false, bought: false },
      });
      break;
    case 'delete-vehicle': {
      if (!vehicle) throw new DomainError('Véhicule introuvable.', 404);
      const rest = before.vehicles.filter((item) => item.position !== vehicle.position);
      if (!rest.length) {
        await tx.tombolaRecord.delete({ where: { id: record.id } });
        return { changed: true, record: id, before, after: null };
      }
      await tx.tombolaVehicle.deleteMany({ where: { recordId: record.id } });
      await tx.tombolaVehicle.createMany({
        data: rest.map((item, index) => ({
          recordId: record.id,
          position: index,
          name: item.name,
          type: item.type,
          bought: item.bought,
          paid: item.paid,
          price: item.price === null ? null : BigInt(item.price),
        })),
      });
      break;
    }
    default:
      throw new DomainError('Action interdite pour cet espace.', 403);
  }
  const after = await loadRecord(tx, record.id);
  return { changed: true, record: id, before, after: after && tombolaRow(after) };
}

/**
 * Applique une opération et écrit son mouvement (page Historique). L'avancement des dossiers est
 * recalculé après une opération sur les dossiers ou les machines.
 */
export async function applyDomainAction(
  tx: Transaction,
  page: DomainPage,
  action: DomainAction,
  id: string | null,
  values: Values,
  actor: Actor,
  now: Date,
): Promise<ActionOutcome> {
  const outcome =
    page === 'sales'
      ? await applySale(tx, action, id, values, actor, now)
      : page === 'machines'
        ? await applyMachine(tx, action, id, values, actor, now)
        : await applyTombola(tx, action, id, values, now);
  if (!outcome.changed) return outcome;
  await tx.domainEvent.create({
    data: {
      createdAt: now,
      page,
      action,
      target: id ?? null,
      title: EVENT_TITLES[action] ?? 'Opération enregistrée',
      detail: `${action} · ${id ?? 'nouvelle fiche'}`,
      author: actor.name,
    },
  });
  if (page !== 'tombola') outcome.progress = await refreshProgress(tx, now);
  return outcome;
}

/** Semaine du lundi (« 2026-12-14 ») d'un instant, à Bruxelles. */
export function weekKey(now = Date.now()) {
  const p = brusselsParts(now);
  return mondayOf(new Date(Date.UTC(p.year, p.month - 1, p.day)))
    .toISOString()
    .slice(0, 10);
}
