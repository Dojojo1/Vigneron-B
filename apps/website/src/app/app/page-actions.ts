'use server';

import { csvCell, historyPresentation } from '@/components/domain/history-labels';
import { audit } from '@/server/audit';
import { declareCompanyHistory, type CompanyHistoryInput } from '@/server/domain/company-history';
import { DomainError } from '@/server/domain/rules';
import { historyEvents, machineSheetRows, vehicleCatalog } from '@/server/domain/views';
import { journalEntry } from '@/server/journal';
import { announce } from '@/server/live';
import { requireDatabase, requireMember } from '@/server/session';

/** Registre complet en CSV (séparateur « ; », BOM pour Excel), comme le site actuel. */
export async function exportHistoryCsv() {
  await requireMember('history');
  const { events, refs } = await historyEvents(requireDatabase(), { all: true });
  const rows = [
    ['Date', 'Opération', 'Fiche concernée', 'Auteur'],
    ...events.map((event) => {
      const shown = historyPresentation(event, refs);
      return [new Date(event.created).toISOString(), shown.title, shown.detail, event.author];
    }),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
}

/** Archive Google Sheets des machines (lecture seule), 50 lignes par page. */
export async function loadMachineSheets(offset: number) {
  await requireMember('machines');
  const page = await machineSheetRows(
    requireDatabase(),
    Number.isSafeInteger(offset) && offset > 0 ? offset : 0,
  );
  return {
    rows: page.rows.map((row) => ({
      sheet: row.sheet,
      row: row.row,
      date: row.date,
      time: row.time,
      launchedBy: row.launchedBy,
      amount: row.amount,
    })),
    pagination: page.pagination,
  };
}

/** Catalogue des véhicules connus, pour la sélection de la tombola. */
export async function loadVehicleCatalog() {
  await requireMember('tombola');
  return vehicleCatalog(requireDatabase());
}

/** Reprise du total de l'entreprise : réservée au propriétaire (Administrateur Suprême). */
export async function saveCompanyHistory(
  input: CompanyHistoryInput,
): Promise<{ ok: boolean; error?: string }> {
  const { member, access } = await requireMember('stats');
  if (!access.allowed || access.kind !== 'owner') {
    return { ok: false, error: 'Cet accès est réservé à l’administrateur suprême.' };
  }
  const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 200) : '');
  const clean: CompanyHistoryInput = {
    asOf: text(input?.asOf),
    gross: text(input?.gross),
    company: text(input?.company),
    group: text(input?.group),
    operations: text(input?.operations),
    completed: input?.completed === true,
    operationKey: text(input?.operationKey),
    expectedId: typeof input?.expectedId === 'string' ? input.expectedId.slice(0, 64) : null,
  };
  try {
    const result = await requireDatabase().$transaction(async (tx) => {
      const outcome = await declareCompanyHistory(tx, member.id, clean);
      if (!outcome.duplicate) {
        await audit(tx, {
          actorId: member.id,
          kind: 'company_history_declared',
          page: 'stats',
          result: 'success',
          detail: {
            referenceId: outcome.id,
            operationKey: clean.operationKey,
            before: outcome.before,
          },
        });
      }
      return outcome;
    });
    if (!result.duplicate) announce('domain');
    return { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Détail d'un événement du journal, chargé à l'ouverture. */
export async function loadJournalEntry(id: string) {
  await requireMember('journal');
  const entry = await journalEntry(requireDatabase(), String(id).slice(0, 20));
  return entry && { ...entry, detail: JSON.parse(JSON.stringify(entry.detail)) as unknown };
}
