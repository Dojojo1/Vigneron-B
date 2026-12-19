'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import type { StaffRules } from '@heritage/contracts';

import type { EmployeeInput, StaffResult } from '@/app/app/staff-actions';
import type {
  AccountingView,
  GradesView,
  QuotasView,
  RecruitmentView,
  StaffListView,
  WeekBounds,
} from '@/server/staff/views';

import { promotionList, promotionMessage } from '@/server/staff/promotion';
import { TAX_BRACKETS } from '@/server/staff/tax';

import { useShell } from '../shell-context';
import { Field, FormDialog } from './form-dialog';
import { useTabs } from './tabs';

/** Pages Employés, Quotas & grades, Recrutements et Comptabilité (ADR 0008). */

const number = new Intl.NumberFormat('fr-FR');
const money = (value: number) => `${number.format(value)} $`;
const day = new Intl.DateTimeFormat('fr-BE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Brussels',
});
const clock = new Intl.DateTimeFormat('fr-BE', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Brussels',
});
const hours = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
};
const frenchWeek = (key: string) => key.split('-').reverse().join('/');

export function WeekNav({
  week,
  page,
  tab,
}: {
  week: WeekBounds;
  page: string;
  tab?: string | undefined;
}) {
  // L'onglet ouvert suit le changement de semaine.
  const extra = tab ? `&tab=${tab}` : '';
  return (
    <nav className="toolbar staff-week" aria-label="Semaine">
      <Link className="button glass" href={`/app/${page}?week=${week.previous}${extra}`}>
        ← Semaine précédente
      </Link>
      <p>
        Semaine du <strong>{frenchWeek(week.key)}</strong>
      </p>
      {week.next ? (
        <Link className="button glass" href={`/app/${page}?week=${week.next}${extra}`}>
          Semaine suivante →
        </Link>
      ) : (
        <span className="button glass" aria-disabled="true">
          Semaine en cours
        </span>
      )}
    </nav>
  );
}

export function SourceLink({ url }: { url: string | null }) {
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      Voir le log ↗
    </a>
  ) : (
    '—'
  );
}

export function useSubmit() {
  const { toast } = useShell();
  const router = useRouter();
  return async (run: () => Promise<StaffResult>, success: string) => {
    const result = await run();
    if (!result.ok) {
      toast(result.error);
      return false;
    }
    toast(success);
    router.refresh();
    return true;
  };
}

// ── Employés ──────────────────────────────────────────────────────────────────────────────

type StaffRow = StaffListView['employees'][number];

export function StaffPage({
  data,
  save,
}: {
  data: StaffListView;
  save: (input: EmployeeInput) => Promise<StaffResult>;
}) {
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null);
  const submit = useSubmit();
  const [showLeft, setShowLeft] = useState(false);
  const active = data.employees.filter((employee) => employee.active);
  const leftCount = data.employees.length - active.length;
  const shown = showLeft ? data.employees : active;
  const unlinked = active.filter((employee) => !employee.discordId).length;
  const absent = active.filter((employee) => employee.discordId && employee.onServer === false);
  return (
    <>
      <section className="panel journal-panel">
        <p className="eyebrow">LE PERSONNEL</p>
        <h2>Employés</h2>
        <p className="form-note">
          {active.length} employé{active.length > 1 ? 's' : ''} en poste, tenus à jour par les logs
          du jeu (recrutements, services, ventes).
          {unlinked
            ? ` ${unlinked} sans compte Discord relié : leur grade ne peut pas être changé par vinbot.`
            : ''}
        </p>
        {absent.length ? (
          <div className="staff-alert" role="alert">
            <strong>Problème de compte Discord</strong>
            <p>
              {absent.map((employee) => employee.name).join(', ')} :{' '}
              {absent.length > 1 ? 'leur compte relié n’est' : 'son compte relié n’est'} pas sur le
              serveur. Soit la personne joue avec un autre compte Discord que celui du serveur, soit
              elle a quitté le serveur. Clique sur « Modifier » et colle l’ID de son compte du
              serveur (clic droit sur son nom dans Discord, « Copier l’identifiant »).
            </p>
          </div>
        ) : null}
        <div className="toolbar">
          <button className="button glass" type="button" onClick={() => setEditing('new')}>
            Ajouter un employé
          </button>
          {leftCount ? (
            <button
              className="button glass"
              type="button"
              aria-pressed={showLeft}
              onClick={() => setShowLeft((value) => !value)}
            >
              {showLeft ? 'Masquer les anciens' : `Voir les anciens (${leftCount})`}
            </button>
          ) : null}
        </div>
        {shown.length ? (
          <div className="table-wrap">
            <table className="history-table staff-table">
              <thead>
                <tr>
                  <th>Employé</th>
                  <th>Grade</th>
                  <th>Discord</th>
                  <th>Recruté par</th>
                  <th>Embauche</th>
                  <th>Dernier service</th>
                  <th>Semaine</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((employee) => (
                  <tr key={employee.gameId} className={employee.active ? undefined : 'staff-left'}>
                    <td>
                      <strong>{employee.name}</strong>
                      <br />
                      <small>ID {employee.gameId}</small>
                      {employee.active ? null : (
                        <>
                          {' '}
                          <span className="badge wait">
                            Parti{employee.leftAt ? ` le ${day.format(employee.leftAt)}` : ''}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      {employee.grade ?? '—'}
                      {employee.gameGrade ? (
                        <>
                          <br />
                          <small>En jeu : {employee.gameGrade}</small>
                        </>
                      ) : null}
                    </td>
                    <td>
                      {employee.discordId ? (
                        employee.onServer === false ? (
                          <span className="badge wait">Absent du serveur</span>
                        ) : (
                          <span className="badge done">Relié</span>
                        )
                      ) : (
                        <span className="badge wait">À relier</span>
                      )}
                      {employee.playerName ? (
                        <>
                          <br />
                          <small>{employee.playerName}</small>
                        </>
                      ) : null}
                    </td>
                    <td>{employee.recruitedBy ?? '—'}</td>
                    <td>{employee.hiredAt ? day.format(employee.hiredAt) : '—'}</td>
                    <td>{employee.lastService ? clock.format(employee.lastService) : 'Jamais'}</td>
                    <td>
                      {number.format(employee.bottles)} bout.
                      <br />
                      <small>{hours(employee.serviceMs)} de service</small>
                    </td>
                    <td>
                      <button
                        className="button glass"
                        type="button"
                        onClick={() => setEditing(employee)}
                      >
                        Modifier
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">
            Aucun employé pour le moment. Ils apparaissent dès que vinbot envoie les logs du jeu, ou
            ajoute-les à la main.
          </p>
        )}
      </section>
      {editing ? (
        <FormDialog
          title={editing === 'new' ? 'Ajouter un employé' : `Modifier ${editing.name}`}
          onClose={() => setEditing(null)}
          onSubmit={(values) =>
            submit(
              () =>
                save({
                  gameId: editing === 'new' ? (values.gameId ?? '') : editing.gameId,
                  name: values.name ?? '',
                  discordId: values.discordId ?? '',
                  gameGrade: values.gameGrade ?? '',
                  note: values.note ?? '',
                  active: values.active === 'on',
                  create: editing === 'new',
                }),
              'Employé enregistré.',
            )
          }
        >
          {editing === 'new' ? (
            <Field label="ID en jeu" name="gameId" inputMode="numeric" required maxLength={12} />
          ) : null}
          <Field
            label="Nom en jeu"
            name="name"
            required
            maxLength={100}
            defaultValue={editing === 'new' ? '' : editing.name}
          />
          <Field
            label="ID Discord (17 à 20 chiffres)"
            name="discordId"
            inputMode="numeric"
            maxLength={20}
            defaultValue={editing === 'new' ? '' : (editing.discordId ?? '')}
          />
          <Field
            label="Grade en jeu (remplacé par le prochain log de grade)"
            name="gameGrade"
            maxLength={60}
            defaultValue={editing === 'new' ? '' : (editing.gameGrade ?? '')}
          />
          <Field
            label="Note"
            name="note"
            maxLength={500}
            defaultValue={editing === 'new' ? '' : (editing.note ?? '')}
          />
          <label className="field checkbox-field">
            <input
              type="checkbox"
              name="active"
              defaultChecked={editing === 'new' ? true : editing.active}
            />
            Toujours dans l’entreprise
          </label>
        </FormDialog>
      ) : null}
    </>
  );
}

// ── Quotas & grades ───────────────────────────────────────────────────────────────────────

/** Montant de la fiche de compta : aligné à droite, atténué quand il vaut zéro. */
function SheetAmount({ value, empty }: { value: number; empty?: string }) {
  return <td className={value ? 'num' : 'num zero'}>{!value && empty ? empty : money(value)}</td>;
}

const STATUS = {
  done: { label: 'Quota fait', className: 'badge done' },
  missed: { label: 'Quota non fait', className: 'badge wait' },
  partial: { label: 'Quota à 85 % · prime 50 %', className: 'badge wait' },
  'no-service': { label: 'Pas de service', className: 'badge wait' },
  left: { label: 'Démission · 0 %', className: 'badge wait' },
  'new-hire': { label: 'Recrue jeudi ou après', className: 'badge done' },
} as const;

type QuotaRow = QuotasView['rows'][number];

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
  promoteAll: (input: { week: string; gameIds: string[]; message: string }) => Promise<StaffResult>;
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
        grade: row.nextGrade ?? '',
        emoji: row.promotion!.emoji,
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
                    {row.promotion?.emoji ? `${row.promotion.emoji} ` : ''}
                    {row.nextGrade}
                  </strong>
                </span>
              </label>
              {sent ? (
                <span className="badge done">{sent === 'done' ? 'Montée faite' : 'Envoyée'}</span>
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

export function QuotasPage({
  data,
  promote,
  promoteAll,
  cancelPromotion,
  canPromote,
}: {
  data: QuotasView;
  promote: (input: { week: string; gameId: string }) => Promise<StaffResult>;
  cancelPromotion: (input: { week: string; gameId: string }) => Promise<StaffResult>;
  promoteAll: (input: { week: string; gameIds: string[]; message: string }) => Promise<StaffResult>;
  /** Propriétaire, ou rôle autorisé par la case « Valider les montées de grade » du Conseil. */
  canPromote: boolean;
}) {
  const { viewer } = useShell();
  const submit = useSubmit();
  const [busy, setBusy] = useState<string | null>(null);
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
                {row.promotion?.sent ? (
                  <span className="staff-proposal-sent">
                    <span className="badge done">
                      {row.promotion.sent === 'done' ? 'Montée faite' : 'Montée envoyée'}
                    </span>
                    {canPromote ? (
                      <button
                        className="button glass"
                        type="button"
                        disabled={busy === row.gameId}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              `Annuler la montée de ${row.name} ? vinbot lui remet son grade « ${row.grade ?? '?'} » (rôles et ticket), sans annonce.`,
                            )
                          ) {
                            return;
                          }
                          setBusy(row.gameId);
                          await submit(
                            () => cancelPromotion({ week: data.week.key, gameId: row.gameId }),
                            'Montée annulée : vinbot remet l’ancien grade.',
                          );
                          setBusy(null);
                        }}
                      >
                        Annuler la montée
                      </button>
                    ) : null}
                  </span>
                ) : canPromote ? (
                  <button
                    className="button glass"
                    type="button"
                    disabled={!row.discordId || busy === row.gameId}
                    title={row.discordId ? undefined : 'Compte Discord à relier dans Employés'}
                    onClick={async () => {
                      setBusy(row.gameId);
                      await submit(
                        () => promote({ week: data.week.key, gameId: row.gameId }),
                        'Montée de grade envoyée à vinbot.',
                      );
                      setBusy(null);
                    }}
                  >
                    {row.discordId ? 'Monter de grade' : 'Compte Discord à relier'}
                  </button>
                ) : null}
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
          quota non exigé (pas d’averto), prime entière s’il s’est mis en service, sinon rien.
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
                  <td>{row.serviceTaken ? hours(row.serviceMs) : '—'}</td>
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

      {viewer.supreme ? (
        <div className="toolbar">
          <Link className="button glass" href="/app/grades">
            Réglages des grades et des primes
          </Link>
        </div>
      ) : null}
    </>
  );
}

type GradeRow = StaffRules['grades'][number];

const emptyGrade = (name = ''): GradeRow => ({
  name,
  roleId: null,
  minimum: 0,
  promoteAt: null,
  next: null,
  salary: 0,
  bonus: 0,
  perRecruit: 0,
  perBottle: 0,
  salesPercent: 0,
  ticketCategoryId: null,
  ticketEmoji: null,
});

let rowSeed = 0;
const keyed = (grade: GradeRow) => ({ key: ++rowSeed, grade });

const letters = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^\p{L}]/gu, '')
    .toLowerCase();

/**
 * Page Réglages des grades (propriétaire) : un bloc par grade, nommé comme en jeu, avec son quota,
 * sa prime, sa prime par recrutement et sa montée ; puis les réglages communs à tous les grades.
 */
export function GradesPage({
  data,
  save,
}: {
  data: GradesView;
  save: (rules: StaffRules) => Promise<StaffResult>;
}) {
  const submit = useSubmit();
  const { rules, roles, known, counts, categories } = data;
  // Clé stable par ligne : déplacer un grade garde ce qui a déjà été tapé.
  const [rows, setRows] = useState(() =>
    (rules.grades.length ? rules.grades : known.map((name) => emptyGrade(name))).map(keyed),
  );
  const grades = rows.map((row) => row.grade);
  const move = (index: number, offset: number) => {
    const target = index + offset;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setRows(next);
  };
  const [busy, setBusy] = useState(false);
  const held = (name: string) =>
    counts
      .filter((row) => name && letters(row.name) === letters(name))
      .reduce((total, row) => total + row.count, 0);
  const numberOf = (value: FormDataEntryValue | null) =>
    Number(String(value ?? '').replace(/[\s.$]/g, '')) || 0;
  const optional = (value: FormDataEntryValue | null) =>
    String(value ?? '').trim() ? numberOf(value) : null;
  const text = (value: FormDataEntryValue | null) => String(value ?? '').trim();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    const next: StaffRules = {
      grades: grades
        .map((grade, i) => ({
          name: text(values.get(`name-${i}`)) || grade.name,
          roleId: text(values.get(`role-${i}`)) || null,
          minimum: numberOf(values.get(`minimum-${i}`)),
          promoteAt: optional(values.get(`promote-${i}`)),
          next: text(values.get(`next-${i}`)) || null,
          salary: numberOf(values.get(`salary-${i}`)),
          bonus: numberOf(values.get(`bonus-${i}`)),
          perRecruit: numberOf(values.get(`recruit-${i}`)),
          perBottle: numberOf(values.get(`bottle-${i}`)),
          salesPercent: Math.min(
            100,
            Number(text(values.get(`sales-${i}`)).replace(',', '.')) || 0,
          ),
          ticketCategoryId: text(values.get(`ticketCategory-${i}`)) || null,
          ticketEmoji: text(values.get(`ticketEmoji-${i}`)).slice(0, 16) || null,
        }))
        .filter((grade) => grade.name),
      promotionChannelId: text(values.get('promotionChannelId')) || null,
      departures: {
        roleIds: [
          ...new Set([0, 1, 2].map((n) => text(values.get(`departureRole-${n}`))).filter(Boolean)),
        ],
        fallbackChannelId: text(values.get('fallbackChannelId')) || null,
        archiveCategoryId: text(values.get('archiveCategoryId')) || null,
        recapChannelId: text(values.get('recapChannelId')) || null,
        stripRoles: values.get('stripRoles') === 'on',
        keepRoleIds: [
          ...new Set([0, 1].map((n) => text(values.get(`keepRole-${n}`))).filter(Boolean)),
        ],
        alertRoleIds: [
          ...new Set([0, 1].map((n) => text(values.get(`alertRole-${n}`))).filter(Boolean)),
        ],
      },
      sortedCategoryIds: values.getAll('sortedCategory').map(String),
    };
    setBusy(true);
    try {
      await submit(() => save(next), 'Réglages enregistrés.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="staff-grades" onSubmit={onSubmit}>
      <section className="panel journal-panel">
        <div className="staff-sheet-head">
          <div>
            <p className="eyebrow">LES GRADES</p>
            <h2>Un bloc par grade</h2>
          </div>
          <Link className="button glass" href="/app/quotas">
            Retour aux quotas
          </Link>
        </div>
        <p className="form-note">
          Du plus haut au plus bas grade (flèches pour déplacer). Le nom doit être celui du grade en
          jeu (accents, majuscules et emojis ignorés). Prime de la semaine ={' '}
          <strong>prime fixe</strong> + <strong>par bouteille</strong> × bouteilles vendues +{' '}
          <strong>par recrutement</strong> × recrues + <strong>% des factures</strong> de la colonne
          « Factures » de la fiche du jeu collée en Comptabilité. Entière si le minimum est atteint,{' '}
          <strong>moitié à partir de 85 %</strong>, rien en dessous. <strong>Palier</strong> et{' '}
          <strong>grade suivant</strong> : montée proposée (vide : aucune). Le{' '}
          <strong>rôle Discord</strong>, la <strong>catégorie</strong> et l’
          <strong>emoji du ticket</strong> servent aux montées de grade : vinbot donne le rôle,
          range le ticket perso dans la catégorie et met l’emoji devant son nom (« auto » : celui de
          la catégorie, du rôle ou du grade).
        </p>
        <datalist id="staff-known-grades">
          {[...new Set([...known, ...grades.map((grade) => grade.name)])].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className="staff-grade-list">
          {rows.map(({ key, grade }, i) => {
            const count = held(grade.name);
            return (
              <fieldset className="staff-grade-row" key={key}>
                <legend>
                  {grade.name || 'Nouveau grade'}
                  <span>
                    {count} employé{count > 1 ? 's' : ''}
                  </span>
                </legend>
                <Field
                  label="Grade en jeu"
                  name={`name-${i}`}
                  list="staff-known-grades"
                  required
                  maxLength={60}
                  defaultValue={grade.name}
                />
                <label className="field">
                  Rôle Discord
                  <select name={`role-${i}`} defaultValue={grade.roleId ?? ''}>
                    <option value="">Aucun</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Catégorie du ticket
                  <select name={`ticketCategory-${i}`} defaultValue={grade.ticketCategoryId ?? ''}>
                    <option value="">Le ticket reste en place</option>
                    {grade.ticketCategoryId &&
                    !categories.some((c) => c.id === grade.ticketCategoryId) ? (
                      <option value={grade.ticketCategoryId}>{grade.ticketCategoryId}</option>
                    ) : null}
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="Emoji du ticket"
                  name={`ticketEmoji-${i}`}
                  maxLength={16}
                  placeholder="auto"
                  defaultValue={grade.ticketEmoji ?? ''}
                />
                <Field
                  label="Minimum (bout.)"
                  name={`minimum-${i}`}
                  inputMode="numeric"
                  defaultValue={grade.minimum}
                />
                <Field
                  label="Par bouteille ($)"
                  name={`bottle-${i}`}
                  inputMode="numeric"
                  defaultValue={grade.perBottle}
                />
                <Field
                  label="% des factures"
                  name={`sales-${i}`}
                  inputMode="decimal"
                  defaultValue={grade.salesPercent}
                />
                <Field
                  label="Salaire fixe ($)"
                  name={`salary-${i}`}
                  inputMode="numeric"
                  defaultValue={grade.salary}
                />
                <Field
                  label="Prime fixe ($)"
                  name={`bonus-${i}`}
                  inputMode="numeric"
                  defaultValue={grade.bonus}
                />
                <Field
                  label="Par recrutement ($)"
                  name={`recruit-${i}`}
                  inputMode="numeric"
                  defaultValue={grade.perRecruit}
                />
                <Field
                  label="Palier (bout.)"
                  name={`promote-${i}`}
                  inputMode="numeric"
                  defaultValue={grade.promoteAt ?? ''}
                />
                <Field
                  label="Grade suivant"
                  name={`next-${i}`}
                  list="staff-known-grades"
                  maxLength={60}
                  defaultValue={grade.next ?? ''}
                />
                <div className="staff-grade-tools">
                  <button
                    className="button glass"
                    type="button"
                    aria-label={`Monter le grade ${grade.name || i + 1}`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="button glass"
                    type="button"
                    aria-label={`Descendre le grade ${grade.name || i + 1}`}
                    disabled={i === rows.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    className="button glass"
                    type="button"
                    aria-label={`Retirer le grade ${grade.name || i + 1}`}
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                  >
                    Retirer
                  </button>
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="toolbar">
          <button
            className="button glass"
            type="button"
            onClick={() => setRows([...rows, keyed(emptyGrade())])}
          >
            Ajouter un grade
          </button>
        </div>
      </section>

      <section className="panel journal-panel">
        <p className="eyebrow">LES ANNONCES</p>
        <h2>Montées de grade</h2>
        <div className="staff-grade-common">
          <Field
            label="ID du salon d’annonce des grades (serveur de l’entreprise)"
            name="promotionChannelId"
            inputMode="numeric"
            maxLength={20}
            defaultValue={rules.promotionChannelId ?? ''}
          />
        </div>
      </section>

      <section className="panel journal-panel">
        <p className="eyebrow">LES TICKETS PERSO</p>
        <h2>Départs et rangement</h2>
        <p className="form-note">
          Quand un employé quitte l’entreprise (log du jeu) ou le serveur Discord, vinbot le signale
          dans son ticket perso (salon à son nom, par exemple « 🧺┆albert-dupont ») en mentionnant
          les rôles choisis, lui retire ses rôles (sauf ceux gardés), poste une fiche récap (nom, ID
          en jeu, téléphone, RIB, pièces relus dans le ticket) dans le salon des fiches, puis
          déplace le ticket dans la catégorie des départs. Ticket introuvable : message dans le
          salon de secours.
        </p>
        <div className="staff-grade-common">
          {[0, 1, 2].map((n) => (
            <label className="field" key={n}>
              Rôle mentionné {n + 1}
              <select name={`departureRole-${n}`} defaultValue={rules.departures.roleIds[n] ?? ''}>
                <option value="">Aucun</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <Field
            label="ID du salon de secours (ticket introuvable)"
            name="fallbackChannelId"
            inputMode="numeric"
            maxLength={20}
            defaultValue={rules.departures.fallbackChannelId ?? ''}
          />
          <Field
            label="ID du salon des fiches de départ"
            name="recapChannelId"
            inputMode="numeric"
            maxLength={20}
            defaultValue={rules.departures.recapChannelId ?? ''}
          />
          <label className="field">
            Catégorie des tickets après un départ
            <select
              name="archiveCategoryId"
              defaultValue={rules.departures.archiveCategoryId ?? ''}
            >
              <option value="">Le ticket reste en place</option>
              {rules.departures.archiveCategoryId &&
              !categories.some((c) => c.id === rules.departures.archiveCategoryId) ? (
                <option value={rules.departures.archiveCategoryId}>
                  {rules.departures.archiveCategoryId}
                </option>
              ) : null}
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="checkbox-field staff-strip">
          <input type="checkbox" name="stripRoles" defaultChecked={rules.departures.stripRoles} />
          Retirer ses rôles Discord au partant, sauf les rôles gardés ci-dessous
        </label>
        <div className="staff-grade-common">
          {[0, 1].map((n) => (
            <label className="field" key={n}>
              Rôle gardé {n + 1}
              <select name={`keepRole-${n}`} defaultValue={rules.departures.keepRoleIds[n] ?? ''}>
                <option value="">Aucun</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <h3 className="staff-subtitle">Problème de compte Discord</h3>
        <p className="form-note">
          Quand le compte Discord d’un employé (lu dans les logs du jeu) n’est pas sur le serveur,
          vinbot le signale dans son ticket perso en mentionnant ces rôles.
        </p>
        <div className="staff-grade-common">
          {[0, 1].map((n) => (
            <label className="field" key={n}>
              Rôle prévenu {n + 1}
              <select name={`alertRole-${n}`} defaultValue={rules.departures.alertRoleIds[n] ?? ''}>
                <option value="">Aucun</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <h3 className="staff-subtitle">Catégories rangées par ordre alphabétique</h3>
        {categories.length ? (
          <div className="staff-category-list">
            {categories.map((category) => (
              <label className="checkbox-field" key={category.id}>
                <input
                  type="checkbox"
                  name="sortedCategory"
                  value={category.id}
                  defaultChecked={rules.sortedCategoryIds.includes(category.id)}
                />
                {category.name}
              </label>
            ))}
          </div>
        ) : (
          <p className="form-note">
            La liste des catégories arrive au prochain démarrage de vinbot.
          </p>
        )}
      </section>

      <div className="staff-grades-save">
        <button
          className="button primary"
          type="submit"
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? 'Enregistrement…' : 'Enregistrer les réglages'}
        </button>
      </div>
    </form>
  );
}

// ── Recrutements ──────────────────────────────────────────────────────────────────────────

export function RecruitmentPage({ data }: { data: RecruitmentView }) {
  return (
    <>
      <WeekNav week={data.week} page="recruitment" />
      <section className="panel journal-panel">
        <p className="eyebrow">LES RECRUTEURS</p>
        <h2>Qui a recruté</h2>
        {data.recruiters.length ? (
          <div className="table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Recruteur</th>
                  <th>Cette semaine</th>
                  <th>Au total</th>
                  <th>Toujours en poste</th>
                </tr>
              </thead>
              <tbody>
                {data.recruiters.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td>{row.week}</td>
                    <td>{row.total}</td>
                    <td>{row.stayed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Aucun recrutement reçu pour le moment.</p>
        )}
      </section>
      <section className="panel journal-panel">
        <p className="eyebrow">LE REGISTRE</p>
        <h2>Recrutements</h2>
        {data.hires.length ? (
          <div className="table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Recrue</th>
                  <th>Recruteur</th>
                  <th>En poste</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {data.hires.map((hire) => (
                  <tr key={hire.id}>
                    <td>{clock.format(hire.at)}</td>
                    <td>{hire.recruit}</td>
                    <td>{hire.recruiter}</td>
                    <td>
                      {hire.stillHere ? (
                        <span className="badge done">Oui</span>
                      ) : (
                        <span className="badge wait">Non</span>
                      )}
                    </td>
                    <td>
                      <SourceLink url={hire.sourceUrl} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Aucune embauche enregistrée cette semaine.</p>
        )}
      </section>
    </>
  );
}

// ── Comptabilité ──────────────────────────────────────────────────────────────────────────

type AccountingTab =
  'sheet' | 'payouts' | 'dot' | 'bonuses' | 'salaries' | 'transfers' | 'invoices' | 'check';

/** Une partie de la Comptabilité à la fois, au lieu d'une longue page. */
const ACCOUNTING_TABS: { id: AccountingTab; label: string }[] = [
  { id: 'sheet', label: 'Fiche de compta' },
  { id: 'payouts', label: 'À verser' },
  { id: 'dot', label: 'Barème DOT' },
  { id: 'bonuses', label: 'Primes' },
  { id: 'salaries', label: 'Paie versée' },
  { id: 'transfers', label: 'Transferts' },
  { id: 'invoices', label: 'Factures' },
  { id: 'check', label: 'À vérifier' },
];

export function AccountingPage({
  data,
  adjust,
  saveSheet,
  setPaid,
}: {
  data: AccountingView;
  adjust: (input: {
    week: string;
    gameId: string;
    amount: string;
    note: string;
  }) => Promise<StaffResult>;
  saveSheet: (input: { week: string; text: string }) => Promise<StaffResult>;
  setPaid: (input: { week: string; key: string; paid: boolean }) => Promise<StaffResult>;
}) {
  const submit = useSubmit();
  const { toast } = useShell();
  // Cases « Versé » : cochées tout de suite, enregistrées ensuite ; un refus les remet comme avant.
  const [paid, setPaidKeys] = useState(() => new Set(data.sheet.paid));
  const [seenPaid, setSeenPaid] = useState(data.sheet.paid);
  if (seenPaid !== data.sheet.paid) {
    // Nouvelles données du serveur (autre onglet, autre PC) : elles font foi.
    setSeenPaid(data.sheet.paid);
    setPaidKeys(new Set(data.sheet.paid));
  }
  const togglePaid = async (key: string, value: boolean) => {
    const before = new Set(paid);
    const next = new Set(paid);
    if (value) next.add(key);
    else next.delete(key);
    setPaidKeys(next);
    const result = await setPaid({ week: data.week.key, key, paid: value }).catch(() => null);
    if (!result?.ok) {
      setPaidKeys(before);
      toast(result && !result.ok ? result.error : 'Case « Versé » non enregistrée.');
    }
  };
  const copyValue = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(done);
    } catch {
      toast('Copie refusée par le navigateur.');
    }
  };
  const toPay = data.sheet.lines.filter((line) => line.pay > 0);
  const paidCount = toPay.filter((line) => paid.has(line.key)).length;
  const leftToPay = toPay
    .filter((line) => !paid.has(line.key))
    .reduce((sum, line) => sum + line.pay, 0);
  const [editing, setEditing] = useState<AccountingView['bonuses'][number] | null>(null);
  const [pasting, setPasting] = useState(false);
  const counts: Record<AccountingTab, number> = {
    sheet: data.sheet.lines.length,
    payouts: toPay.length,
    dot: 0,
    bonuses: data.bonuses.length,
    salaries: data.salaries.length,
    transfers: data.transfers.length,
    invoices: data.invoices.length,
    check: data.toCheck.length,
  };
  const { tab, panel, list, kept } = useTabs(
    'accounting',
    ACCOUNTING_TABS.filter((item) => item.id !== 'check' || data.toCheck.length).map((item) => ({
      ...item,
      ...(item.id === 'dot' ? {} : { count: counts[item.id] }),
    })),
  );
  const copySheet = async () => {
    try {
      await navigator.clipboard.writeText(data.sheet.text);
      toast('Fiche copiée : colle-la dans le tableur.');
    } catch {
      toast('Copie refusée par le navigateur.');
    }
  };
  const { totals } = data;
  const cards: [string, string][] = [
    [
      'Ventes de vin (société)',
      `${money(totals.wineCompany)} · ${number.format(totals.bottles)} bout.`,
    ],
    ['Factures des vendeurs', money(totals.invoices)],
    ['Transferts sortants', money(totals.transfers)],
    ['Salaires et primes versés', money(totals.salaries)],
    ['Primes calculées', money(totals.bonuses)],
    ['Dernier solde connu', totals.balance === null ? '—' : money(totals.balance)],
  ];
  return (
    <>
      <WeekNav week={data.week} page="accounting" tab={kept} />
      <section className="panel">
        <p className="eyebrow">LA SEMAINE EN CHIFFRES</p>
        <dl className="staff-totals">
          {cards.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {list('Parties de la comptabilité')}

      {tab === 'sheet' ? (
        <section className="panel journal-panel" {...panel('sheet')}>
          <div className="staff-sheet-head">
            <div>
              <p className="eyebrow">LA FICHE DU JEU</p>
              <h2>Fiche de compta</h2>
            </div>
            <div className="staff-sheet-actions">
              <button className="button glass" type="button" onClick={() => setPasting(true)}>
                {data.sheet.savedAt ? 'Remplacer la fiche' : 'Coller la fiche du jeu'}
              </button>
              <button className="button primary" type="button" onClick={copySheet}>
                Tout copier
              </button>
            </div>
          </div>
          <p className="staff-sheet-progress">
            Semaine {data.week.number}
            {data.sheet.savedAt ? '' : ' · fiche du jeu pas encore collée'}
          </p>
          {data.sheet.lines.length ? (
            <div className="table-wrap">
              <table className="history-table staff-sheet">
                <thead>
                  <tr>
                    <th>Nom · rang</th>
                    <th className="num">Factures</th>
                    <th className="num">Runs</th>
                    <th className="num">Ventes</th>
                    <th className="num">Total entreprise</th>
                    <th className="num">Part employé</th>
                    <th className="num">{'Salaires ¼\u00a0h'}</th>
                    <th>Quota</th>
                    <th className="num">Salaire</th>
                    <th className="num">Prime</th>
                    <th className="num">{'À\u00a0verser'}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sheet.lines.map((line, index) => (
                    <tr key={`${line.gameId ?? line.name}-${index}`}>
                      <td>
                        <span className="staff-sheet-name">{line.name}</span>
                        <span className="staff-sheet-rank">{line.rank || '—'}</span>
                        {line.added ? <span className="badge wait">absent de la fiche</span> : null}
                      </td>
                      <SheetAmount value={line.invoices} />
                      <SheetAmount value={line.runs} />
                      <SheetAmount value={line.sales} />
                      <SheetAmount value={line.company} />
                      <SheetAmount value={line.share} />
                      <SheetAmount value={line.salaries} />
                      <td>
                        {line.status ? (
                          <span className={STATUS[line.status].className}>
                            {STATUS[line.status].label}
                          </span>
                        ) : (
                          <span className="badge wait">inconnu du site</span>
                        )}
                      </td>
                      <SheetAmount value={line.salary} empty="—" />
                      <td className={line.prime || line.adjustment ? 'num' : 'num zero'}>
                        {money(line.prime)}
                        {line.adjustment ? (
                          <small className="staff-sheet-fix">
                            correction {line.adjustment > 0 ? '+' : ''}
                            {money(line.adjustment)}
                          </small>
                        ) : null}
                      </td>
                      <td
                        className={
                          line.pay ? 'num staff-sheet-total' : 'num staff-sheet-total zero'
                        }
                      >
                        <strong>{money(line.pay)}</strong>
                        {paid.has(line.key) ? (
                          <small className="staff-sheet-fix">versé</small>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Aucun employé cette semaine.</p>
          )}
        </section>
      ) : null}

      {tab === 'payouts' ? (
        <section className="panel journal-panel" {...panel('payouts')}>
          <p className="eyebrow">LES VERSEMENTS</p>
          <h2>À verser</h2>
          <p className="form-note">
            Clique sur un nom ou sur un montant pour le copier, colle-le dans le jeu, puis coche la
            case une fois payé. Seuls ceux qui ont quelque chose à recevoir (salaire + prime) sont
            listés.
          </p>
          {toPay.length ? (
            <>
              <p className="staff-sheet-progress" role="status">
                {paidCount} sur {toPay.length} versé{paidCount > 1 ? 's' : ''}
                {leftToPay ? ` · reste ${money(leftToPay)} à verser` : ' · tout est versé'}
              </p>
              <table className="staff-payouts">
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th className="num">À verser</th>
                    <th>Versé</th>
                  </tr>
                </thead>
                <tbody>
                  {toPay.map((line) => {
                    const done = paid.has(line.key);
                    return (
                      <tr key={line.key} className={done ? 'staff-payout-done' : undefined}>
                        <td>
                          <button
                            type="button"
                            title="Copier le nom"
                            onClick={() => void copyValue(line.name, `Nom copié : ${line.name}`)}
                          >
                            {line.name}
                          </button>
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            title="Copier le montant"
                            onClick={() =>
                              void copyValue(String(line.pay), `Montant copié : ${money(line.pay)}`)
                            }
                          >
                            {money(line.pay)}
                          </button>
                        </td>
                        <td className="staff-payout-check">
                          <input
                            type="checkbox"
                            aria-label={`${line.name} versé`}
                            checked={done}
                            onChange={(event) => void togglePaid(line.key, event.target.checked)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          ) : (
            <p className="empty">
              Personne à payer : règle les salaires dans Réglages des grades ou colle la fiche du
              jeu.
            </p>
          )}
        </section>
      ) : null}

      {tab === 'dot' ? (
        <section className="panel journal-panel" {...panel('dot')}>
          <p className="eyebrow">BARÈME DOT 2026 · LS NORD</p>
          <h2>Salaire et prime du Patron et du Co-Patron</h2>
          <table className="dot-calc">
            <tbody>
              <tr>
                <th>CA des employés (fiche du jeu)</th>
                <td>{money(data.profit.employeeRevenue)}</td>
              </tr>
              <tr>
                <th>+ Factures & encaissements (Déclaration)</th>
                <td>{money(data.profit.income)}</td>
              </tr>
              <tr className="dot-sum">
                <th>= CA brut</th>
                <td>{money(data.profit.revenue)}</td>
              </tr>
              <tr>
                <th>Dépenses déductibles (Déclaration, à la part de leur catégorie)</th>
                <td>{money(data.profit.expenses)}</td>
              </tr>
              <tr>
                <th>+ Salaires fixes, direction comprise (sans les primes)</th>
                <td>{money(data.profit.salaries)}</td>
              </tr>
              <tr className="dot-sum">
                <th>= Total déductible{data.profit.capped ? ' (plafonné à 2 000 000 $)' : ''}</th>
                <td>{money(data.profit.deductible)}</td>
              </tr>
              <tr className="dot-result">
                <th>Bénéfice de la semaine (CA brut − déductible)</th>
                <td>{money(data.profit.profit)}</td>
              </tr>
              <tr className="dot-result">
                <th>Patron : salaire + prime</th>
                <td>
                  {money(data.profit.leaderSalaries.patron)} + {money(data.profit.primes.patron)}
                </td>
              </tr>
              <tr className="dot-result">
                <th>Co-Patron : salaire + prime</th>
                <td>
                  {money(data.profit.leaderSalaries.copatron)} +{' '}
                  {money(data.profit.primes.copatron)}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="form-note">
            Le salaire du Patron et du Co-Patron est lui-même déduit : le site retient la tranche la
            plus haute qui tient une fois ces salaires déduits. Calcul fait avec la fiche du jeu et
            la Déclaration collées pour la semaine. Ta tranche est surlignée ci-dessous.
          </p>
          <div className="table-wrap">
            <table className="history-table dot-brackets">
              <thead>
                <tr>
                  <th>Bénéfice de la semaine</th>
                  <th className="num">Taux</th>
                  <th className="num">Salaire max employé</th>
                  <th className="num">Salaire max patron</th>
                  <th className="num">Prime max employé</th>
                  <th className="num">Prime max patron</th>
                </tr>
              </thead>
              <tbody>
                {TAX_BRACKETS.map((row) => (
                  <tr
                    key={row.from}
                    className={data.profit.bracket?.from === row.from ? 'dot-current' : undefined}
                  >
                    <td>
                      {money(row.from)} → {money(row.to)}
                    </td>
                    <td className="num">{row.rate} %</td>
                    <td className="num">{money(row.salaryEmployee)}</td>
                    <td className="num">{money(row.salaryBoss)}</td>
                    <td className="num">{money(row.primeEmployee)}</td>
                    <td className="num">{money(row.primeBoss)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === 'bonuses' ? (
        <section className="panel journal-panel" {...panel('bonuses')}>
          <p className="eyebrow">LES PRIMES</p>
          <h2>Primes des employés</h2>
          {data.bonuses.length ? (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Employé</th>
                    <th>Bouteilles</th>
                    <th>Recrutements</th>
                    <th>Factures</th>
                    <th>Calculée</th>
                    <th>Correction</th>
                    <th>À verser</th>
                    <th>Déjà versé</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.bonuses.map((row) => (
                    <tr key={row.gameId}>
                      <td>
                        {row.name}{' '}
                        <span className={STATUS[row.status].className}>
                          {STATUS[row.status].label}
                        </span>
                      </td>
                      <td>{number.format(row.bottles)}</td>
                      <td>{row.recruits}</td>
                      <td>{money(row.invoiceTotal)}</td>
                      <td>{money(row.computed)}</td>
                      <td>{row.adjustment ? money(row.adjustment) : '—'}</td>
                      <td>
                        <strong>{money(row.total)}</strong>
                      </td>
                      <td>{row.paid ? money(row.paid) : '—'}</td>
                      <td>
                        <button
                          className="button glass"
                          type="button"
                          onClick={() => setEditing(row)}
                        >
                          Corriger
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Aucune prime cette semaine.</p>
          )}
        </section>
      ) : null}

      {tab === 'salaries' ? (
        <section className="panel journal-panel" {...panel('salaries')}>
          <p className="eyebrow">LA PAIE</p>
          <h2>Salaires et primes versés</h2>
          {data.salaries.length ? (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Versé par</th>
                    <th>À</th>
                    <th>Montant</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salaries.map((row) => (
                    <tr key={row.id}>
                      <td>{clock.format(row.at)}</td>
                      <td>{row.by}</td>
                      <td>{row.to}</td>
                      <td>{money(row.amount)}</td>
                      <td>
                        <SourceLink url={row.sourceUrl} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Aucun salaire versé cette semaine.</p>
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
                    <th>Montant</th>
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
                      <td>{money(row.amount)}</td>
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
                    <th>Montant</th>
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
                      <td>{money(row.amount)}</td>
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

      {pasting ? (
        <FormDialog
          title="Coller la fiche du jeu"
          submitLabel="Enregistrer la fiche"
          onClose={() => setPasting(false)}
          onSubmit={(values) =>
            submit(
              () => saveSheet({ week: data.week.key, text: values.sheet ?? '' }),
              values.sheet?.trim() ? 'Fiche enregistrée.' : 'Fiche effacée.',
            )
          }
        >
          <label className="field staff-sheet-input">
            Fiche de la semaine du {frenchWeek(data.week.key)}
            <textarea
              name="sheet"
              rows={10}
              spellCheck={false}
              placeholder="Copie tout le tableau du jeu (avec la ligne Nom, Rang…) et colle-le ici."
            />
          </label>
          <p className="form-note">
            Les heures de service sont ignorées. Laisse vide puis enregistre pour effacer la fiche.
          </p>
        </FormDialog>
      ) : null}

      {editing ? (
        <FormDialog
          title={`Prime de ${editing.name}`}
          onClose={() => setEditing(null)}
          onSubmit={(values) =>
            submit(
              () =>
                adjust({
                  week: data.week.key,
                  gameId: editing.gameId,
                  amount: values.amount ?? '0',
                  note: values.note ?? '',
                }),
              'Prime corrigée.',
            )
          }
        >
          <p className="form-note">
            Prime calculée : {money(editing.computed)}. La correction s’ajoute (ou se retire avec un
            montant négatif). 0 efface la correction.
          </p>
          <Field
            label="Correction ($)"
            name="amount"
            inputMode="numeric"
            required
            defaultValue={editing.adjustment}
          />
          <Field label="Raison" name="note" maxLength={200} />
        </FormDialog>
      ) : null}
    </>
  );
}
