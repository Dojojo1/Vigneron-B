import type { Machine, Sale, TombolaRecord, TombolaVehicle } from '@heritage/database';

import { MACHINE_DURATION_MS } from './rules';

/** Lignes de la base converties en valeurs simples (montants en `number`, dates en ms). */

export type SaleRow = ReturnType<typeof saleRow>;
export type MachineRow = ReturnType<typeof machineRow>;
export type TombolaRow = ReturnType<typeof tombolaRow>;

export const saleNumber = (id: number) => String(id).padStart(3, '0');

export function saleRow(sale: Sale) {
  return {
    id: sale.id,
    group: sale.group,
    giver: sale.giver,
    amount: Number(sale.amount),
    receivedOn: sale.receivedOn,
    employee: sale.employee,
    employeeId: sale.employeeId,
    createdAt: sale.createdAt,
    status: sale.status,
    manualStatus: sale.manualStatus,
    treated: Number(sale.treated),
    progressDeduction: Number(sale.progressDeduction),
    receiver: sale.receiver,
    returnedOn: sale.returnedOn,
    archive: sale.archive,
  };
}

export function machineRow(machine: Machine) {
  return {
    id: machine.id,
    amount: Number(machine.amount),
    launchedBy: machine.launchedBy,
    actorId: machine.actorId,
    startedAt: machine.startedAt,
    recovered: machine.recovered,
    recoveredBy: machine.recoveredBy,
    recoveredAt: machine.recoveredAt,
    cancelled: machine.cancelled,
    machineCount: machine.machineCount,
    unitAmount: Number(machine.unitAmount),
    lotLabel: machine.lotLabel,
    lotYear: machine.lotYear,
    historical: machine.historical,
  };
}

export function tombolaRow(record: TombolaRecord & { vehicles: TombolaVehicle[] }) {
  return {
    id: record.id,
    week: record.week,
    vehicles: [...record.vehicles]
      .sort((a, b) => a.position - b.position)
      .map((vehicle) => ({
        position: vehicle.position,
        name: vehicle.name,
        type: vehicle.type === 'moto' ? ('moto' as const) : ('voiture' as const),
        price: vehicle.price === null ? null : Number(vehicle.price),
        bought: vehicle.bought,
        paid: vehicle.paid,
      })),
  };
}

export const machineFinish = (machine: { startedAt: Date }) =>
  machine.startedAt.getTime() + MACHINE_DURATION_MS;

/**
 * Lot en cours : le plus récent des lots suivis, s'il n'est ni récupéré ni annulé. Un ancien lot
 * non récupéré ne redevient pas le lot en cours après un lot plus récent (comme le bot).
 */
export function currentBatch<
  T extends { startedAt: Date; historical: boolean; recovered: boolean; cancelled: boolean },
>(machines: readonly T[]): T | null {
  const latest = machines
    .filter((machine) => !machine.historical)
    .reduce<T | null>(
      (best, machine) => (!best || machine.startedAt > best.startedAt ? machine : best),
      null,
    );
  return latest && !latest.cancelled && !latest.recovered ? latest : null;
}
