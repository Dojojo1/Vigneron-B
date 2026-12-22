'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { StaffResult } from '@/app/app/staff-actions';
import { promotionList, promotionMessage } from '@/server/staff/promotion';
import type { QuotasView } from '@/server/staff/views';

import { useShell } from '../shell-context';
import { FormDialog } from './form-dialog';
import { clock, hours, number, STATUS, useSubmit, WeekNav } from './staff-common';

/** Page Quotas & grades : montées de grade (ADR 0008, 0012) et quota de la semaine. */

type QuotaRow = QuotasView['rows'][number];
type RowAction = (input: { week: string; gameId: string }) => Promise<StaffResult>;
type PromoteAll = (input: {
  week: string;
  gameIds: string[];
  message: string;
}) => Promise<StaffResult>;

const SENT = { pending: 'Montée envoyée', done: 'Montée faite' } as const;

/**
 * Montée groupée : les promus cochés (tous ceux prêts par défaut), le message de l'annonce avec
 * {promotions} à la place de la liste, et l'aperçu tel qu'il partira sur Discord.
 */
function PromoteAllDialog({
  data,
  rows,
  promoteAll,
  onClose,
}: {
  data: QuotasView;
  rows: QuotaRow[];
  promoteAll: PromoteAll;
  onClose(): void;
}) {
  const submit = useSubmit();
  const ready = (row: QuotaRow) => !row.promotion?.problem && !row.promotion?.sent;
  const [picked, setPicked] = useState(() => new Set(rows.filter(ready).map((row) => row.gameId)));
  const [message, setMessage] = useState(data.promotionMessage);
  const chosen = rows.filter((row) => picked.has(row.gameId));
  const preview = promotionMessage(
    message,
    promotionList(
      chosen.map((row) => ({
        name: row.name,
        discordId: row.discordId ?? '',
        order: row.promotion!.order,
        grade: row.promotion!.target.name,
        emoji: row.promotion!.target.emoji,
      })),
      (person) => `@${person.name}`,
    ),
  );
  return (
    <FormDialog
      title="Monter de grade"
      className="promote-all-dialog"
      eyebrow="LES MONTÉES DE GRADE · TOUT D’UN COUP"
      submitLabel={`Monter ${chosen.length} personne${chosen.length > 1 ? 's' : ''} et annoncer`}
      note={
        data.rules.promotionChannelId
          ? 'vinbot change les rôles, range chaque ticket perso dans la catégorie du grade, met le bon emoji devant son nom, puis poste l’annonce.'
          : 'Indique d’abord l’ID du salon d’annonce des grades dans « Réglages des grades ».'
      }
      onClose={onClose}
      onSubmit={() =>
        chosen.length
          ? submit(
              () => promoteAll({ week: data.week.key, gameIds: [...picked], message }),
              'Montées et annonce envoyées à vinbot.',
            )
          : Promise.resolve(false)
      }
    >
      <ul className="promote-all-list">
        {rows.map((row) => {
          const blocked = row.promotion?.problem ?? null;
          const sent = row.promotion?.sent;
          return (
            <li key={row.gameId}>
              <label className="promote-all-pick">
                <input
                  type="checkbox"
                  checked={picked.has(row.gameId)}
                  disabled={Boolean(blocked || sent)}
                  onChange={(event) => {
                    const next = new Set(picked);
                    if (event.target.checked) next.add(row.gameId);
                    else next.delete(row.gameId);
                    setPicked(next);
                  }}
                />
                <span>
                  <strong>{row.name}</strong> : {row.grade ?? '?'} →{' '}
                  <strong>
                    {row.promotion?.target.emoji ? `${row.promotion.target.emoji} ` : ''}
                    {row.nextGrade}
                  </strong>
                </span>
              </label>
              {sent ? (
                <span className="badge done">{SENT[sent.status]}</span>
              ) : blocked ? (
                <span className="badge wait">{blocked}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="promote-all-field">
        <label htmlFor="promote-all-message">
          Message de l’annonce : <code>{'{promotions}'}</code> = la liste des promus. Gardé pour la
          prochaine fois.
        </label>
        <textarea
          id="promote-all-message"
          className="promote-all-message"
          rows={10}
          maxLength={6000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      <p className="promote-all-preview-label">Aperçu sur Discord</p>
      <pre className="promote-all-preview">{preview}</pre>
    </FormDialog>
  );
}

/**
 * Bouton d'une proposition : « Monter de grade », ou une fois envoyée son état et « Annuler la
 * montée » (vinbot remet l'ancien grade).
 */
function ProposalActions({
  row,
  week,
  canPromote,
  promote,
  cancel,
}: {
  row: QuotaRow;
  week: string;
  canPromote: boolean;
  promote: RowAction;
  cancel: RowAction;
}) {
  const submit = useSubmit();
  const [busy, setBusy] = useState(false);
  const sent = row.promotion?.sent;
  const run = async (action: RowAction, success: string) => {
    setBusy(true);
    await submit(() => action({ week, gameId: row.gameId }), success);
    setBusy(false);
  };
  if (sent) {
    return (
      <span className="staff-proposal-sent">
        <span className="badge done">{SENT[sent.status]}</span>
        {canPromote ? (
          <button
            className="button glass"
            type="button"
            disabled={busy}
            onClick={() => {
              const question = `Annuler la montée de ${row.name} ? vinbot lui remet son grade « ${row.grade ?? '?'} » (rôles et ticket), sans annonce.`;
              if (window.confirm(question)) {
                void run(cancel, 'Montée annulée : vinbot remet l’ancien grade.');
              }
            }}
          >
            Annuler la montée
          </button>
        ) : null}
      </span>
    );
  }
  if (!canPromote) return null;
  return (
    <button
      className="button glass"
      type="button"
      disabled={!row.discordId || busy}
      title={row.discordId ? undefined : 'Compte Discord à relier dans Employés'}
      onClick={() => void run(promote, 'Montée de grade envoyée à vinbot.')}
    >
      {row.discordId ? 'Monter de grade' : 'Compte Discord à relier'}
    </button>
  );
}

export function QuotasPage({
  data,
  promote,
  promoteAll,
  cancelPromotion,
  canPromote,
}: {
  data: QuotasView;
  promote: RowAction;
  cancelPromotion: RowAction;
  promoteAll: PromoteAll;
  /** Propriétaire, ou rôle autorisé par la case « Valider les montées de grade » du Conseil. */
  canPromote: boolean;
}) {
  const { viewer } = useShell();
  const missed = data.rows.filter((row) => row.status !== 'done' && row.status !== 'new-hire');
  const proposals = data.rows.filter((row) => row.promotion !== null);
  const [promotingAll, setPromotingAll] = useState(false);
  return (
    <>
      <WeekNav week={data.week} page="quotas" />
      {data.rules.grades.length ? null : (
        <section className="panel">
          <p className="empty">
            Aucun grade réglé : indique les grades et leurs quotas avec « Réglages des grades ».
          </p>
        </section>
      )}
      <section className="panel journal-panel">
        <div className="staff-sheet-head">
          <div>
            <p className="eyebrow">LES MONTÉES DE GRADE</p>
            <h2>Paliers atteints</h2>
          </div>
          {canPromote && proposals.length ? (
            <button className="button primary" type="button" onClick={() => setPromotingAll(true)}>
              Tout monter de grade
            </button>
          ) : null}
        </div>
        {proposals.length ? (
          <ul className="staff-proposals">
            {proposals.map((row) => (
              <li key={row.gameId}>
                <span>
                  <strong>{row.name}</strong> : {row.grade ?? '?'} →{' '}
                  <strong>{row.nextGrade}</strong>
                  {' · '}
                  {number.format(row.bottles)} bouteilles
                </span>
                <ProposalActions
                  row={row}
                  week={data.week.key}
                  canPromote={canPromote}
                  promote={promote}
                  cancel={cancelPromotion}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Personne n’a atteint le palier du grade suivant cette semaine.</p>
        )}
        {promotingAll ? (
          <PromoteAllDialog
            data={data}
            rows={proposals}
            promoteAll={promoteAll}
            onClose={() => setPromotingAll(false)}
          />
        ) : null}
        {data.failedPromotions.length ? (
          <div className="staff-errors" role="alert">
            {data.failedPromotions.map((item) => (
              <p key={item.id}>
                ⚠️ {item.employee} → {item.toGrade} ({clock.format(item.at)}) : {item.error}
              </p>
            ))}
          </div>
        ) : null}
      </section>

      <section className="panel journal-panel">
        <p className="eyebrow">LE QUOTA DE LA SEMAINE</p>
        <h2>Employés</h2>
        <p className="form-note">
          {missed.length} employé{missed.length > 1 ? 's' : ''} sans quota fait. Sans prise de
          service dans la semaine, le quota est compté comme non fait. Recruté le jeudi ou après :
          quota non exigé (pas d’averto), prime entière s’il s’est mis en service, sinon rien. Sous
          le minimum d’heures de son grade, pas de salaire fixe (les recrutements restent payés).
        </p>
        <div className="table-wrap">
          <table className="history-table staff-table">
            <thead>
              <tr>
                <th>Employé</th>
                <th>Grade</th>
                <th>Bouteilles</th>
                <th>Minimum</th>
                <th>Service</th>
                <th>Recrutements</th>
                <th>État</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.gameId}>
                  <td>{row.name}</td>
                  <td>{row.grade ?? '—'}</td>
                  <td>{number.format(row.bottles)}</td>
                  <td>{number.format(row.minimum)}</td>
                  <td>
                    {row.serviceTaken ? hours(row.serviceMs) : '—'}
                    {row.minHours ? (
                      <small
                        className={
                          row.salaryEarned ? 'staff-sheet-fix' : 'staff-sheet-fix carry-out'
                        }
                      >
                        {' '}
                        / {hours(row.minHours * 3_600_000)}
                        {row.salaryEarned ? '' : ' · pas de salaire'}
                      </small>
                    ) : null}
                  </td>
                  <td>{row.recruits}</td>
                  <td>
                    <span className={STATUS[row.status].className}>{STATUS[row.status].label}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.orphanSales.length ? (
          <p className="form-note">
            Ventes sans employé reconnu (nom à corriger dans Employés) :{' '}
            {data.orphanSales
              .map((sale) => `${sale.name} (${number.format(sale.bottles)})`)
              .join(', ')}
            .
          </p>
        ) : null}
      </section>

      {viewer.pages.includes('grades') ? (
        <div className="toolbar">
          <Link className="button glass" href="/app/grades">
            Réglages des grades et des primes
          </Link>
        </div>
      ) : null}
    </>
  );
}
