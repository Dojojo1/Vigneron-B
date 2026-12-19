import { z } from 'zod';

import { findCompany } from './companies';
import { nameKey } from './parse';

/**
 * Déclaration de la semaine (ADR 0009). Le propriétaire colle le relevé du compte entreprise tel que
 * le jeu le copie (« 14/12/2026 <tab> #1 Menu Umami <tab> −6 240$ ») ; le site range chaque ligne
 * dans les onglets de son tableau de déclaration, la vérifie avec les logs du bot et rend chaque
 * onglet prêt à coller. Fonctions pures : la page et les tests leur donnent les mêmes entrées.
 */

/** Onglets du tableau de déclaration ; « salary » : salaires et primes, déjà dans la fiche de compta. */
export const STATEMENT_TABS = ['income', 'deductible', 'withdrawal', 'grant', 'salary'] as const;
export type StatementTab = (typeof STATEMENT_TABS)[number];

/** Catégories déductibles, écrites exactement comme dans la liste du tableau de déclaration. */
export const DEDUCTIBLE_CATEGORIES = [
  'Essence',
  'Achats produits Farm (dont frais de livraison)',
  'Achats produits Fast-Food (dont frais de livraison)',
  'Achat de containers WWI',
  'Événements publics',
  'Formation Gruppe 6',
  "Police d'assurance",
  'Contrats Garage',
  'Dons aux associations (30 %)',
  'Paniers repas / menus employés (50 %)',
  'Programme de réinsertion pénitentiaire (75 %)',
  'Matière première spécifique validée (ex. fleurs WWI Bella Flora)',
] as const;
export type DeductibleCategory = (typeof DEDUCTIBLE_CATEGORIES)[number];

/** Mots qui désignent chaque catégorie, dans la raison du transfert ou le nom de l'entreprise payée. */
const CATEGORY_WORDS: [DeductibleCategory, RegExp][] = [
  [
    'Matière première spécifique validée (ex. fleurs WWI Bella Flora)',
    /fleur|bella ?flora|matiere/,
  ],
  ['Achat de containers WWI', /container|conteneur/],
  ['Essence', /essence|carburant|bidon|globe ?oil|station|\bltd\b/],
  ["Police d'assurance", /assurance|safeguard/],
  ['Contrats Garage', /contrat|garage|lsc|benny/],
  ['Paniers repas / menus employés (50 %)', /menu|repas|panier|pizza|restaurant|umami/],
  ['Formation Gruppe 6', /gruppe|formation/],
  ['Programme de réinsertion pénitentiaire (75 %)', /reinsertion|penitentiaire|prison/],
  ['Dons aux associations (30 %)', /association|\bdon\b/],
  ['Événements publics', /evenement|\bevent/],
  ['Achats produits Fast-Food (dont frais de livraison)', /fast.?food/],
  ['Achats produits Farm (dont frais de livraison)', /\bfarm|ferme/],
];

export const statementRowSchema = z.object({
  /** Jour au format « 2026-12-14 ». */
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  label: z.string().max(300),
  /** Négatif : sortie du compte ; positif : entrée. */
  amount: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000),
});
export type StatementRow = z.infer<typeof statementRowSchema>;

/** Correction d'une ligne par le propriétaire : onglet, catégorie, texte, ou ligne retirée. */
export const statementEditSchema = z.object({
  tab: z.enum(STATEMENT_TABS).optional(),
  category: z.enum(DEDUCTIBLE_CATEGORIES).optional(),
  label: z.string().max(300).optional(),
  deleted: z.boolean().optional(),
});
export type StatementEdit = z.infer<typeof statementEditSchema>;

const MAX_ROWS = 1000;

/** « −387 382$ », « 3 500$ », « -2 750 $ » → nombre entier signé. */
function readAmount(cell: string) {
  const text = cell.replace(/[\u2212\u2012\u2013\u2014]/g, '-').replace(/[\s\u00a0\u202f$.,]/g, '');
  return /^[-+]?\d{1,13}$/.test(text) ? Number(text) : null;
}

/** Une ligne « jj/mm/aaaa · libellé · montant » ; null si ce n'est pas une ligne du relevé. */
function readLine(line: string): StatementRow | null {
  const cells = line.split('\t').map((cell) => cell.trim());
  let date: string | undefined;
  let label: string | undefined;
  let amount: number | null = null;
  if (cells.length >= 3) {
    date = cells[0];
    amount = readAmount(cells.at(-1)!);
    label = cells.slice(1, -1).join(' ').trim();
  } else {
    // Copie sans tabulations : la date au début, le montant à la fin.
    const loose = /^(\S+)\s+(.+?)\s+([\u2212\u2013-]?\s?[\d\s\u00a0\u202f.,]+\s?\$?)$/u.exec(
      line.trim(),
    );
    if (loose) {
      date = loose[1];
      label = loose[2];
      amount = readAmount(loose[3]!);
    }
  }
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date ?? '');
  if (!parts || amount === null || !label) return null;
  const day = `${parts[3]}-${parts[2]!.padStart(2, '0')}-${parts[1]!.padStart(2, '0')}`;
  const check = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== day) return null;
  return { day, label: label.slice(0, 300), amount };
}

/** Lit le relevé collé ; les lignes qui ne ressemblent pas à une opération sont comptées à part. */
export function parseStatement(text: string): { rows: StatementRow[]; skipped: number } {
  const rows: StatementRow[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = readLine(line);
    if (row && rows.length < MAX_ROWS) rows.push(row);
    else skipped += 1;
  }
  return { rows, skipped };
}

/** Onglet d'une ligne d'après son signe et son libellé (règles du propriétaire). */
export function tabOf(row: StatementRow): StatementTab {
  const text = nameKey(row.label);
  if (/subvention/.test(text)) return 'grant';
  if (row.amount > 0) return 'income';
  if (/^salaire\s*\/?\s*prime/.test(text)) return 'salary';
  // « #1 » devant : déductible ; « #2 », autre chose ou rien : retrait non déductible.
  if (/^#\s*1\b/.test(text)) return 'deductible';
  return 'withdrawal';
}

/** Libellé sans son « #1 » / « #2 », comparable (sans accents ni casse). */
export function labelKey(label: string) {
  return nameKey(label.replace(/^\s*#\s*\d+\s*/, ''));
}

/** Clé de mémoire d'une catégorie : l'entreprise payée si le log la donne, sinon le libellé. */
export function categoryKey(label: string, recipient: string | null) {
  return recipient ? `to:${nameKey(recipient)}` : `label:${labelKey(label)}`;
}

/** Catégorie retenue pour une dépense : choix déjà fait, sinon les mots du libellé et du destinataire. */
export function guessCategory(
  label: string,
  recipient: string | null,
  memory: Readonly<Record<string, string>>,
): DeductibleCategory | null {
  const remembered = memory[categoryKey(label, recipient)] ?? memory[categoryKey(label, null)];
  if (remembered && (DEDUCTIBLE_CATEGORIES as readonly string[]).includes(remembered)) {
    return remembered as DeductibleCategory;
  }
  // L'entreprise payée (log, puis libellé) d'abord, ensuite les mots du libellé.
  const company = (recipient ? findCompany(recipient) : null) ?? findCompany(labelKey(label));
  if (company?.category) return company.category;
  const words = nameKey(`${labelKey(label)} ${recipient ?? ''}`);
  return CATEGORY_WORDS.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}

/** Log du bot qui peut confirmer une ligne du relevé. */
export interface StatementLog {
  id: string;
  /** Jour à Bruxelles, « 2026-12-14 ». */
  day: string;
  kind: string;
  amount: number;
  /** Entreprise ou personne qui reçoit (transfert), ou qui paie (facture d'entreprise). */
  party: string | null;
  text: string;
  sourceUrl: string | null;
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/**
 * Rapproche chaque ligne d'un log du bot : même montant, même jour (ou la veille / le lendemain, le
 * relevé et Discord ne coupent pas les jours à la même heure). Un log ne sert qu'une fois.
 */
export function matchLogs(rows: readonly StatementRow[], logs: readonly StatementLog[]) {
  const used = new Set<string>();
  return rows.map((row) => {
    const out = row.amount < 0;
    const wanted = Math.abs(row.amount);
    const fits = (log: StatementLog) =>
      !used.has(log.id) &&
      log.amount === wanted &&
      (out ? ['transfer', 'salary'].includes(log.kind) : log.kind === 'invoice');
    const candidates = logs.filter(fits);
    const best =
      candidates.find((log) => log.day === row.day) ??
      candidates.find((log) => Math.abs(dayNumber(log.day) - dayNumber(row.day)) <= 1) ??
      null;
    if (best) used.add(best.id);
    return best;
  });
}

export interface StatementLine {
  id: string;
  day: string;
  label: string;
  amount: number;
  tab: StatementTab;
  /** Onglet donné par les règles, avant correction. */
  autoTab: StatementTab;
  category: DeductibleCategory | null;
  deleted: boolean;
  log: { id: string; party: string | null; sourceUrl: string | null } | null;
}

/** Identifiant stable d'une ligne : jour, montant, libellé, et rang parmi les lignes identiques. */
function lineIds(rows: readonly StatementRow[]) {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = `${row.day}|${row.amount}|${labelKey(row.label)}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return `${base}|${count}`;
  });
}

export interface DeclarationInput {
  rows: readonly StatementRow[];
  edits: Readonly<Record<string, StatementEdit>>;
  memory: Readonly<Record<string, string>>;
  logs: readonly StatementLog[];
}

export function buildDeclaration({ rows, edits, memory, logs }: DeclarationInput) {
  const ids = lineIds(rows);
  const matches = matchLogs(rows, logs);
  const lines: StatementLine[] = rows.map((row, index) => {
    const id = ids[index]!;
    const edit = edits[id] ?? {};
    const log = matches[index] ?? null;
    const autoTab = tabOf(row);
    const label = edit.label?.trim() || row.label;
    return {
      id,
      day: row.day,
      label,
      amount: row.amount,
      tab: edit.tab ?? autoTab,
      autoTab,
      category: edit.category ?? guessCategory(label, log?.party ?? null, memory),
      deleted: edit.deleted === true,
      log: log ? { id: log.id, party: log.party, sourceUrl: log.sourceUrl } : null,
    };
  });
  const matched = new Set(matches.filter(Boolean).map((log) => log!.id));
  return {
    lines,
    /** Mouvements vus par le bot mais absents du relevé collé. */
    missing: logs.filter((log) => !matched.has(log.id)),
  };
}

/** « 2026-12-14 » → « 14/12/2026 ». */
export const frenchDay = (day: string) => day.split('-').reverse().join('/');

/**
 * Texte à coller dans un onglet du tableau de déclaration : une ligne par opération, colonnes dans
 * l'ordre du tableau, montant en chiffres seuls. La colonne « Preuve » (capture faite à la main) et
 * les colonnes calculées par le tableau ne sont pas remplies.
 */
export function declarationText(tab: StatementTab, lines: readonly StatementLine[]) {
  return lines
    .filter((line) => line.tab === tab && !line.deleted)
    .map((line) => {
      const amount = String(Math.abs(line.amount));
      const date = frenchDay(line.day);
      switch (tab) {
        case 'income':
          return [date, line.label, 'FACTURE', amount];
        case 'deductible':
          return [date, line.category ?? '', line.label, amount];
        default:
          return [date, line.label, amount];
      }
    })
    .map((cells) => cells.join('\t'))
    .join('\n');
}
