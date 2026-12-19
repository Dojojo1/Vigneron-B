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
  /** Employé absent de la fiche, ajouté par le site avec des zéros. */
  added: boolean;
}

export interface WeekRowForSheet {
  gameId: string;
  name: string;
  grade: string | null;
  status: QuotaStatus;
  bonus: { computed: number; adjustment: number; total: number };
}

const emptyAmounts = { invoices: 0, runs: 0, sales: 0, company: 0, share: 0, salaries: 0 };

/**
 * Fiche du jeu + employés du site : chaque ligne de la fiche reçoit le quota et la prime calculés ;
 * chaque employé de la semaine absent de la fiche est ajouté à la fin, avec des zéros.
 */
export function mergeSheet(sheet: readonly SheetRow[], week: readonly WeekRowForSheet[]) {
  const byName = new Map(week.map((row) => [nameKey(row.name), row]));
  const used = new Set<string>();
  const lines: SheetLine[] = sheet.map((row) => {
    const match = byName.get(nameKey(row.name));
    if (match) used.add(match.gameId);
    return {
      ...row,
      gameId: match?.gameId ?? null,
      // Inconnu du site et sans rang : parti pendant la semaine.
      status: match?.status ?? (row.rank ? null : 'left'),
      prime: match?.bonus.computed ?? 0,
      adjustment: match?.bonus.adjustment ?? 0,
      total: match?.bonus.total ?? 0,
      added: false,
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
      added: true,
    });
  }
  return lines;
}

export const STATUS_TEXT: Record<QuotaStatus, string> = {
  done: 'Quota fait',
  missed: 'Quota non fait',
  partial: 'Quota à 85 % · prime 50 %',
  'no-service': 'Pas de service',
  left: 'Démission · 0 %',
};

const SHEET_HEADER = [
  'Nom',
  'Rang',
  'Factures',
  'Runs',
  'Ventes',
  'Total entreprise',
  'Part employé',
  'Salaires',
  'Quota',
  'Prime',
  'Correction',
  'À verser',
];

/** Texte à copier : colonnes séparées par des tabulations (se colle dans un tableur), avec le total. */
export function sheetText(lines: readonly SheetLine[]) {
  const sum = (pick: (line: SheetLine) => number) => lines.reduce((t, line) => t + pick(line), 0);
  const body = lines.map((line) =>
    [
      line.name,
      line.rank || '-',
      line.invoices,
      line.runs,
      line.sales,
      line.company,
      line.share,
      line.salaries,
      line.status ? STATUS_TEXT[line.status] : '-',
      line.prime,
      line.adjustment,
      line.total,
    ].join('\t'),
  );
  const total = [
    'TOTAL',
    '',
    sum((l) => l.invoices),
    sum((l) => l.runs),
    sum((l) => l.sales),
    sum((l) => l.company),
    sum((l) => l.share),
    sum((l) => l.salaries),
    '',
    sum((l) => l.prime),
    sum((l) => l.adjustment),
    sum((l) => l.total),
  ].join('\t');
  return [SHEET_HEADER.join('\t'), ...body, total].join('\n');
}
