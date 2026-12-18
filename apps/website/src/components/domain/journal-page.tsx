'use client';

import { useRef, useState, type FormEvent } from 'react';

import type { JournalEntry } from '@/server/journal';

import { when } from './format';
import { HISTORY_ACTION_LABELS } from './history-labels';
import { useQueryUpdate } from './use-query';

const OUTCOMES: Record<string, string> = {
  success: 'Réussi',
  failure: 'Échec',
  refused: 'Refusé',
  duplicate: 'Déjà enregistré',
};

/** Libellés du journal (static/journal.js), complétés pour les nouvelles opérations. */
const LABELS: Record<string, string> = {
  ...HISTORY_ACTION_LABELS,
  'add-sale': 'Dossier ajouté',
  'sale-detail': 'Dossier modifié',
  'cancel-sale': 'Dossier annulé',
  'confirm-sales-reset': 'Semaine archivée',
  recover: 'Lot récupéré',
  unrecover: 'Récupération annulée',
  'raffle-record': 'Tombola enregistrée',
  'vehicle-buy': 'Achat du véhicule modifié',
  'vehicle-pay': 'Paiement du véhicule modifié',
  'pay-all': 'Paiements confirmés',
  'reset-payments': 'Paiements réinitialisés',
  company_history_declared: 'Total de l’entreprise repris',
  navigation_order_changed: 'Ordre du menu modifié',
  permissions_changed: 'Permissions modifiées',
  access_matrix_changed: 'Accès modifiés',
  access_account_created: 'Accès individuel créé',
  access_account_permissions_changed: 'Permissions d’un accès modifiées',
  access_account_code_rotated: 'Code d’un accès renouvelé',
  access_account_deleted: 'Accès individuel supprimé',
  site_access_revoked: 'Accès révoqué',
  site_access_restored: 'Accès réactivé',
};

export interface JournalPageData {
  entries: JournalEntry[];
  nextBefore: string | null;
  filters: {
    q: string;
    actor: string;
    page: string;
    result: string;
    from: string;
    to: string;
    limit: number;
  };
  pages: { id: string; label: string }[];
}

type Detail = { id: string; kind: string; actorId: string | null; detail: unknown } | null;

const showValue = (value: unknown) =>
  value === undefined
    ? 'Valeur absente'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value, null, 2);

function EntryDetail({
  entry,
  load,
}: {
  entry: JournalEntry;
  load: (id: string) => Promise<Detail>;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'error' | { event: NonNullable<Detail> }>(
    'idle',
  );
  const started = useRef(false);
  const fetchDetail = async () => {
    setState('loading');
    try {
      const event = await load(entry.id);
      setState(event ? { event } : 'error');
    } catch {
      setState('error');
    }
  };
  return (
    <details
      className="journal-entry"
      data-entry-id={entry.id}
      onToggle={(event) => {
        if (event.currentTarget.open && !started.current) {
          started.current = true;
          void fetchDetail();
        }
      }}
    >
      <summary className="journal-summary">
        <time>{when(entry.at)}</time>
        <span>
          <strong>
            {entry.actorName || entry.actorId || 'Bot du domaine'} ·{' '}
            {(entry.action && LABELS[entry.action]) || LABELS[entry.kind] || 'Action du domaine'}
          </strong>
          {entry.record ? <small>{entry.record}</small> : null}
          {entry.error ? <small className="journal-reason">Pourquoi : {entry.error}</small> : null}
        </span>
        <span className="journal-outcome" data-result={entry.result}>
          {OUTCOMES[entry.result] ?? 'Réussi'}
        </span>
        <span className="journal-expand" aria-hidden="true">
          ＋
        </span>
      </summary>
      <div className="journal-detail">
        {state === 'idle' || state === 'loading' ? (
          <p className="form-note">
            {state === 'loading'
              ? 'Chargement des détails…'
              : 'Chargement des détails à l’ouverture.'}
          </p>
        ) : state === 'error' ? (
          <>
            <p className="form-note">Les détails n’ont pas pu être chargés.</p>
            <button className="button glass" type="button" onClick={() => void fetchDetail()}>
              Réessayer
            </button>
          </>
        ) : (
          <DetailBody entry={entry} event={state.event} />
        )}
      </div>
    </details>
  );
}

function DetailBody({ entry, event }: { entry: JournalEntry; event: NonNullable<Detail> }) {
  const detail = (event.detail ?? {}) as Record<string, unknown>;
  const hasValues = 'before' in detail || 'after' in detail;
  return (
    <>
      <dl className="journal-metadata">
        <div>
          <dt>Événement</dt>
          <dd>
            #{event.id} · {event.kind}
          </dd>
        </div>
        <div>
          <dt>Auteur enregistré</dt>
          <dd>{entry.actorName || event.actorId || 'Bot du domaine'}</dd>
        </div>
        {typeof detail.source === 'string' ? (
          <div>
            <dt>Origine</dt>
            <dd>{detail.source === 'discord' ? 'Discord' : 'Site'}</dd>
          </div>
        ) : null}
      </dl>
      {entry.error ? <p className="journal-reason">Pourquoi : {entry.error}</p> : null}
      {hasValues ? (
        <div className="journal-values">
          <div>
            <h4>Avant</h4>
            <pre tabIndex={0}>{showValue(detail.before)}</pre>
          </div>
          <div>
            <h4>Après</h4>
            <pre tabIndex={0}>{showValue(detail.after)}</pre>
          </div>
        </div>
      ) : (
        <p className="form-note">Cet événement ne contient pas de valeurs avant/après.</p>
      )}
      <details className="journal-technical">
        <summary>Toutes les informations enregistrées</summary>
        <pre tabIndex={0}>{JSON.stringify(detail, null, 2)}</pre>
      </details>
    </>
  );
}

/** Journal permanent (static/journal.js). */
export function JournalPage({
  data,
  loadEntry,
}: {
  data: JournalPageData;
  loadEntry: (id: string) => Promise<Detail>;
}) {
  const update = useQueryUpdate();
  const [previous, setPrevious] = useState<(string | null)[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const { filters } = data;

  const apply = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const values = new FormData(form.current!);
    const next: Record<string, string | null> = { before: null };
    for (const key of ['q', 'actor', 'page', 'result', 'from', 'to', 'limit']) {
      next[key] = String(values.get(key) ?? '').trim() || null;
    }
    if (next.limit === '10') next.limit = null;
    setPrevious([]);
    setCurrent(null);
    update(next);
  };
  const field = (label: string, name: 'q' | 'actor' | 'from' | 'to', type = 'text') => (
    <label className="field">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={filters[name]}
        key={`${name}:${filters[name]}`}
        {...(type === 'text' ? { maxLength: 100 } : {})}
      />
    </label>
  );

  return (
    <section className="panel journal-panel">
      <h2>Journal permanent</h2>
      <p className="form-note">
        Les actions du domaine, leur résultat et la raison d’un échec. Les événements techniques
        restent hors de cette vue.
      </p>
      <form id="journal-filters" className="journal-filters" ref={form} onSubmit={apply}>
        {field('Rechercher une personne ou une fiche', 'q')}
        {field('Identifiant de l’auteur', 'actor')}
        <label className="field">
          Espace
          <select name="page" defaultValue={filters.page} key={`page:${filters.page}`}>
            <option value="">Tous</option>
            {data.pages.map((page) => (
              <option key={page.id} value={page.id}>
                {page.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Résultat
          <select name="result" defaultValue={filters.result} key={`result:${filters.result}`}>
            <option value="">Tous</option>
            {Object.entries(OUTCOMES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {field('Du', 'from', 'date')}
        {field('Au', 'to', 'date')}
        <label className="field">
          Actions par page
          <select
            name="limit"
            defaultValue={String(filters.limit)}
            key={`limit:${filters.limit}`}
            onChange={() => apply()}
          >
            {[10, 20, 50].map((size) => (
              <option key={size} value={String(size)}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <div className="register-actions">
          <button className="button primary" type="submit">
            Filtrer →
          </button>
          <button
            className="button glass"
            id="journal-clear"
            type="button"
            onClick={() => {
              setPrevious([]);
              setCurrent(null);
              update({
                q: null,
                actor: null,
                page: null,
                result: null,
                from: null,
                to: null,
                limit: null,
                before: null,
              });
            }}
          >
            Effacer les filtres
          </button>
        </div>
      </form>
      <div className="journal-list">
        {data.entries.length ? (
          data.entries.map((entry) => <EntryDetail key={entry.id} entry={entry} load={loadEntry} />)
        ) : (
          <p className="empty">Aucune action ne correspond à ces filtres.</p>
        )}
      </div>
      <div className="list-pagination">
        <span>{data.entries.length} action(s) affichée(s) · du plus récent au plus ancien</span>
        <button
          className="button glass"
          id="journal-previous"
          type="button"
          disabled={!previous.length}
          onClick={() => {
            const back = previous.at(-1) ?? null;
            setPrevious(previous.slice(0, -1));
            setCurrent(back);
            update({ before: back });
          }}
        >
          Plus récents
        </button>
        <button
          className="button glass"
          id="journal-next"
          type="button"
          disabled={!data.nextBefore}
          onClick={() => {
            setPrevious([...previous, current]);
            setCurrent(data.nextBefore);
            update({ before: data.nextBefore });
          }}
        >
          Plus anciens
        </button>
      </div>
    </section>
  );
}
