'use client';

import type { RankingRow } from '@/server/domain/views';

import { frenchDay } from './format';
import { useQueryUpdate } from './use-query';

export interface RankingsPageData {
  reports: { key: string; weekStart: string; rows: RankingRow[] }[];
  global: RankingRow[];
}

function RankingRows({ rows }: { rows: RankingRow[] }) {
  if (!rows.length) return <p className="empty">Aucun lancement dans ce classement.</p>;
  return (
    <>
      {rows.map((row, index) => (
        <div key={row.id}>
          <span className="rank-number">{index + 1}</span>
          <span className="avatar">{row.name[0]}</span>
          <span>{row.name}</span>
          <strong>
            {row.count} <small>lancement{row.count > 1 ? 's' : ''}</small>
          </strong>
        </div>
      ))}
    </>
  );
}

const reportLabel = (report: { weekStart: string }) => `Semaine du ${frenchDay(report.weekStart)}`;

/** Classements des lancements de machines (static/app.js, `rankingsPage`). */
export function RankingsPage({
  data,
  selected,
}: {
  data: RankingsPageData;
  selected: string | undefined;
}) {
  const update = useQueryUpdate();
  const report = data.reports.find((item) => item.key === selected) ?? data.reports[0];
  return (
    <div className="stats-grid rankings-grid">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Classement de la semaine</h2>
            <p>
              Lancements par employé ·{' '}
              {report ? reportLabel(report).toLocaleLowerCase('fr') : 'semaine en cours'}
            </p>
          </div>
          {data.reports.length ? (
            <label className="field machine-report-picker">
              Semaine
              <select
                id="machine-stats-week"
                value={report?.key}
                onChange={(event) =>
                  update({ report: event.target.value === 'current' ? null : event.target.value })
                }
              >
                {data.reports.map((item) => (
                  <option key={item.key} value={item.key}>
                    {reportLabel(item)}
                    {item.key === 'current' ? ' · en cours' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <div className="employee-ranking">
          <RankingRows rows={report?.rows ?? []} />
        </div>
        <p className="form-note">Un lancement correspond au lot entier de 5 machines.</p>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Classement global</h2>
            <p>Toutes les semaines enregistrées · lancements par employé</p>
          </div>
        </div>
        <div className="employee-ranking">
          <RankingRows rows={data.global} />
        </div>
        <p className="form-note">Total des lots lancés, hors lots annulés.</p>
      </section>
    </div>
  );
}
