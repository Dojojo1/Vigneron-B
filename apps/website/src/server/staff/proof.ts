/**
 * Preuves de la déclaration : les captures du relevé du jeu, lues dans le navigateur, sont
 * rapprochées des lignes du relevé collé. Fonctions pures, sans image : la lecture et le découpage
 * se font côté navigateur (components/domain/statement-captures.ts).
 */

/** Ligne lue sur une capture, avec sa place dans l'image. */
export interface CaptureLine {
  capture: number;
  text: string;
  top: number;
  bottom: number;
}

/** Ligne du relevé à retrouver. */
export interface ProofTarget {
  id: string;
  day: string;
  label: string;
  amount: number;
}

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr');

/**
 * Dates possibles en début de ligne (« 19/12/2026 »), au format « 2026-12-19 ». La lecture perd ou
 * change parfois les barres (« 1711212026 », « 171212026 ») : on garde chaque découpage plausible,
 * le rapprochement choisit celui du relevé.
 */
export function captureDays(text: string): string[] {
  const token = /^\W*([\d/|lI.-]{8,12})/.exec(text)?.[1];
  if (!token) return [];
  const parts = token.split(/[^\d]+/).filter(Boolean);
  const cuts: [string, string, string][] = [];
  if (parts.length === 3) cuts.push(parts as [string, string, string]);
  const digits = parts.join('');
  if (parts.length < 3) {
    // [jour, mois, année] selon la place des barres perdues ou lues comme un chiffre.
    for (const [d, m, y] of [
      [0, 2, 4],
      [0, 3, 6],
      [0, 3, 5],
      [0, 2, 5],
    ] as const) {
      if (digits.length - y === 4) {
        cuts.push([digits.slice(d, d + 2), digits.slice(m, m + 2), digits.slice(y)]);
      }
    }
  }
  const days = cuts
    .filter(
      ([day, month, year]) =>
        day.length === 2 &&
        month.length === 2 &&
        /^20\d\d$/.test(year) &&
        Number(day) >= 1 &&
        Number(day) <= 31 &&
        Number(month) >= 1 &&
        Number(month) <= 12,
    )
    .map(([day, month, year]) => `${year}-${month}-${day}`);
  return [...new Set(days)];
}

/** Date lue sans ambiguïté, sinon null. */
export function captureDay(text: string) {
  const days = captureDays(text);
  return days.length === 1 ? days[0]! : null;
}

/**
 * Le montant est la dernière colonne. Les colonnes du jeu sont très espacées : la lecture les
 * sépare par au moins trois espaces. Le « $ » est souvent lu comme un chiffre (« −5 5008 » pour
 * « −5 500$ ») : un caractère de trop en fin de montant est accepté.
 */
function amountFits(text: string, amount: number) {
  const digits = String(Math.abs(amount));
  const columns = text.split(/\s{3,}/).filter((column) => /\d/.test(column));
  const last =
    columns.length > 1 ? columns.at(-1)! : (/(\d[\d\s.,\u00a0\u202f]*)\D*$/.exec(text)?.[1] ?? '');
  const read = last.replace(/\D/g, '');
  if (read === digits) return true;
  // Le « $ » collé au dernier groupe : ce groupe a alors au moins 4 chiffres (« 5008 »), jamais
  // 3 (« 100 000 » n'est pas « 10 000 » suivi d'un $).
  const group =
    last
      .split(/\s+/)
      .filter((token) => /\d/.test(token))
      .at(-1)
      ?.replace(/\D/g, '') ?? '';
  return group.length >= 4 && read.length === digits.length + 1 && read.startsWith(digits);
}

/** Distance d'édition : lettres à changer, ajouter ou retirer pour passer d'un mot à l'autre. */
function distance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

/**
 * Part des mots du libellé (3 lettres ou plus) qu'on retrouve sur la ligne lue, à une lettre près
 * (deux pour les mots longs) : « Conftrats » compte pour « Contrats ».
 */
function labelScore(label: string, text: string) {
  const words = plain(label)
    .replace(/^\s*#\s*\d+/, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3);
  if (!words.length) return 1;
  const seen = plain(text);
  const tokens = seen.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const found = (word: string) =>
    seen.includes(word) ||
    tokens.some((token) => distance(word, token) <= (word.length >= 6 ? 2 : 1));
  return words.filter(found).length / words.length;
}

/** Une ligne lue ressemble à une opération du relevé : elle commence par une date. */
export const isOperation = (line: CaptureLine) => captureDays(line.text).length > 0;

/**
 * Rapproche chaque ligne du relevé d'une ligne lue : même jour, même montant, et le libellé qui
 * ressemble le plus (plusieurs salaires peuvent avoir le même montant le même jour). Une ligne lue
 * ne sert qu'une fois. Renvoie aussi les opérations lues qu'aucune ligne du relevé n'a prises.
 */
export function matchCaptures(targets: readonly ProofTarget[], lines: readonly CaptureLine[]) {
  const operations = lines.filter(isOperation);
  const pairs: { target: ProofTarget; line: CaptureLine; score: number }[] = [];
  for (const target of targets) {
    for (const line of operations) {
      if (!captureDays(line.text).includes(target.day)) continue;
      if (!amountFits(line.text, target.amount)) continue;
      pairs.push({ target, line, score: labelScore(target.label, line.text) });
    }
  }
  // Les rapprochements les plus sûrs d'abord.
  pairs.sort((a, b) => b.score - a.score);
  const found = new Map<string, CaptureLine>();
  const used = new Set<CaptureLine>();
  for (const { target, line, score } of pairs) {
    if (score < 0.5 || found.has(target.id) || used.has(line)) continue;
    found.set(target.id, line);
    used.add(line);
  }
  return { found, extra: operations.filter((line) => !used.has(line)) };
}
