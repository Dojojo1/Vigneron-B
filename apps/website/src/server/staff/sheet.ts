import { z } from 'zod';

import { nameKey } from './parse';
import type { QuotaStatus } from './week';

/**
 * Fiche de compta du jeu (ADR 0008), collée sur la page Comptabilité : une ligne par employé, colonnes
 * séparées par des tabulations, comme la tablette du jeu les copie. Les heures de service sont
 * ignorées ; la ligne TOTAL est recalculée par le site.
 */

const sheetAmount = z.number().int().min(0).max(1_000_000_000_000);

/** Une ligne de la fiche du jeu ; rang vide pour « - » (parti pendant la semaine). */
export const sheetRowSchema = z.object({
  name: z.string().min(1).max(80),
  rank: z.string().max(60),
  invoices: sheetAmount,
  runs: sheetAmount,
  sales: sheetAmount,
  company: sheetAmount,
  share: sheetAmount,
  salaries: sheetAmount,
});
export type SheetRow = z.infer<typeof sheetRowSchema>;

const COLUMNS = {
  name: 'nom',
  rank: 'rang',
  invoices: 'factures',
  runs: 'runs',
  sales: 'ventes',
  company: 'total entreprise',
  share: 'part employe',
  salaries: 'salaires',
} as const;
type Column = keyof typeof COLUMNS;
const ORDER = Object.keys(COLUMNS) as Column[];
const MAX_ROWS = 400;

const label = (cell: string) =>
  cell.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').replace(/\s+/g, ' ').trim();

const amount = (cell: string | undefined) => {
  const digits = (cell ?? '').replace(/[^\d-]/g, '');
  return /^-?\d{1,12}$/.test(digits) ? Number(digits) : 0;
};

export function parseAccountingSheet(text: string): { rows: SheetRow[]; skipped: number } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean));
  // Colonnes repérées par l'en-tête ; sans en-tête, l'ordre de la tablette du jeu.
  let index = Object.fromEntries(ORDER.map((column, i) => [column, i])) as Record<Column, number>;
  const rows: SheetRow[] = [];
  let skipped = 0;
  for (const cells of lines) {
    const labels = cells.map(label);
    if (labels.includes(COLUMNS.name) && labels.includes(COLUMNS.invoices)) {
      index = Object.fromEntries(
        ORDER.map((column) => [column, labels.indexOf(COLUMNS[column])]),
      ) as Record<Column, number>;
      continue;
    }
    const cell = (column: Column) => (index[column] >= 0 ? cells[index[column]] : undefined);
    const name = cell('name') ?? '';
    if (!name || label(name) === 'total') continue;
    if (cells.length < 4 || rows.length >= MAX_ROWS) {
      skipped++;
      continue;
    }
    const rank = cell('rank') ?? '';
    rows.push({
      name: name.slice(0, 100),
      rank: rank === '-' ? '' : rank.slice(0, 60),
      invoices: amount(cell('invoices')),
      runs: amount(cell('runs')),
      sales: amount(cell('sales')),
      company: amount(cell('company')),
      share: amount(cell('share')),
      salaries: amount(cell('salaries')),
    });
  }
  return { rows, skipped };
}

export interface SheetLine extends SheetRow {
  gameId: string | null;
  status: QuotaStatus | null;
  prime: number;
  adjustment: number;
  total: number;
  /** Salaire fixe du grade (Réglages des grades) ; la part employé du jeu n'en est pas un. */
  salary: number;
  /** À verser : salaire fixe + prime (correction comprise). */
  pay: number;
  /** Repère stable de la ligne pour la case « Versé » : ID en jeu, sinon le nom. */
  key: string;
  /** Employé absent de la fiche, ajouté par le site avec des zéros. */
  added: boolean;
  /** Minimum d'heures du grade pas fait : salaire fixe retiré. */
  hoursMissed: boolean;
}

export interface WeekRowForSheet {
  gameId: string;
  name: string;
  grade: string | null;
  status: QuotaStatus;
  bonus: { computed: number; adjustment: number; total: number };
  /** Recrutements payés en salaire. */
  recruitPay?: number;
  /** false : minimum d'heures du grade pas fait, pas de salaire fixe. */
  salaryEarned?: boolean;
}

const emptyAmounts = { invoices: 0, runs: 0, sales: 0, company: 0, share: 0, salaries: 0 };

/**
 * Fiche du jeu + employés du site : chaque ligne de la fiche reçoit le quota et la prime calculés ;
 * chaque employé de la semaine absent de la fiche est ajouté à la fin, avec des zéros.
 */
/**
 * Fiche du jeu complétée par le site. Avec `rankOf`, les lignes sont classées par grade (Patron
 * d'abord) ; à grade égal, l'ordre de la fiche est gardé.
 */
export function mergeSheet(
  sheet: readonly SheetRow[],
  week: readonly WeekRowForSheet[],
  rankOf?: (grade: string | null) => number,
  salaryOf: (grade: string | null) => number = () => 0,
) {
  const byName = new Map(week.map((row) => [nameKey(row.name), row]));
  const used = new Set<string>();
  const lines: SheetLine[] = sheet.map((row) => {
    const match = byName.get(nameKey(row.name));
    if (match) used.add(match.gameId);
    // Sans rang sur la fiche (« - ») : parti pendant la semaine, démission à 0 % (ni prime ni
    // salaire), même si le site le connaît encore.
    const left = !row.rank;
    return {
      ...row,
      gameId: match?.gameId ?? null,
      status: left ? 'left' : (match?.status ?? null),
      prime: left ? 0 : (match?.bonus.computed ?? 0),
      adjustment: left ? 0 : (match?.bonus.adjustment ?? 0),
      total: left ? 0 : (match?.bonus.total ?? 0),
      // Le grade de la fiche du jeu, celui affiché et copié ; vide : parti, pas de salaire.
      // Les recrutements s'ajoutent au salaire.
      // Minimum d'heures du grade pas fait : pas de salaire fixe.
      salary: row.rank
        ? (match?.salaryEarned === false ? 0 : salaryOf(row.rank)) + (match?.recruitPay ?? 0)
        : 0,
      pay: 0,
      key: '',
      added: false,
      hoursMissed: Boolean(row.rank) && match?.salaryEarned === false,
    };
  });
  for (const row of week) {
    if (used.has(row.gameId)) continue;
    lines.push({
      name: row.name,
      rank: row.grade ?? '',
      ...emptyAmounts,
      gameId: row.gameId,
      status: row.status,
      prime: row.bonus.computed,
      adjustment: row.bonus.adjustment,
      total: row.bonus.total,
      salary:
        row.status === 'left'
          ? 0
          : (row.salaryEarned === false ? 0 : salaryOf(row.grade)) + (row.recruitPay ?? 0),
      pay: 0,
      key: '',
      added: true,
      hoursMissed: row.status !== 'left' && row.salaryEarned === false,
    });
  }
  for (const line of lines) {
    line.pay = line.salary + line.total;
    line.key = line.gameId ?? `name:${nameKey(line.name)}`;
  }
  return rankOf ? rankLines(lines, rankOf) : lines;
}

/** Lignes classées par grade (Patron d'abord) ; à grade égal, l'ordre de départ est gardé. */
export function rankLines<T extends { rank: string }>(
  lines: readonly T[],
  rankOf: (grade: string | null) => number,
): T[] {
  return lines
    .map((line, index) => ({ line, rank: rankOf(line.rank || null), index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ line }) => line);
}

/**
 * Colonnes du tableau de paie du propriétaire, dans son ordre : Salarié, Grade, Facture, Run, Vente,
 * Salaires quart d'heures, CA total, Salaire, Prime, Total salaire. « CA total » et « Total salaire »
 * sont calculés par ce tableau : laissés vides. « Salaire » = salaire fixe du grade (Réglages des
 * grades), pas la part employé du jeu (argent reçu en poche) ; « Prime » = prime du site, correction
 * comprise.
 */
export const PAY_COLUMNS = [
  'Salarié',
  'Grade',
  'Facture',
  'Run',
  'Vente',
  'Salaires quart d’heures',
  'CA total',
  'Salaire',
  'Prime',
  'Total salaire',
];

/** Texte à coller dans le tableau de paie : une ligne par employé, sans titres ni total. */
export function sheetText(lines: readonly SheetLine[]) {
  return lines
    .map((line) =>
      [
        line.name,
        line.rank || '-',
        line.invoices,
        line.runs,
        line.sales,
        line.salaries,
        '',
        line.salary,
        line.total,
        '',
      ].join('\t'),
    )
    .join('\n');
}
