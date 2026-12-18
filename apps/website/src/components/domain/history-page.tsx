'use client';

import { useState } from 'react';

import type { Pagination } from '@/server/domain/views';

import { useShell } from '../shell-context';
import { shortDate } from './format';
import { historyPresentation } from './history-labels';
import { ListPagination } from './pagination';

export interface HistoryPageData {
  events: { id: string; created: number; title: string; detail: string; author: string }[];
  refs: Record<string, string>;
  pagination: Pagination;
}

/** Historique : le registre du domaine (static/app.js, `historyPage`). */
export function HistoryPage({
  data,
  exportCsv,
}: {
  data: HistoryPageData;
  exportCsv: () => Promise<string>;
}) {
  const { toast } = useShell();
  const [exporting, setExporting] = useState(false);

  const download = async () => {
    setExporting(true);
    try {
      const csv = await exportCsv();
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'heritage-historique.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast('L’export du registre a échoué. Réessaie dans un instant.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Le registre du domaine</h2>
          <p>{data.pagination.total} mouvements</p>
        </div>
        <button
          className="text-link"
          type="button"
          data-action="export"
          disabled={exporting}
          onClick={() => void download()}
        >
          {exporting ? 'Export en cours…' : 'Exporter en CSV ↗'}
        </button>
      </div>
      <div className="table-wrap">
        <table className="history-table history-register">
          <thead>
            <tr>
              <th>Date</th>
              <th>Opération</th>
              <th>Fiche concernée</th>
              <th>Auteur</th>
            </tr>
          </thead>
          <tbody>
            {data.events.length ? (
              data.events.map((event) => {
                const shown = historyPresentation(event, data.refs);
                return (
                  <tr key={event.id}>
                    <td>
                      <time dateTime={new Date(event.created).toISOString()}>
                        {shortDate(event.created)}
                      </time>
                    </td>
                    <td>
                      <strong>{shown.title}</strong>
                    </td>
                    <td>{shown.detail}</td>
                    <td>{event.author || 'Non renseigné'}</td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={4} className="empty">
                  Aucun mouvement pour le moment. Les prochaines opérations apparaîtront ici.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ListPagination page={data.pagination} />
    </section>
  );
}
