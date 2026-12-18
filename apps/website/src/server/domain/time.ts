import { DomainError, RULES } from './rules';

/** Dates du domaine, toujours à l'heure de Bruxelles comme le site et le bot actuels. */

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: RULES.timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface BrusselsParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = lundi … 6 = dimanche. */
  weekday: number;
}

export function brusselsParts(instant: Date | number = Date.now()): BrusselsParts {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS.indexOf(parts.weekday ?? ''),
  };
}

/** Jour civil (sans heure) en UTC minuit : c'est ainsi que la base range les colonnes `@db.Date`. */
export function civilDay(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

/** Jour à Bruxelles d'un instant. */
export function brusselsDay(instant: Date | number = Date.now()): Date {
  const p = brusselsParts(instant);
  return civilDay(p.year, p.month, p.day);
}

/** Lundi de la semaine d'un jour civil. */
export function mondayOf(day: Date): Date {
  const result = new Date(day);
  result.setUTCDate(result.getUTCDate() - ((result.getUTCDay() + 6) % 7));
  return result;
}

export function addDays(day: Date, days: number): Date {
  const result = new Date(day);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/** Semaine ISO (année, numéro) d'un jour civil. */
export function isoWeek(day: Date): { year: number; week: number } {
  const thursday = new Date(day);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 / 7) + 1;
  return { year, week };
}

/** « 2026-12-14 » */
export function isoDay(day: Date): string {
  return day.toISOString().slice(0, 10);
}

/** « 14/12/2026 » */
export function frenchDay(day: Date): string {
  return isoDay(day).split('-').reverse().join('/');
}

/** Lit « 2026-12-14 » (jour civil valide), sinon `null`. */
export function parseIsoDay(text: unknown): Date | null {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number) as [number, number, number];
  const result = civilDay(year, month, day);
  return isoDay(result) === text ? result : null;
}

/**
 * Date saisie « JJ/MM » ou « JJ/MM/AAAA » (l'année en cours par défaut). Vide : aujourd'hui, sauf
 * si la date est obligatoire.
 */
export function parseFrenchDay(raw: unknown, { required = false, now = Date.now() } = {}): Date {
  const text = String(raw ?? '').trim();
  const today = brusselsParts(now);
  if (!text && !required) return civilDay(today.year, today.month, today.day);
  const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(text);
  if (!match) throw new DomainError('Utilise JJ/MM ou JJ/MM/AAAA.');
  const [day, month] = [Number(match[1]), Number(match[2])];
  const year = match[3] ? Number(match[3]) : today.year;
  const result = civilDay(year, month, day);
  if (result.getUTCDate() !== day || result.getUTCMonth() + 1 !== month) {
    throw new DomainError('Utilise JJ/MM ou JJ/MM/AAAA.');
  }
  return result;
}

/** Instant correspondant à une heure de Bruxelles un jour donné, ou `null` si elle n'existe pas. */
export function brusselsInstant(day: Date, hour: number, minute: number): Date | null {
  const target = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute);
  // L'écart avec l'UTC vaut 1 ou 2 h : on essaie les deux et on garde celui qui tombe juste.
  for (const offset of [1, 2]) {
    const candidate = new Date(target - offset * 3_600_000);
    const p = brusselsParts(candidate);
    if (
      p.hour === hour &&
      p.minute === minute &&
      civilDay(p.year, p.month, p.day).getTime() === day.getTime()
    ) {
      return candidate;
    }
  }
  return null;
}
