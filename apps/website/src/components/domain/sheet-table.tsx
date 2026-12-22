'use client';

import { useState } from 'react';

import type { StaffResult } from '@/app/app/staff-actions';
import type { AccountingView } from '@/server/staff/views';

import { money, number, useSubmit } from './staff-common';
import { useUnsaved } from './unsaved';

/**
 * Fiche de compta (ADR 0008) : la fiche du jeu complétée par le site. Lecture : salaire, prime et
 * « À verser » calculés (barème, report). Modification : les colonnes de la fiche du jeu se
 * corrigent dans le tableau, lignes ajoutées ou retirées ; salaire, prime et à verser se
 * recalculent à l'enregistrement. La prime se corrige d'un clic, comme dans l'onglet Primes ; le
 * salaire se fixe d'un clic pour la semaine.
 */

type Line = AccountingView['sheet']['lines'][number];

export interface SheetRowInput {
  name: string;
  rank: string;
  invoices: number;
  runs: number;
  sales: number;
  company: number;
  share: number;
  salaries: number;
}
export type SaveSheetRows = (input: {
  week: string;
  rows: SheetRowInput[];
}) => Promise<StaffResult>;

const AMOUNTS = [
  ['invoices', 'Factures'],
  ['runs', 'Runs'],
  ['sales', 'Ventes'],
  ['company', 'Total entreprise'],
  ['share', 'Part employé'],
  ['salaries', 'Salaires ¼\u00a0h'],
] as const;
type AmountKey = (typeof AMOUNTS)[number][0];

interface DraftRow {
  id: number;
  name: string;
  rank: string;
  amounts: Record<AmountKey, string>;
  /** Ligne ajoutée par le site (absente de la fiche) : gardée seulement si elle a été modifiée. */
  fromSite: boolean;
  touched: boolean;
}

const amountText = (value: number) => (value ? number.format(value) : '');
/** Montant tapé : chiffres seulement (espaces et « $ » ignorés) ; vide : 0 ; null : illisible. */
const readAmount = (text: string) => {
  const cleaned = text.replace(/[\s\u00a0\u202f$]/g, '');
  if (!cleaned) return 0;
  return /^\d+$/.test(cleaned) ? Number(cleaned) : null;
};

let nextId = 0;
const draftOf = (lines: readonly Line[]): DraftRow[] =>
  lines.map((line) => ({
    id: nextId++,
    name: line.name,
    rank: line.rank,
    amounts: Object.fromEntries(
      AMOUNTS.map(([key]) => [key, amountText(line[key])]),
    ) as DraftRow['amounts'],
    fromSite: line.added,
    touched: false,
  }));

function SheetAmount({ value, empty }: { value: number; empty?: string }) {
  return <td className={value ? 'num' : 'num zero'}>{!value && empty ? empty : money(value)}</td>;
}

/** Report de paie (barème DOT) : reçu de la semaine passée, et surplus reporté à la suivante. */
function CarryNotes({
  carryIn,
  carryOut,
  dropped,
}: {
  carryIn: number;
  carryOut: number;
  dropped: number;
}) {
  return (
    <>
      {carryIn ? <small className="staff-sheet-fix">dont report +{money(carryIn)}</small> : null}
      {dropped ? <small className="staff-sheet-fix">report annulé ({money(dropped)})</small> : null}
      {carryOut ? (
        <small className="staff-sheet-fix carry-out">reporté {money(carryOut)}</small>
      ) : null}
    </>
  );
}

export function SheetTable({
  week,
  lines,
  paid,
  onFix,
  save,
}: {
  week: string;
  lines: readonly Line[];
  paid: ReadonlySet<string>;
  /** Ouvre la fenêtre pour fixer à la main le salaire ou la prime d'une ligne. */
  onFix: (line: Line, part: 'salary' | 'prime') => void;
  save: SaveSheetRows;
}) {
  const submit = useSubmit();
  const unsaved = useUnsaved();
  const [draft, setDraft] = useState<DraftRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const edit = (id: number, change: (row: DraftRow) => DraftRow) => {
    unsaved.touched();
    setDraft(
      (rows) =>
        rows?.map((row) => (row.id === id ? { ...change(row), touched: true } : row)) ?? null,
    );
  };
  const stop = () => {
    setDraft(null);
    setError('');
    unsaved.saved();
  };
  const onSave = async () => {
    if (!draft) return;
    const rows: SheetRowInput[] = [];
    for (const row of draft) {
      if (row.fromSite && !row.touched) continue;
      const name = row.name.trim();
      if (!name) {
        setError('Chaque ligne gardée doit avoir un nom.');
        return;
      }
      const values = {} as Record<AmountKey, number>;
      for (const [key, label] of AMOUNTS) {
        const value = readAmount(row.amounts[key]);
        if (value === null) {
          setError(`${name} : « ${label} » illisible (chiffres seulement).`);
          return;
        }
        values[key] = value;
      }
      rows.push({ name, rank: row.rank.trim() === '-' ? '' : row.rank.trim(), ...values });
    }
    setSaving(true);
    setError('');
    const done = await submit(() => save({ week, rows }), 'Fiche de compta enregistrée.');
    setSaving(false);
    if (done) stop();
  };

  if (draft) {
    return (
      <div className="staff-sheet-editor">
        <div className="staff-sheet-edit-bar" role="toolbar" aria-label="Modification de la fiche">
          <p>
            Corrige les colonnes de la fiche du jeu. Rang « - » ou vide : parti pendant la semaine.
            Cases en pointillés : employé absent de la fiche, ajouté par le site (gardé dans la
            fiche seulement si tu le modifies). Salaire, prime et à verser se recalculent à
            l’enregistrement.
          </p>
          <button className="button glass" type="button" onClick={stop} disabled={saving}>
            Annuler
          </button>
          <button className="button primary" type="button" onClick={onSave} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer la fiche'}
          </button>
        </div>
        {error ? (
          <p className="staff-sheet-edit-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="table-wrap staff-sheet-scroll">
          <table className="history-table staff-sheet staff-sheet-editing">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Rang</th>
                {AMOUNTS.map(([key, label]) => (
                  <th key={key} className="num">
                    {label}
                  </th>
                ))}
                <th>
                  <span className="sr-only">Retirer</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.map((row) => (
                <tr key={row.id} className={row.fromSite && !row.touched ? 'from-site' : undefined}>
                  <td>
                    <input
                      aria-label="Nom"
                      value={row.name}
                      maxLength={80}
                      onChange={(event) =>
                        edit(row.id, (r) => ({ ...r, name: event.target.value }))
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Rang de ${row.name}`}
                      value={row.rank}
                      maxLength={60}
                      onChange={(event) =>
                        edit(row.id, (r) => ({ ...r, rank: event.target.value }))
                      }
                    />
                  </td>
                  {AMOUNTS.map(([key, label]) => (
                    <td key={key} className="num">
                      <input
                        aria-label={`${label} de ${row.name}`}
                        inputMode="numeric"
                        value={row.amounts[key]}
                        placeholder="0"
                        onChange={(event) =>
                          edit(row.id, (r) => ({
                            ...r,
                            amounts: { ...r.amounts, [key]: event.target.value },
                          }))
                        }
                      />
                    </td>
                  ))}
                  <td>
                    <button
                      className="staff-sheet-remove"
                      type="button"
                      aria-label={`Retirer ${row.name || 'cette ligne'}`}
                      title="Retirer la ligne"
                      onClick={() => {
                        unsaved.touched();
                        setDraft((rows) => rows?.filter((other) => other.id !== row.id) ?? null);
                      }}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          className="button glass staff-sheet-add"
          type="button"
          onClick={() => {
            unsaved.touched();
            setDraft((rows) => [
              ...(rows ?? []),
              {
                id: nextId++,
                name: '',
                rank: '',
                amounts: {
                  invoices: '',
                  runs: '',
                  sales: '',
                  company: '',
                  share: '',
                  salaries: '',
                },
                fromSite: false,
                touched: true,
              },
            ]);
          }}
        >
          + Ajouter une ligne
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="staff-sheet-edit-open">
        <button className="button glass" type="button" onClick={() => setDraft(draftOf(lines))}>
          Modifier la fiche
        </button>
      </div>
      {lines.length ? (
        <div className="table-wrap staff-sheet-scroll">
          <table className="history-table staff-sheet">
            <thead>
              <tr>
                <th>Nom · rang</th>
                {AMOUNTS.map(([key, label]) => (
                  <th key={key} className="num">
                    {label}
                  </th>
                ))}
                <th className="num">Salaire</th>
                <th className="num">Prime</th>
                <th className="num">{'À\u00a0verser'}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => {
                return (
                  <tr
                    key={`${line.gameId ?? line.name}-${index}`}
                    className={line.leftWithCarry ? 'staff-sheet-left-carry' : undefined}
                  >
                    <td>
                      <span className="staff-sheet-name">{line.name}</span>
                      <span className="staff-sheet-rank">{line.rank || '—'}</span>
                      {line.added ? <span className="badge wait">absent de la fiche</span> : null}
                      {line.leftWithCarry ? (
                        <span className="badge left-carry">parti avec un report : à décider</span>
                      ) : null}
                    </td>
                    {AMOUNTS.map(([key]) => (
                      <SheetAmount key={key} value={line[key]} />
                    ))}
                    <td className={line.salary ? 'num' : 'num zero'}>
                      <button
                        className="staff-sheet-prime"
                        type="button"
                        title="Modifier le salaire"
                        onClick={() => onFix(line, 'salary')}
                      >
                        {line.salary || line.carryIn.salary || line.carryOut.salary
                          ? money(line.salary)
                          : '—'}
                      </button>
                      {line.salaryFixed !== null ? (
                        <small className="staff-sheet-fix">fixé à la main</small>
                      ) : line.hoursMissed ? (
                        <small className="staff-sheet-fix carry-out">heures min. non faites</small>
                      ) : null}
                      {line.primeMoved ? (
                        <small className="staff-sheet-fix">
                          dont prime +{money(line.primeMoved)}
                        </small>
                      ) : null}
                      <CarryNotes
                        carryIn={line.carryIn.salary}
                        carryOut={line.carryOut.salary}
                        dropped={line.carryDropped.salary}
                      />
                    </td>
                    <td className={line.total ? 'num' : 'num zero'}>
                      <button
                        className="staff-sheet-prime"
                        type="button"
                        title="Modifier la prime"
                        onClick={() => onFix(line, 'prime')}
                      >
                        {money(line.total)}
                      </button>
                      {line.primeFixed !== null ? (
                        <small className="staff-sheet-fix">fixée à la main</small>
                      ) : line.adjustment ? (
                        <small className="staff-sheet-fix">
                          correction {line.adjustment > 0 ? '+' : ''}
                          {money(line.adjustment)}
                        </small>
                      ) : null}
                      <CarryNotes
                        carryIn={line.carryIn.prime}
                        carryOut={line.carryOut.prime}
                        dropped={line.carryDropped.prime}
                      />
                    </td>
                    <td
                      className={line.pay ? 'num staff-sheet-total' : 'num staff-sheet-total zero'}
                    >
                      <strong>{money(line.pay)}</strong>
                      {paid.has(line.key) ? <small className="staff-sheet-fix">versé</small> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Aucun employé cette semaine.</p>
      )}
    </>
  );
}
