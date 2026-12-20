'use client';

import type { AccountingView } from '@/server/staff/views';

import { clock, day, money, SourceLink } from './staff-common';
import type { TabPanelProps } from './tabs';

/**
 * Onglets « Logs du jeu » de la Comptabilité : paie versée (la semaine suivante), transferts,
 * factures des vendeurs et logs non reconnus, tels que le bot les a relevés.
 */

export type LogTab = 'salaries' | 'transfers' | 'invoices' | 'check';

export function AccountingLogPanels({
  data,
  tab,
  panel,
}: {
  data: AccountingView;
  tab: string;
  panel: (id: LogTab) => TabPanelProps;
}) {
  return (
    <>
      {tab === 'salaries' ? (
        <section className="panel journal-panel" {...panel('salaries')}>
          <p className="eyebrow">LA PAIE</p>
          <h2>Salaires et primes versés</h2>
          <p className="form-note">
            La paie d’une semaine se verse la semaine suivante : ici, ce qui a été versé du lundi{' '}
            {day.format(new Date(data.week.end))} au dimanche suivant pour la semaine{' '}
            {data.week.number}.
          </p>
          {data.salaries.length ? (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Versé par</th>
                    <th>À</th>
                    <th className="num">Montant</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salaries.map((row) => (
                    <tr key={row.id}>
                      <td>{clock.format(row.at)}</td>
                      <td>{row.by}</td>
                      <td>{row.to}</td>
                      <td className="num">{money(row.amount)}</td>
                      <td>
                        <SourceLink url={row.sourceUrl} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Rien de versé pour cette semaine pour l’instant.</p>
          )}
        </section>
      ) : null}

      {tab === 'transfers' ? (
        <section className="panel journal-panel" {...panel('transfers')}>
          <p className="eyebrow">LE COMPTE ENTREPRISE</p>
          <h2>Transferts</h2>
          {data.transfers.length ? (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Par</th>
                    <th>Vers</th>
                    <th className="num">Montant</th>
                    <th>Raison</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {data.transfers.map((row) => (
                    <tr key={row.id}>
                      <td>{clock.format(row.at)}</td>
                      <td>{row.by}</td>
                      <td>{row.to}</td>
                      <td className="num">{money(row.amount)}</td>
                      <td>{row.reason || '—'}</td>
                      <td>
                        <SourceLink url={row.sourceUrl} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Aucun transfert cette semaine.</p>
          )}
        </section>
      ) : null}

      {tab === 'invoices' ? (
        <section className="panel journal-panel" {...panel('invoices')}>
          <p className="eyebrow">LES VENDEURS</p>
          <h2>Factures</h2>
          {data.invoices.length ? (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Vendeur</th>
                    <th>Client</th>
                    <th className="num">Montant</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {data.invoices.map((row) => (
                    <tr key={row.id}>
                      <td>{clock.format(row.at)}</td>
                      <td>{row.seller}</td>
                      <td>
                        {row.client}{' '}
                        {row.business ? <span className="badge">entreprise</span> : null}
                      </td>
                      <td className="num">{money(row.amount)}</td>
                      <td>
                        <SourceLink url={row.sourceUrl} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Aucune facture cette semaine.</p>
          )}
        </section>
      ) : null}

      {tab === 'check' && data.toCheck.length ? (
        <section className="panel journal-panel" {...panel('check')}>
          <p className="eyebrow">À VÉRIFIER</p>
          <h2>Logs non reconnus</h2>
          <p className="form-note">
            Ces lignes ont un format que le site ne connaît pas encore. Elles sont gardées telles
            quelles.
          </p>
          <ul className="staff-check">
            {data.toCheck.map((row) => (
              <li key={row.id}>
                {clock.format(row.at)} · {row.text} <SourceLink url={row.sourceUrl} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
