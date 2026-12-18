'use client';

import { useState } from 'react';

import type { MachineView, Pagination } from '@/server/domain/views';

import { useNow } from '../browser-state';
import { lotName, money, shortDate } from './format';
import { useMachineActions } from './machine-actions';
import { FinishTimes, MachineCard } from './machine-card';
import { ListPagination } from './pagination';
import { useQueryUpdate, useSearchField } from './use-query';

type Status = 'running' | 'ready' | 'recovered' | 'cancelled' | 'unconfirmed';

const statusOf = (machine: MachineView, now: number): Status =>
  machine.cancelled
    ? 'cancelled'
    : machine.recovered
      ? 'recovered'
      : machine.historical
        ? 'unconfirmed'
        : machine.finishAt <= now
          ? 'ready'
          : 'running';

const STATUS_LABELS: Record<Status, string> = {
  cancelled: 'Annulée',
  recovered: 'Récupérée',
  unconfirmed: 'Historique · non confirmé',
  ready: 'À récupérer',
  running: 'En cours',
};

export interface MachinesPageData {
  batch: MachineView | null;
  history: MachineView[];
  pagination: Pagination;
  total: number;
  status: string;
  month: { launched: number; recovered: number; amount: number };
  sheetCount: number;
}

interface SheetRow {
  sheet: string;
  row: number;
  date: string;
  time: string;
  launchedBy: string;
  amount: number;
}

/** Gestion Machines (static/app.js, `machinesPage`). */
export function MachinesPage({
  data,
  loadSheets,
}: {
  data: MachinesPageData;
  loadSheets: (offset: number) => Promise<{ rows: SheetRow[]; pagination: Pagination }>;
}) {
  const now = useNow() ?? 0;
  const machines = useMachineActions(data.batch);
  const update = useQueryUpdate();
  const [search, setSearch] = useSearchField();
  const [sheets, setSheets] = useState<{ rows: SheetRow[]; pagination: Pagination } | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const openSheets = async (offset: number) => {
    try {
      setSheets(await loadSheets(offset));
      setSheetError(null);
    } catch {
      setSheetError('Les archives n’ont pas pu être chargées.');
    }
  };

  return (
    <>
      <p className="demo-notice">
        Les 5 machines partent ensemble et se récupèrent ensemble : un lancement correspond à un lot
        global. Charge habituelle : 200 000 $ par machine, soit 1 000 000 $ au total. Le montant
        global peut être corrigé au lancement.
      </p>
      <div className="machine-summary">
        <div>
          <strong>{data.month.launched}</strong>
          <span>lots lancés ce mois</span>
        </div>
        <div>
          <strong>{data.month.recovered}</strong>
          <span>lots récupérés ce mois</span>
        </div>
        <div>
          <strong>{money(data.month.amount)}</strong>
          <span>montant récupéré ce mois</span>
        </div>
      </div>
      <div className="panel-header">
        <div>
          <h2>Le lot en cours</h2>
          <p>5 machines · un seul compteur de 4 h 45 · récupération groupée</p>
        </div>
        <button
          type="button"
          className="button primary launch-lot-button"
          data-action="add-machine"
          disabled={Boolean(data.batch)}
          title={data.batch ? 'Récupère le lot précédent avant d’en lancer un nouveau.' : undefined}
          onClick={machines.launch}
        >
          ＋ Lancer un lot
        </button>
      </div>
      <div className="machine-list batch-list">
        {data.batch ? (
          <MachineCard machine={data.batch} actions={machines.cardActions} />
        ) : (
          <p className="empty">
            Aucun lot actif. Les lancements précédents restent dans le registre.
          </p>
        )}
      </div>
      <section className="panel machine-history">
        <div className="panel-header">
          <div>
            <h2>Historique des lots</h2>
            <p>Un lancement = 5 machines · auteur, montant et récupération conservés</p>
          </div>
          <span className="section-label">{data.total} LOTS</span>
        </div>
        <div className="machine-history-filters">
          <label>
            Rechercher
            <input
              id="machine-search"
              type="search"
              placeholder="Nom, numéro de lot…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label>
            Statut
            <select
              id="machine-status"
              value={data.status}
              onChange={(event) =>
                update({
                  status: event.target.value === 'all' ? null : event.target.value,
                  offset: null,
                })
              }
            >
              <option value="all">Tous les lots</option>
              <option value="running">En cours</option>
              <option value="ready">À récupérer</option>
              <option value="recovered">Récupérés</option>
              <option value="cancelled">Annulés</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="history-table machine-history-table">
            <thead>
              <tr>
                <th>Lot</th>
                <th>Lancé par</th>
                <th>Montant total</th>
                <th>Lancement</th>
                <th>Fin prévue</th>
                <th>Statut</th>
                <th>Récupéré par / le</th>
                <th>Gestion</th>
              </tr>
            </thead>
            <tbody id="machine-history-rows">
              {data.history.length ? (
                data.history.map((machine) => {
                  const status = statusOf(machine, now);
                  const isBusy = (action: string) => machines.busy === `${action}:${machine.id}`;
                  const toggle = machine.recovered ? 'unrecover' : 'recover';
                  return (
                    <tr key={machine.id}>
                      <td suppressHydrationWarning>
                        {lotName(machine)}
                        {machine.lotYear ? (
                          <small className="lot-year">{machine.lotYear}</small>
                        ) : null}
                      </td>
                      <td>
                        <span className="operator-name">
                          {machine.launchedBy || 'Non renseigné'}
                        </span>
                      </td>
                      <td>{money(machine.amount)}</td>
                      <td suppressHydrationWarning>{shortDate(machine.start)}</td>
                      <td className="machine-finish-times">
                        <FinishTimes machine={machine} />
                      </td>
                      <td>
                        <span
                          className={status === 'ready' ? 'badge wait' : 'badge'}
                          suppressHydrationWarning
                        >
                          {STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td>
                        {machine.recovered && !machine.cancelled
                          ? machine.recoveredBy || 'Non renseigné'
                          : '—'}
                        <small className="recovery-date" suppressHydrationWarning>
                          {machine.recovered && machine.recoveredAt
                            ? shortDate(machine.recoveredAt)
                            : ''}
                        </small>
                      </td>
                      <td>
                        {!machine.cancelled && !machine.historical ? (
                          <div className="record-actions">
                            <button
                              type="button"
                              data-action="edit-machine-time"
                              disabled={Boolean(machines.busy)}
                              onClick={() => machines.editTime(machine)}
                            >
                              Modifier l’heure
                            </button>
                            <button
                              type="button"
                              data-action={toggle}
                              disabled={
                                Boolean(machines.busy) ||
                                (!machine.recovered && machine.finishAt > now)
                              }
                              title={
                                !machine.recovered && machine.finishAt > now
                                  ? 'Disponible à la fin du compteur de 4 h 45.'
                                  : undefined
                              }
                              aria-busy={isBusy(toggle) || undefined}
                              onClick={() => void machines.perform(toggle, machine)}
                            >
                              {isBusy(toggle)
                                ? 'Envoi…'
                                : machine.recovered
                                  ? 'Non récupérée'
                                  : 'Récupérée'}
                            </button>
                            <button
                              type="button"
                              data-action="cancel-machine"
                              disabled={Boolean(machines.busy)}
                              aria-busy={isBusy('cancel-machine') || undefined}
                              onClick={() => void machines.perform('cancel-machine', machine)}
                            >
                              {isBusy('cancel-machine') ? 'Envoi…' : 'Annuler'}
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="empty">
                    Aucun lot ne correspond à ces filtres.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <ListPagination page={data.pagination} />
      </section>
      {data.sheetCount ? (
        <details
          className="panel machine-sheet-archive"
          onToggle={(event) => {
            if ((event.currentTarget as HTMLDetailsElement).open && !sheets) void openSheets(0);
          }}
        >
          <summary>Archives Google Sheets · {data.sheetCount} lignes</summary>
          <div id="sheet-archive-content">
            {sheetError ? (
              <p className="empty">{sheetError}</p>
            ) : !sheets ? (
              <p className="empty">Ouvre les archives pour charger leur contenu.</p>
            ) : (
              <>
                <p className="form-note">
                  Lancements conservés dans les tableaux du bot. La récupération n’est pas déduite
                  de ces lignes.
                </p>
                <div className="table-wrap">
                  <table className="history-table">
                    <thead>
                      <tr>
                        <th>Archive</th>
                        <th>Date</th>
                        <th>Heure</th>
                        <th>Employé</th>
                        <th>Montant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheets.rows.length ? (
                        sheets.rows.map((row) => (
                          <tr key={`${row.sheet}-${row.row}`}>
                            <td>
                              {row.sheet} · {row.row}
                            </td>
                            <td>{row.date || 'Non renseignée'}</td>
                            <td>{row.time || '—'}</td>
                            <td>{row.launchedBy}</td>
                            <td>{money(row.amount)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="empty">
                            Aucune archive à afficher.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {sheets.pagination.total > sheets.pagination.limit ? (
                  <div className="list-pagination" aria-label="Pagination">
                    <span>
                      {sheets.pagination.offset + 1}–
                      {Math.min(
                        sheets.pagination.offset + sheets.pagination.limit,
                        sheets.pagination.total,
                      )}{' '}
                      sur {sheets.pagination.total}
                    </span>
                    <button
                      className="button glass"
                      type="button"
                      disabled={!sheets.pagination.offset}
                      onClick={() =>
                        void openSheets(
                          Math.max(0, sheets.pagination.offset - sheets.pagination.limit),
                        )
                      }
                    >
                      ← Précédent
                    </button>
                    <button
                      className="button glass"
                      type="button"
                      disabled={!sheets.pagination.hasMore}
                      onClick={() =>
                        void openSheets(sheets.pagination.offset + sheets.pagination.limit)
                      }
                    >
                      Suivant →
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </details>
      ) : null}
      {machines.dialog}
    </>
  );
}
