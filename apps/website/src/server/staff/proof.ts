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
 * Le montant se lit en fin de ligne. Le « $ » est parfois lu comme un 5 ou un S : « −50 800$ »
 * peut donner « 508005 ». On accepte les deux lectures.
 */
function amountFits(text: string, amount: number) {
  const digits = String(Math.abs(amount));
  const tail = /(\d[\d\s.,\u00a0\u202f]*)\D*$/.exec(text)?.[1]?.replace(/\D/g, '') ?? '';
  return tail === digits || tail === `${digits}5`;
}

/** Part des mots du libellé (3 lettres ou plus) qu'on retrouve sur la ligne lue. */
function labelScore(label: string, text: string) {
  const words = plain(label)
    .replace(/^\s*#\s*\d+/, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3);
  if (!words.length) return 1;
  const seen = plain(text);
  return words.filter((word) => seen.includes(word)).length / words.length;
}

/** Une ligne lue ressemble à une opération du relevé : elle commence par une date. */
export const isOperation = (line: CaptureLine) => captureDays(line.text).length > 0;

/** Titres des colonnes (« DATE  MOTIF  MONTANT ») d'une capture, s'ils sont dessus. */
export function headerOf(lines: readonly CaptureLine[], capture: number) {
  return (
    lines.find(
      (line) => line.capture === capture && /date/i.test(line.text) && /montant/i.test(line.text),
    ) ?? null
  );
}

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
