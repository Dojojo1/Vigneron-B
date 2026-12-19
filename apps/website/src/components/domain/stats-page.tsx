'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { CompanyHistoryInput } from '@/server/domain/company-history';
import type { CompanyHistoryView, Financial } from '@/server/domain/views';

import { useShell } from '../shell-context';
import { brusselsIsoDay, money } from './format';
import { Field, FormDialog } from './form-dialog';

export interface StatsPageData {
  summary: Financial;
  monthly: {
    month: string;
    count: number;
    received: number;
    company: number;
    group: number;
    treated: number;
    undatedCount: number;
  };
  days: { label: string; amount: number }[];
  companyHistory: CompanyHistoryView | null;
}

const historyDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const countFormat = new Intl.NumberFormat('fr-FR');
const monthFormat = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Total depuis la reprise de l'entreprise (static/app.js, `companyHistoryPanel`). */
function CompanyHistoryPanel({ history }: { history: CompanyHistoryView }) {
  const values: [string, string][] = [
    ['Montant total', money(history.total.gross)],
    ['Part entreprise', money(history.total.company)],
    ['Part groupes', money(history.total.group)],
    ['Opérations', countFormat.format(history.total.operations)],
  ];
  return (
    <section className="panel company-history" aria-labelledby="company-history-title">
      <div className="panel-header">
        <div>
          <p className="eyebrow">DEPUIS LA REPRISE DE L’ENTREPRISE</p>
          <h2 id="company-history-title">Total de l’entreprise</h2>
          <p>
            Reprise du total au{' '}
            <time dateTime={history.asOf}>
              {historyDate.format(new Date(`${history.asOf}T12:00:00Z`))}
            </time>
          </p>
        </div>
        <span className="badge done">Total actualisé</span>
      </div>
      <dl className="company-history-values">
        {values.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="form-note">
        Le total repris inclut les dossiers déjà présents. Les nouvelles opérations confirmées
        s’ajoutent automatiquement.
      </p>
    </section>
  );
}

function CompanyHistoryForm({
  history,
  save,
  onClose,
}: {
  history: CompanyHistoryView | null;
  save: (input: CompanyHistoryInput) => Promise<{ ok: boolean; error?: string }>;
  onClose(): void;
}) {
  const { toast } = useShell();
  const router = useRouter();
  const [operationKey] = useState(() => `company-history:${crypto.randomUUID()}`);
  const [today] = useState(() => brusselsIsoDay(Date.now()));
  const reference = history?.total;
  return (
    <FormDialog
      title="Reprendre le total actuel"
      onClose={onClose}
      onSubmit={async (values) => {
        const result = await save({
          asOf: values.asOf ?? '',
          gross: values.gross ?? '',
          company: values.company ?? '',
          group: values.group ?? '',
          operations: values.operations ?? '',
          completed: values.completed === 'on',
          operationKey,
          expectedId: history?.id ?? null,
        });
        if (!result.ok) {
          toast(result.error ?? 'La reprise du total a échoué.');
          return false;
        }
        toast('Total de l’entreprise enregistré.');
        router.refresh();
        return true;
      }}
    >
      <p className="form-note">
        Indique le total de toute l’entreprise, y compris les dossiers déjà suivis. Il devient la
        valeur de départ pour les nouvelles opérations.
      </p>
      <Field
        label="Date de reprise du total"
        name="asOf"
        type="date"
        max={today}
        required
        defaultValue={history?.asOf ?? today}
      />
      <div className="company-history-form-grid">
        <Field
          label="Montant total ($)"
          name="gross"
          inputMode="numeric"
          required
          maxLength={24}
          defaultValue={reference?.gross ?? ''}
        />
        <Field
          label="Part entreprise ($)"
          name="company"
          inputMode="numeric"
          required
          maxLength={24}
          defaultValue={reference ? Math.round(reference.company) : ''}
        />
        <Field
          label="Part groupes ($)"
          name="group"
          inputMode="numeric"
          required
          maxLength={24}
          defaultValue={reference ? Math.round(reference.group) : ''}
        />
        <Field
          label="Nombre d’opérations"
          name="operations"
          inputMode="numeric"
          required
          maxLength={18}
          defaultValue={reference?.operations ?? ''}
        />
      </div>
      <p className="form-note">Montants en dollars entiers, sans décimales.</p>
      <label className="company-history-completion">
        <input
          name="completed"
          type="checkbox"
          required
          defaultChecked={Boolean(history?.completed && !history.additionalOperations)}
        />
        <span>Les opérations comprises dans ce total de départ sont terminées.</span>
      </label>
    </FormDialog>
  );
}

/** Statistiques (static/app.js, `statsPage` et `monthlyStatsPanel`). */
export function StatsPage({
  data,
  saveHistory,
}: {
  data: StatsPageData;
  saveHistory: (input: CompanyHistoryInput) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { viewer } = useShell();
  const [editing, setEditing] = useState(false);
  const { summary, monthly, days, companyHistory } = data;
  const max = Math.max(1, ...days.map((day) => day.amount));
  const monthLabel = monthFormat.format(new Date(`${monthly.month}-01T12:00:00Z`));
  const monthRows: [string, string][] = [
    ['Dossiers reçus', String(monthly.count)],
    ['Montant reçu', money(monthly.received)],
    ['Part entreprise estimée', money(monthly.company)],
    ['Part groupe estimée', money(monthly.group)],
    ['Blanchiment traité vérifié', money(monthly.treated)],
  ];
  const undated = monthly.undatedCount;

  return (
    <>
      {companyHistory ? <CompanyHistoryPanel history={companyHistory} /> : null}
      <div className="toolbar site-data-toolbar">
        <p>{companyHistory ? 'Dossiers suivis · ' : ''}Données du site</p>
        {viewer.supreme ? (
          <button
            className="button glass"
            type="button"
            data-action="company-history"
            onClick={() => setEditing(true)}
          >
            {companyHistory ? 'Reprendre le total actuel' : 'Reprendre le total'}
          </button>
        ) : null}
      </div>
      <div className="stats-top">
        <article className="panel">
          <span className="metric-label">Montant des dossiers suivis</span>
          <strong>{money(summary.gross)}</strong>
          <small>Tous les dossiers suivis non annulés, sur les périodes disponibles</small>
        </article>
        <article className="panel">
          <span className="metric-label">Blanchiment traité</span>
          <strong>{money(summary.treated)}</strong>
          <small>Montant traité selon les progressions connues des dossiers</small>
        </article>
      </div>
      <section className="panel month-summary" aria-labelledby="month-summary-title">
        <div className="panel-header">
          <div>
            <h2 id="month-summary-title">Ce mois-ci</h2>
            <p>
              <time dateTime={monthly.month}>{monthLabel}</time> · semaines commencées ce mois à
              Bruxelles
            </p>
          </div>
        </div>
        <dl className="month-summary-values">
          {monthRows.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="form-note">
          {undated
            ? `${undated} dossier${undated > 1 ? 's' : ''} sans date de réception exclu${undated > 1 ? 's' : ''}. `
            : ''}
          Parts estimées sur les montants reçus, pas sur les recettes encaissées.
        </p>
      </section>
      <div className="stats-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>L’activité du domaine</h2>
              <p>Montants reçus · 7 derniers jours à Bruxelles</p>
            </div>
            <span className="section-label">7 JOURS</span>
          </div>
          <div
            className="estate-chart"
            role="img"
            aria-label={days.map((day) => `${day.label} : ${money(day.amount)}`).join('; ')}
          >
            {days.map((day, index) => (
              <div className="chart-column" key={index}>
                <span>{money(day.amount)}</span>
                <div className="bar-track">
                  <i style={{ height: `${(day.amount / max) * 100}%` }} />
                </div>
                <small>{day.label}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Répartition des dossiers suivis</h2>
              <p>Parts estimées du montant affiché au-dessus · aucun encaissement confirmé</p>
            </div>
          </div>
          <div className="split-chart">
            <div
              className="split-donut"
              role="img"
              aria-label="Groupe 80 %, entreprise 15 %, perte 5 %"
            >
              <div>
                <strong>15 %</strong>
                <small>LE DOMAINE</small>
              </div>
            </div>
            <ul>
              <li>
                <i />
                Groupes <b>80 %</b>
                <span>{money(summary.group)}</span>
              </li>
              <li>
                <i />
                Entreprise <b>15 %</b>
                <span>{money(summary.company)}</span>
              </li>
              <li>
                <i />
                Perte <b>5 %</b>
                <span>{money(summary.loss)}</span>
              </li>
            </ul>
          </div>
        </section>
        <section className="estate-quote">
          <p className="eyebrow">DISCRÉTION · ORGANISATION · EFFICACITÉ</p>
          <blockquote>
            « Derrière chaque grand vin,
            <br />
            il y a une histoire. »
          </blockquote>
          <span>L’HÉRITAGE — LES AFFAIRES RESTENT EN FAMILLE</span>
        </section>
      </div>
      {editing ? (
        <CompanyHistoryForm
          history={companyHistory}
          save={saveHistory}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}
