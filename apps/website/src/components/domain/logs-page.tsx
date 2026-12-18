'use client';

import type { CoffreLogsView } from '@/server/domain/coffre-logs';

import { ListPagination } from './pagination';

const currency = new Intl.NumberFormat('fr-FR');
const clock = new Intl.DateTimeFormat('fr-BE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Europe/Brussels',
});

/** Logs du coffre (static/logs.js). */
export function LogsPage({ data }: { data: CoffreLogsView }) {
  return (
    <section className="panel journal-panel logs-panel">
      <p className="eyebrow">LE REGISTRE DU BOT</p>
      <h2>Logs du coffre</h2>
      <p className="form-note">
        Mouvements reçus depuis le 16 novembre 2026, classés selon l’heure réelle de l’opération.
        Les logs indiqués « hors contrôle » restent consultables mais ne servent pas à vérifier les
        deux nouveaux dossiers.
      </p>
      {data.entries.length ? (
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Opération</th>
                <th>Mouvement</th>
                <th>Type</th>
                <th>Joueur</th>
                <th>Montant</th>
                <th>Contrôle</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((row) => (
                <tr key={row.id}>
                  <td>
                    <time dateTime={new Date(row.eventAt).toISOString()}>
                      {clock.format(row.eventAt)}
                    </time>
                  </td>
                  <td>{row.action === 'depot' ? 'Dépôt' : 'Retrait'}</td>
                  <td>{row.itemId === 'saleMoney' ? 'Argent sale' : 'Argent'}</td>
                  <td>{row.playerName}</td>
                  <td>{currency.format(row.amount)} $</td>
                  <td>
                    {row.exclusionReason ? (
                      <span className="badge wait" title={row.exclusionReason}>
                        Hors contrôle
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {row.sourceUrl ? (
                      <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">
                        Voir le log ↗
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Aucun nouveau log du coffre pour le moment.</p>
      )}
      <ListPagination page={data.pagination} />
    </section>
  );
}
