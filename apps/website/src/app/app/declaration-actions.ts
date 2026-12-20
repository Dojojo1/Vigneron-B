'use server';

import { audit } from '@/server/audit';
import { announce } from '@/server/live';
import { text } from '@/server/input';
import { requireDatabase, requireMember } from '@/server/session';
import {
  addCapture,
  CaptureRefused,
  clearCaptures,
  listCaptures,
} from '@/server/staff/capture-store';
import {
  readCategoryMemory,
  readDeclaration,
  writeCategoryMemory,
  writeDeclaration,
} from '@/server/staff/declaration';
import {
  buildDeclaration,
  categoryKey,
  DEDUCTIBLE_CATEGORIES,
  parseStatement,
  STATEMENT_TABS,
  type DeductibleCategory,
  type StatementEdit,
  type StatementTab,
} from '@/server/staff/statement';
import { weekBounds } from '@/server/staff/views';

import type { StaffResult } from './staff-actions';

/** Actions de la page Déclaration (ADR 0009). */

function readWeek(value: unknown) {
  const asked = text(value, 10);
  const week = weekBounds(asked);
  return week.key === asked ? week : null;
}

/**
 * Relevé du compte collé pour une semaine. Les corrections déjà faites restent attachées à leurs
 * lignes (même jour, montant et libellé) ; un relevé vide efface la semaine.
 */
export async function saveStatement(input: { week: string; text: string }): Promise<StaffResult> {
  const { member } = await requireMember('declaration');
  const week = readWeek(input?.week);
  if (!week) return { ok: false, error: 'Semaine invalide.' };
  const raw = typeof input?.text === 'string' ? input.text.slice(0, 200_000) : '';
  const { rows, skipped } = parseStatement(raw);
  if (raw.trim() && !rows.length) {
    return {
      ok: false,
      error: 'Aucune opération reconnue : colle les lignes du relevé (date, libellé, montant).',
    };
  }
  const db = requireDatabase();
  await db.$transaction(async (tx) => {
    const { stored } = await readDeclaration(tx, week.key);
    await writeDeclaration(tx, week.key, { rows, edits: rows.length ? stored.edits : {} });
    await audit(tx, {
      actorId: member.id,
      kind: 'declaration_statement_saved',
      page: 'declaration',
      result: 'success',
      detail: { week: week.key, rows: rows.length, skipped },
    });
  });
  announce('domain');
  return { ok: true };
}

export interface LineChange {
  week: string;
  id: string;
  /** Onglet choisi ; null rend l'onglet donné par les règles. */
  tab?: StatementTab | null;
  category?: DeductibleCategory;
  deleted?: boolean;
  /** Entreprise payée d'après le log, pour retenir la catégorie choisie. */
  party?: string | null;
}

/** Corrige une ligne : onglet, catégorie (retenue pour la suite), ou ligne retirée / remise. */
export async function editStatementLine(input: LineChange): Promise<StaffResult> {
  const { member } = await requireMember('declaration');
  const week = readWeek(input?.week);
  if (!week) return { ok: false, error: 'Semaine invalide.' };
  const id = text(input?.id, 400);
  const tab = input?.tab;
  if (tab !== undefined && tab !== null && !STATEMENT_TABS.includes(tab)) {
    return { ok: false, error: 'Onglet inconnu.' };
  }
  const category = input?.category;
  if (category !== undefined && !DEDUCTIBLE_CATEGORIES.includes(category)) {
    return { ok: false, error: 'Catégorie inconnue.' };
  }
  const db = requireDatabase();
  const result = await db.$transaction(async (tx): Promise<StaffResult> => {
    const { stored } = await readDeclaration(tx, week.key);
    const line = buildDeclaration({
      rows: stored.rows,
      edits: {},
      memory: {},
      logs: [],
    }).lines.find((row) => row.id === id);
    if (!line) return { ok: false, error: 'Ligne introuvable : recolle le relevé.' };
    const before: StatementEdit = stored.edits[id] ?? {};
    const after: StatementEdit = { ...before };
    if (tab === null) delete after.tab;
    else if (tab !== undefined) after.tab = tab;
    if (category !== undefined) after.category = category;
    if (input?.deleted !== undefined) {
      if (input.deleted) after.deleted = true;
      else delete after.deleted;
    }
    const edits = { ...stored.edits };
    if (Object.keys(after).length) edits[id] = after;
    else delete edits[id];
    await writeDeclaration(tx, week.key, { rows: stored.rows, edits });
    if (category !== undefined) {
      // Retenue pour les prochaines semaines : même entreprise payée, ou même libellé.
      const memory = await readCategoryMemory(tx);
      const party = text(input?.party, 120) || null;
      await writeCategoryMemory(tx, {
        ...memory,
        [categoryKey(line.label, party)]: category,
        [categoryKey(line.label, null)]: category,
      });
    }
    await audit(tx, {
      actorId: member.id,
      kind: 'declaration_line_edited',
      page: 'declaration',
      result: 'success',
      detail: { week: week.key, line: id, before, after },
    });
    return { ok: true };
  });
  if (result.ok) announce('domain');
  return result;
}

// ── Captures du relevé, gardées sur le site (ADR 0013) ──────────────────────────────────────

/** Identifiants des captures de la semaine ; les images sont servies par /api/captures/[id]. */
export async function statementCaptures(week: string): Promise<string[]> {
  await requireMember('declaration');
  const bounds = readWeek(week);
  return bounds ? listCaptures(requireDatabase(), bounds.key) : [];
}

/** Une capture ajoutée à la semaine (une par envoi : 10 Mo au plus). */
export async function addStatementCapture(
  form: FormData,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { member } = await requireMember('declaration');
  const bounds = readWeek(form.get('week'));
  const file = form.get('capture');
  if (!bounds || !(file instanceof Blob)) return { ok: false, error: 'Capture invalide.' };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { ok: true, id: await addCapture(requireDatabase(), bounds.key, bytes, member.id) };
  } catch (error) {
    if (error instanceof CaptureRefused) return { ok: false, error: error.message };
    throw error;
  }
}

export async function clearStatementCaptures(week: string): Promise<StaffResult> {
  const { member } = await requireMember('declaration');
  const bounds = readWeek(week);
  if (!bounds) return { ok: false, error: 'Semaine invalide.' };
  await clearCaptures(requireDatabase(), bounds.key, member.id);
  return { ok: true };
}
