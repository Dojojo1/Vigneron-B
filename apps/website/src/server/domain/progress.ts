import { brusselsInstant } from './time';

/**
 * Avancement des dossiers, repris du bot actuel (`sale_progress_*`, V17.7) : les lots de machines
 * récupérés forment une réserve, attribuée aux dossiers dans l'ordre d'arrivée (FIFO), sans jamais
 * compter deux fois le même dollar.
 *
 * - Seuls les lots récupérés à partir du début du plus ancien dossier encore ouvert comptent : une
 *   ancienne récupération ne glisse pas vers un nouveau dossier.
 * - Les dossiers clôturés (« Terminer ») gardent leur place dans la file s'ils sont arrivés après ce
 *   début, sinon leurs machines passeraient au dossier suivant.
 * - Le groupe de dossiers suivis (« cohorte ») reste le même tant qu'un de ses dossiers est ouvert ;
 *   quand tous sont clôturés, un surplus non attribué est reporté sur le dossier suivant.
 * - Un dossier hors de la cohorte garde l'avancement enregistré.
 */

export interface ProgressSale {
  id: number;
  amount: number;
  createdAt: Date;
  receivedOn: Date | null;
  status: 'active' | 'finished' | 'cancelled';
  /** Correction manuelle : crédit retiré une seule fois de la réserve. */
  progressDeduction: number;
}

export interface ProgressMachine {
  id: number;
  amount: number;
  recovered: boolean;
  cancelled: boolean;
  historical: boolean;
  startedAt: Date;
  recoveredAt: Date | null;
}

export interface Cohort {
  /** Début des récupérations comptées (ISO). */
  start: string;
  /** Création du plus ancien dossier ouvert (ISO). */
  createdFrom: string;
  memberIds: number[];
}

export interface ProgressResult {
  /** Montant blanchi de chaque dossier de la cohorte (au plus son montant). */
  treated: Map<number, number>;
  /** Réserve récupérée sans dossier à qui l'attribuer (affichée sur le dernier dossier). */
  surplus: number;
  /** Dernier dossier de la file. */
  lastId: number | null;
  cohort: Cohort;
}

const SIXTY_DAYS = 60 * 86_400_000;
const CLOCK_SKEW = 2 * 60_000;

/** Début d'un dossier : le jour déclaré (minuit à Bruxelles) s'il précède la fiche de moins de 60 j. */
export function saleStart(sale: Pick<ProgressSale, 'createdAt' | 'receivedOn'>): Date {
  if (sale.receivedOn) {
    const received = brusselsInstant(sale.receivedOn, 0, 0);
    if (
      received &&
      received <= sale.createdAt &&
      sale.createdAt.getTime() - received.getTime() <= SIXTY_DAYS
    ) {
      return received;
    }
  }
  return sale.createdAt;
}

function recoveredPool(machines: readonly ProgressMachine[], from: Date, now: Date) {
  const limit = now.getTime() + CLOCK_SKEW;
  let pool = 0;
  for (const machine of machines) {
    if (!machine.recovered || machine.cancelled || machine.historical || machine.amount <= 0)
      continue;
    if (machine.recoveredAt) {
      if (machine.recoveredAt < from || machine.recoveredAt.getTime() > limit) continue;
      if (machine.startedAt > machine.recoveredAt) continue;
    } else if (machine.startedAt < from || machine.startedAt.getTime() > limit) {
      // Ancienne récupération sans date : retenue seulement si le lot a été lancé après le début.
      continue;
    }
    pool += machine.amount;
  }
  return pool;
}

function order(a: ProgressSale, b: ProgressSale) {
  return (
    saleStart(a).getTime() - saleStart(b).getTime() ||
    a.createdAt.getTime() - b.createdAt.getTime() ||
    a.id - b.id
  );
}

function allocate(sales: readonly ProgressSale[], pool: number) {
  const treated = new Map<number, number>();
  let remaining = pool;
  for (const sale of [...sales].sort(order)) {
    remaining -= Math.min(Math.max(0, sale.progressDeduction), remaining);
    const value = Math.min(Math.max(0, sale.amount), remaining);
    remaining -= value;
    treated.set(sale.id, value);
  }
  return { treated, surplus: remaining };
}

/** La cohorte précédente, entièrement clôturée, a laissé un surplus à reporter. */
function carriesSurplus(
  stored: Cohort,
  eligible: readonly ProgressSale[],
  machines: readonly ProgressMachine[],
  now: Date,
) {
  if (!stored.memberIds.length) return false;
  const byId = new Map(eligible.map((sale) => [sale.id, sale]));
  const members = stored.memberIds.map((id) => byId.get(id));
  if (members.some((sale) => !sale || sale.status !== 'finished')) return false;
  return (
    allocate(members as ProgressSale[], recoveredPool(machines, new Date(stored.start), now))
      .surplus > 0
  );
}

export function computeProgress(
  sales: readonly ProgressSale[],
  machines: readonly ProgressMachine[],
  stored: Cohort | null,
  now: Date,
): ProgressResult | null {
  const eligible = sales.filter((sale) => sale.status !== 'cancelled' && sale.amount > 0);
  const open = eligible.filter((sale) => sale.status === 'active');
  let start: Date;
  let createdFrom: Date;
  let onlyMembers: Set<number> | null = null;
  if (open.length) {
    start = new Date(Math.min(...open.map((sale) => saleStart(sale).getTime())));
    createdFrom = new Date(Math.min(...open.map((sale) => sale.createdAt.getTime())));
    if (
      stored &&
      (open.some((sale) => stored.memberIds.includes(sale.id)) ||
        carriesSurplus(stored, eligible, machines, now))
    ) {
      start = new Date(Math.min(start.getTime(), Date.parse(stored.start)));
      createdFrom = new Date(Math.min(createdFrom.getTime(), Date.parse(stored.createdFrom)));
    }
  } else {
    if (!stored) return null;
    start = new Date(stored.start);
    createdFrom = new Date(stored.createdFrom);
    onlyMembers = new Set(stored.memberIds);
  }
  const members = eligible.filter(
    (sale) =>
      (!onlyMembers || onlyMembers.has(sale.id)) &&
      !(sale.createdAt < createdFrom && sale.status === 'finished'),
  );
  const { treated, surplus } = allocate(members, recoveredPool(machines, start, now));
  const sorted = [...members].sort(order);
  return {
    treated,
    surplus,
    lastId: sorted.at(-1)?.id ?? null,
    cohort: {
      start: start.toISOString(),
      createdFrom: createdFrom.toISOString(),
      memberIds: sorted.map((sale) => sale.id),
    },
  };
}
