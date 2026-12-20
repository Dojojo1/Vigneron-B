/** Formats d'affichage du site actuel (static/app.js), identiques côté serveur et navigateur. */

const TIME_ZONE = 'Europe/Brussels';
export const MACHINE_DURATION_MS = 285 * 60_000;

const moneyFormatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('fr-BE', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});
const whenFormatter = new Intl.DateTimeFormat('fr-BE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: TIME_ZONE,
});

export const money = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? `${moneyFormatter.format(value)}\u00a0$`
    : 'Indisponible';

export const shortDate = (value: number) => dateFormatter.format(new Date(value));
export const when = (value: number | Date) => whenFormatter.format(new Date(value));

/** « 2026-12-14 » → « 14/12/2026 » */
export const frenchDay = (isoDay: string) => isoDay.split('-').reverse().join('/');

export function splitAmounts(amount: number) {
  return { company: (amount * 15) / 100, group: (amount * 80) / 100, loss: (amount * 5) / 100 };
}

export interface MachineLike {
  id: string;
  start: number;
  finishAt: number;
  recovered: boolean;
  lotLabel: string | null;
}

export const lotName = (machine: MachineLike) =>
  machine.lotLabel || `Lot du ${shortDate(machine.start)}`;
export const remaining = (machine: MachineLike, now: number) => Math.max(0, machine.finishAt - now);

export function countdown(machine: MachineLike, now: number) {
  if (machine.recovered) return 'Récupérée';
  const seconds = Math.ceil(remaining(machine, now) / 1000);
  if (!seconds) return '00:00:00';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

export function cyclePercent(machine: MachineLike, now: number) {
  return Math.min(
    100,
    Math.max(
      0,
      (1 - remaining(machine, now) / Math.max(1, machine.finishAt - machine.start)) * 100,
    ),
  );
}

/** Semaine ISO d'un instant à Bruxelles (pour le titre « En cours · s51 · 2026 »). */
export function brusselsWeek(now: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date(now))
      .map((part) => [part.type, part.value]),
  );
  const day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const year = day.getUTCFullYear();
  return { year, week: Math.ceil(((day.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7) };
}

/** Heure et minute de Bruxelles d'un instant (« 14:05 »). */
export function brusselsTime(instant: number) {
  return new Intl.DateTimeFormat('fr-BE', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIME_ZONE,
  }).format(new Date(instant));
}

/** Jour de Bruxelles « AAAA-MM-JJ ». */
export function brusselsIsoDay(instant: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date(instant));
}
