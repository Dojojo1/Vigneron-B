/** Affichages repris du bot actuel : mêmes montants, mêmes heures, mêmes dates. */

/** « 5 000 000 $ » */
export function money(amount: number) {
  return `${Math.trunc(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} $`;
}

function inZone(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} à ${get('hour')}:${get('minute')}`;
}

/** Le même instant en France et au Québec. */
export function machineTime(instant: Date | string) {
  const value = new Date(instant);
  return (
    `🇫🇷 France : ${inZone(value, 'Europe/Paris')}\n` +
    `🇨🇦 Québec : ${inZone(value, 'America/Toronto')}`
  );
}

/** Heure de Bruxelles « 21:35 ». */
export function brusselsClock(instant: Date | string) {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Brussels',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(instant));
}

/** « 14/12 » ou « 14/12/2026 » à partir d'un jour AAAA-MM-JJ. */
export function shortDay(iso: string, withYear = false) {
  const [year, month, day] = iso.split('-');
  return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

/** Jour AAAA-MM-JJ plus `days` jours. */
export function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Numéro de semaine ISO d'un jour AAAA-MM-JJ. */
export function isoWeekNumber(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  // Le jeudi de la même semaine décide de l'année et du numéro.
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** Lundi (AAAA-MM-JJ) de la semaine d'aujourd'hui à Bruxelles. */
export function currentMonday(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(now);
  const date = new Date(`${today}T00:00:00Z`);
  return addDays(today, -((date.getUTCDay() + 6) % 7));
}

/**
 * Montant saisi : vide → `fallback`, sinon entier positif (« 5 000 000 », « 5.000.000 ») ;
 * autre chose : erreur `invalid`.
 */
export function parseMoney(
  raw: string,
  fallback: number | null = null,
  invalid = 'La somme doit être un nombre supérieur à 0.',
): number | null {
  const value = raw.replace(/[\s.,]/g, '');
  if (!value) return fallback;
  if (!/^\d{1,15}$/.test(value)) throw new Error(invalid);
  return Number(value);
}
