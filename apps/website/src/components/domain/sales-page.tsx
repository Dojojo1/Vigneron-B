'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { RULES } from '@/server/domain/rules';
import type { CoffreCheckView, Pagination, SaleView } from '@/server/domain/views';
import type { SaleChoices } from '@heritage/contracts';

import { useShell } from '../shell-context';
import { brusselsWeek, money, shortDate, splitAmounts } from './format';
import { Field, FormDialog, OperationActor } from './form-dialog';
import { ListPagination } from './pagination';
import { useDomainAction } from './use-domain-action';
import { useQueryUpdate, useSearchField } from './use-query';

const ACTIVE_MS = RULES.activeDays * 86_400_000;

interface SalesArchive {
  name: string;
  year: number | null;
  week: number | null;
  sequence: number;
  closedAt: number | null;
}

interface ArchiveRow {
  row: number;
  amount: number | null;
  receivedDate: string;
  returnedDate: string;
  group: string;
  employee: string;
  giver: string;
  receiver: string;
  status: string;
}

export type SalesPageData = {
  scope: string;
  refs: Record<string, string>;
  salesArchives: SalesArchive[];
  importedArchives: { id: string; name: string; count: number }[];
  coffreCheck: CoffreCheckView;
  pagination: Pagination;
  scopeCount: number;
  /** Personnes et groupes des menus, communs au site et au bot. */
  choices: SaleChoices;
} & (
  | {
      kind: 'sales';
      sales: SaleView[];
      totals: { gross: number; company: number; group: number; loss: number };
    }
  | {
      kind: 'sheet';
      sheet: { id: string; name: string; count: number };
      archiveRows: ArchiveRow[];
      totals: { gross: number; company: number; group: number; loss: number } | null;
      archiveIncomplete: boolean;
    }
);

const percentOf = (sale: SaleView) =>
  sale.amount > 0 ? Math.floor((Math.min(sale.amount, sale.treated) * 100) / sale.amount) : 0;
const expired = (sale: SaleView, now: number) => now - sale.created >= ACTIVE_MS;
const contactText = (sale: SaleView) =>
  `Donneur : ${sale.giver || 'Non renseigné'} · Date reçue : ${sale.receivedDate || 'Non renseignée'}`;

function Badge({ sale }: { sale: SaleView }) {
  const percent = percentOf(sale);
  if (sale.status === 'cancelled') return <span className="badge wait">Annulé</span>;
  if (sale.status === 'finished') return <span className="badge done">Terminé</span>;
  if (percent === 100) return <span className="badge recovery">En attente de récupération</span>;
  return (
    <span className={percent ? 'badge' : 'badge wait'}>
      {sale.manualStatus === 'progress' || percent ? 'En cours' : 'En attente'}
    </span>
  );
}

const archiveLabel = (archive: SalesArchive | undefined) =>
  archive?.year && archive.week
    ? `s${String(archive.week).padStart(2, '0')} · ${archive.year}${archive.sequence > 1 ? ` · clôture ${archive.sequence}` : ''}`
    : (archive?.name ?? '');

type SaleForm =
  { mode: 'add-sale' } | { mode: 'sale-detail' | 'finish-sale'; sale: SaleView } | null;

/** Gestion Blanchiments (static/app.js, `salesPage`). */
export function SalesPage({ data, now }: { data: SalesPageData; now: number }) {
  const run = useDomainAction();
  const { toast, viewer } = useShell();
  const update = useQueryUpdate();
  const [search, setSearch] = useSearchField();
  const [form, setForm] = useState<SaleForm>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const resetDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = resetDialog.current;
    if (!dialog) return;
    if (resetOpen && !dialog.open) dialog.showModal();
    if (!resetOpen && dialog.open) dialog.close();
  }, [resetOpen]);

  const act = async (action: string, sale: SaleView | null) => {
    if (['cancel-sale'].includes(action) && !confirm('Confirmer cette modification ?')) return;
    setBusy(`${action}:${sale?.id ?? ''}`);
    try {
      const ok = await run('sales', action, sale?.id ?? null);
      if (ok && action === 'confirm-sales-reset') setResetOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const copy = async (sale: SaleView) => {
    try {
      await navigator.clipboard.writeText(contactText(sale));
      toast('Donneur et date reçue copiés.');
    } catch {
      toast('Sélectionne les informations du dossier puis utilise Ctrl + C.');
    }
  };

  const issueOf = (sale: SaleView) =>
    data.coffreCheck?.status === 'mismatch'
      ? data.coffreCheck.tracked.find((row) => row.id === sale.id)
      : undefined;

  const imported = new Set(data.importedArchives.map((archive) => archive.name.toLowerCase()));
  const options: [string, string][] = [
    ['current', 'En cours'],
    ['open', 'Tous les dossiers ouverts'],
    ['all', 'Tous les dossiers du suivi'],
    ...[...data.salesArchives]
      .reverse()
      .filter((archive) => !imported.has(archive.name.toLowerCase()))
      .map((archive): [string, string] => [archive.name, `Archive ${archiveLabel(archive)}`]),
    ...data.importedArchives.map((archive): [string, string] => [
      `sheet:${archive.id}`,
      `Archive du document · ${archive.name}`,
    ]),
  ];
  const selectedScope = data.kind === 'sheet' ? `sheet:${data.sheet.id}` : data.scope;
  const archive = data.salesArchives.find((item) => item.name === data.scope);
  const current = brusselsWeek(now);
  const title =
    data.kind === 'sheet'
      ? `Archive ${data.sheet.name}`
      : data.scope === 'current'
        ? `En cours · s${String(current.week).padStart(2, '0')} · ${current.year}`
        : data.scope === 'open'
          ? 'Tous les dossiers ouverts'
          : data.scope === 'all'
            ? 'Tous les dossiers'
            : `Archive ${archiveLabel(archive)}`;
  const totals = data.totals;
  const check = data.coffreCheck;
  const issues =
    check?.status === 'mismatch' && data.kind === 'sales'
      ? check.tracked.filter((row) => row.issue)
      : [];

  const saleForm = form?.mode === 'add-sale' || form?.mode === 'sale-detail' ? form : null;
  const sale = form && form.mode !== 'add-sale' ? form.sale : null;
  const { employees, groups: listed } = data.choices;
  const groups = sale && !listed.includes(sale.group) ? [sale.group, ...listed] : listed;

  return (
    <>
      <div className="toolbar">
        <button
          className="button primary"
          type="button"
          data-action="add-sale"
          onClick={() => setForm({ mode: 'add-sale' })}
        >
          ＋ Ajouter du sale
        </button>
        <button
          className="button glass"
          type="button"
          data-action="archive-sales"
          onClick={() => setResetOpen(true)}
        >
          Reset semaine
        </button>
        <input
          id="sale-search"
          type="search"
          placeholder="Rechercher un groupe, un employé…"
          aria-label="Rechercher les sales"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {issues.length ? (
        <section className="panel coffre-check coffre-alert" role="alert">
          <h2>Écart à vérifier</h2>
          {issues.map((row) => (
            <p className="coffre-issue-detail" key={row.id}>
              Dossier #{data.refs[row.id] ?? row.id} : {money(row.issue?.unexplained)} de
              progression sans récupération admissible selon l’ordre du bot.
            </p>
          ))}
          <p>
            Les deux dossiers totalisent {money(check?.treatedDelta)} traités pour{' '}
            {money(check?.recoveredAmount)} de machines lancées depuis le point de départ et
            récupérées.
          </p>
          <Link href="/app/logs">Voir les logs du coffre →</Link>
        </section>
      ) : null}
      <section className="sales-week-panel" aria-label="Suivi de la semaine">
        <div className="sales-week-heading">
          <div>
            <p className="eyebrow">GESTION DU SALE</p>
            <h2>{title}</h2>
            <p>
              {data.scopeCount} dossier(s)
              {data.scope === 'current' && data.kind === 'sales'
                ? ' · les dossiers encore actifs restent visibles jusqu’à leur clôture'
                : ''}
              {archive?.closedAt ? ` · archivée le ${shortDate(archive.closedAt)}` : ''}
            </p>
          </div>
          <label className="field">
            Afficher
            <select
              id="sales-week"
              value={selectedScope}
              onChange={(event) => update({ scope: event.target.value, offset: null })}
            >
              {options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <dl className="sales-week-totals">
          <div>
            <dt>Somme à blanchir</dt>
            <dd>{money(totals?.gross)}</dd>
          </div>
          <div>
            <dt>Entreprise · 15 %</dt>
            <dd>{money(totals?.company)}</dd>
          </div>
          <div>
            <dt>Groupes · 80 %</dt>
            <dd>{money(totals?.group)}</dd>
          </div>
          <div>
            <dt>Perte · 5 %</dt>
            <dd>{money(totals?.loss)}</dd>
          </div>
        </dl>
        <p className="sales-reset-note" role="status">
          {data.kind === 'sheet'
            ? `Archive du document en consultation. Ces opérations sont déjà comprises dans le total de départ.${data.archiveIncomplete ? ' Certains montants restent à vérifier.' : ''}`
            : 'Les opérations du site et du bot Discord sont enregistrées au même endroit.'}
        </p>
      </section>
      <section className="night-dossiers sales-dossiers">
        <div className="night-section-heading">
          <h2>
            {data.kind === 'sheet' ? 'Opérations retrouvées' : 'Dossiers du domaine'} <span />
          </h2>
          <span className="section-label">
            {data.kind === 'sheet'
              ? 'ARCHIVES EN CONSULTATION'
              : 'Clique sur un dossier pour le gérer'}
          </span>
        </div>
        <div className="night-dossier-list sales-list" id="sale-results">
          {data.kind === 'sheet' ? (
            data.archiveRows.length ? (
              data.archiveRows.map((row) => (
                <details className="night-dossier sale-record cut-frame" key={row.row}>
                  <summary className="cut-inner">
                    <span className="night-dossier-photo dossier-photo-0" aria-hidden="true" />
                    <span className="night-dossier-id">Ligne {row.row}</span>
                    <span className="night-dossier-name">
                      <span className="sale-group-name">{row.group || 'Groupe non renseigné'}</span>
                      <span className="sale-row-caption">
                        {row.employee || 'Employé non renseigné'} ·{' '}
                        {row.receivedDate || 'Date non renseignée'}
                      </span>
                    </span>
                    <span className="night-dossier-amount">
                      <strong>{money(row.amount)}</strong>
                      <span>Montant du document</span>
                    </span>
                    <span className="badge">Archive</span>
                    <span className="sale-chevron" aria-hidden="true">
                      ›
                    </span>
                  </summary>
                  <div className="sale-record-details">
                    <p className="sale-metadata">
                      Statut du document : {row.status || 'Non renseigné'}
                      <br />
                      Donneur : {row.giver || 'Non renseigné'}
                      <br />
                      Restitution : {row.returnedDate || 'Non renseignée'} ·{' '}
                      {row.receiver || 'Non renseigné'}
                    </p>
                    <p className="form-note">Historique conservé en consultation.</p>
                  </div>
                </details>
              ))
            ) : (
              <p className="empty">Aucune opération dans cette archive ou pour cette recherche.</p>
            )
          ) : data.sales.length ? (
            data.sales.map((item, index) => {
              const percent = percentOf(item);
              const split = splitAmounts(item.amount);
              const isExpired = expired(item, now);
              const editable = item.status !== 'cancelled' && !isExpired;
              const issue = issueOf(item);
              const isBusy = (action: string) => busy === `${action}:${item.id}`;
              return (
                <details
                  key={item.id}
                  className={`night-dossier sale-record cut-frame ${issue?.issue ? 'coffre-alert ' : ''}${item.status === 'cancelled' ? 'cancelled' : ''}`}
                >
                  <summary className="cut-inner">
                    <span
                      className={`night-dossier-photo dossier-photo-${index % 3}`}
                      aria-hidden="true"
                    />
                    <span className="night-dossier-id">#{item.ref}</span>
                    <span className="night-dossier-name">
                      <span className="sale-group-name">{item.group}</span>
                      <span className="sale-row-caption">
                        {item.employee} · {percent} % traité
                      </span>
                      {item.status !== 'cancelled' ? (
                        <span
                          className="sale-row-progress progress"
                          role="progressbar"
                          aria-label={`Progression du dossier ${item.group}`}
                          aria-valuenow={percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <i style={{ width: `${percent}%` }} />
                        </span>
                      ) : null}
                      <span className="sale-row-contact">
                        <span className="sale-contact-text">{contactText(item)}</span>
                        <button
                          type="button"
                          className="sale-copy"
                          data-action="copy-sale-contact"
                          aria-label={`Copier le donneur et la date reçue du dossier ${item.ref}`}
                          onClick={(event) => {
                            event.preventDefault();
                            void copy(item);
                          }}
                        >
                          Copier
                        </button>
                      </span>
                    </span>
                    <span className="night-dossier-amount">
                      <strong>{money(item.amount)}</strong>
                      <span>À blanchir</span>
                    </span>
                    <Badge sale={item} />
                    {issue?.issue ? (
                      <span className="badge coffre-issue-badge">
                        Écart : {money(issue.issue.unexplained)}
                      </span>
                    ) : null}
                    <span className="sale-chevron" aria-hidden="true">
                      ›
                    </span>
                  </summary>
                  <div className="sale-record-details">
                    <div className="sale-detail-grid">
                      <div>
                        <small>MONTANT TRAITÉ</small>
                        <strong>{money(item.treated)}</strong>
                        <span>{money(Math.max(0, item.amount - item.treated))} restants</span>
                      </div>
                      <div>
                        <small>ENTREPRISE · 15 %</small>
                        <strong>{money(split.company)}</strong>
                      </div>
                      <div>
                        <small>GROUPE · 80 %</small>
                        <strong>{money(split.group)}</strong>
                      </div>
                      <div>
                        <small>PERTE · 5 %</small>
                        <strong>{money(split.loss)}</strong>
                      </div>
                    </div>
                    {issue?.issue ? (
                      <p className="coffre-issue-detail">
                        <strong>Écart à vérifier sur ce dossier.</strong> Progression enregistrée :{' '}
                        {money(issue.delta)}. Machines récupérées encore disponibles selon l’ordre
                        du bot : {money(issue.issue.available)}. Différence :{' '}
                        {money(issue.issue.unexplained)}.
                      </p>
                    ) : null}
                    <p className="sale-metadata">
                      Donneur : {item.giver || 'Non renseigné'} · Date reçue :{' '}
                      {item.receivedDate || 'Non renseignée'}
                      {item.receiver ? (
                        <>
                          <br />
                          Restitution : {item.receiver} · {item.returnedDate}
                        </>
                      ) : null}
                      {item.archive ? (
                        <>
                          <br />
                          Archive du {item.archive}
                        </>
                      ) : null}
                      {isExpired ? (
                        <>
                          <br />
                          Actions expirées après 365 jours.
                        </>
                      ) : null}
                    </p>
                    <div className="finish-actions">
                      {!isExpired ? (
                        <button
                          type="button"
                          data-action="sale-detail"
                          onClick={() => setForm({ mode: 'sale-detail', sale: item })}
                        >
                          {editable ? 'Modifier le dossier' : 'Voir le dossier'}
                        </button>
                      ) : null}
                      {editable ? (
                        <>
                          <button
                            type="button"
                            data-action="finish-sale"
                            onClick={() => setForm({ mode: 'finish-sale', sale: item })}
                          >
                            Terminer / restituer
                          </button>
                          {(['sale-waiting', 'sale-progress', 'cancel-sale'] as const).map(
                            (action) => (
                              <button
                                key={action}
                                type="button"
                                className={action === 'cancel-sale' ? 'danger' : undefined}
                                data-action={action}
                                disabled={Boolean(busy)}
                                aria-busy={isBusy(action) || undefined}
                                onClick={() => void act(action, item)}
                              >
                                {isBusy(action)
                                  ? 'Envoi…'
                                  : action === 'sale-waiting'
                                    ? 'En attente'
                                    : action === 'sale-progress'
                                      ? 'En cours'
                                      : 'Annuler'}
                              </button>
                            ),
                          )}
                        </>
                      ) : null}
                    </div>
                  </div>
                </details>
              );
            })
          ) : (
            <p className="empty">
              {search
                ? 'Aucun dossier ne correspond à cette recherche.'
                : 'Aucun dossier dans cette vue. Les anciens dossiers restent accessibles dans les archives et « Tous les dossiers ouverts ».'}
            </p>
          )}
        </div>
        <ListPagination page={data.pagination} />
        <Link className="night-stat-link" href="/app/stats">
          Répartition : entreprise 15 % · groupes 80 % · perte 5 % <span>↗</span>
        </Link>
      </section>

      <dialog
        id="sales-reset-dialog"
        ref={resetDialog}
        aria-labelledby="sales-reset-title"
        onClose={() => setResetOpen(false)}
      >
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">GESTION DU SALE</p>
            <h2 id="sales-reset-title">Clôturer la semaine ?</h2>
          </div>
        </div>
        <p className="form-note">
          Les dossiers de « En cours » seront archivés, puis cette vue sera vide. Les anciens
          dossiers et leurs progressions restent conservés.
        </p>
        <div className="sales-reset-actions">
          <button
            className="button glass"
            type="button"
            id="cancel-sales-reset"
            onClick={() => setResetOpen(false)}
          >
            Annuler
          </button>
          <button
            className="button primary"
            type="button"
            data-action="confirm-sales-reset"
            disabled={Boolean(busy)}
            aria-busy={busy === 'confirm-sales-reset:' || undefined}
            onClick={() => void act('confirm-sales-reset', null)}
          >
            {busy === 'confirm-sales-reset:' ? 'Envoi…' : 'Confirmer le reset'}
          </button>
        </div>
      </dialog>

      {saleForm ? (
        <FormDialog
          title={sale ? `Dossier #${sale.ref}` : 'Une nouvelle affaire.'}
          readOnly={sale?.status === 'cancelled'}
          onClose={() => setForm(null)}
          onSubmit={(values) => run('sales', saleForm.mode, sale?.id ?? null, values)}
        >
          <OperationActor
            creator={
              sale ? { name: sale.employee, mine: sale.employeeId === viewer.id } : undefined
            }
          />
          <label className="field">
            Groupe
            <select name="group" defaultValue={sale?.group ?? groups[0]}>
              {groups.map((group) => (
                <option key={group}>{group}</option>
              ))}
            </select>
          </label>
          <Field
            label="ID du joueur qui donne"
            name="giver"
            defaultValue={sale?.giver ?? ''}
            inputMode="numeric"
            maxLength={20}
            required
          />
          <Field
            label="Date reçue · vide = aujourd’hui"
            name="receivedDate"
            defaultValue={sale?.receivedDate ?? ''}
            placeholder="JJ/MM ou JJ/MM/AAAA"
            maxLength={10}
            required={Boolean(sale)}
          />
          <Field
            label="Somme à blanchir ($)"
            name="amount"
            defaultValue={sale?.amount ?? ''}
            inputMode="numeric"
            maxLength={20}
            placeholder={sale ? 'Montant obligatoire' : 'Vide = 5 000 000 $'}
            required={Boolean(sale)}
          />
        </FormDialog>
      ) : null}
      {form?.mode === 'finish-sale' ? (
        <FormDialog
          title="Terminer le sale."
          onClose={() => setForm(null)}
          onSubmit={(values) => run('sales', 'finish-sale', form.sale.id, values)}
        >
          <p className="demo-notice">
            {form.sale.group} · {money(form.sale.amount)}. La restitution est une confirmation
            manuelle, distincte de la progression automatique.
          </p>
          <label className="field">
            Qui récupère le sale ?
            <select name="receiver" defaultValue={employees[0]?.label}>
              {employees.map(({ label, gameId }) => (
                <option key={label} value={label}>
                  {label} · {gameId}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Date rendu · vide = aujourd’hui"
            name="returnedDate"
            placeholder="JJ/MM ou JJ/MM/AAAA"
            maxLength={10}
          />
        </FormDialog>
      ) : null}
    </>
  );
}
