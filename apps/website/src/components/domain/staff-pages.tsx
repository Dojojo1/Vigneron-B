'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent, type KeyboardEvent } from 'react';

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

import { useShell } from '../shell-context';
import { Field, FormDialog } from './form-dialog';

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

function WeekNav({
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

function SourceLink({ url }: { url: string | null }) {
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      Voir le log ↗
    </a>
  ) : (
    '—'
  );
}

function useSubmit() {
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

const STATUS = {
  done: { label: 'Quota fait', className: 'badge done' },
  missed: { label: 'Quota non fait', className: 'badge wait' },
  partial: { label: 'Quota à 85 % · prime 50 %', className: 'badge wait' },
  'no-service': { label: 'Pas de service', className: 'badge wait' },
  left: { label: 'Démission · 0 %', className: 'badge wait' },
} as const;

export function QuotasPage({
  data,
  promote,
  canPromote,
}: {
  data: QuotasView;
  promote: (input: { week: string; gameId: string }) => Promise<StaffResult>;
  /** Propriétaire, ou rôle autorisé par la case « Valider les montées de grade » du Conseil. */
  canPromote: boolean;
}) {
  const { viewer } = useShell();
  const submit = useSubmit();
  const [busy, setBusy] = useState<string | null>(null);
  const missed = data.rows.filter((row) => row.status !== 'done');
  const proposals = data.rows.filter((row) => row.promoteTo !== null);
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
        <p className="eyebrow">LES MONTÉES DE GRADE</p>
        <h2>Paliers atteints</h2>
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
                {canPromote ? (
                  <button
                    className="button primary"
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
          service dans la semaine, le quota est compté comme non fait.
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
  bonus: 0,
  perRecruit: 0,
  perBottle: 0,
  salesPercent: 0,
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
          bonus: numberOf(values.get(`bonus-${i}`)),
          perRecruit: numberOf(values.get(`recruit-${i}`)),
          perBottle: numberOf(values.get(`bottle-${i}`)),
          salesPercent: Math.min(
            100,
            Number(text(values.get(`sales-${i}`)).replace(',', '.')) || 0,
          ),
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
          <strong>rôle Discord</strong> ne sert qu’aux montées de grade.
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
        ) : null}
      </section>
    </>
  );
}

// ── Comptabilité ──────────────────────────────────────────────────────────────────────────

type AccountingTab = 'sheet' | 'bonuses' | 'salaries' | 'transfers' | 'invoices' | 'check';

/** Une partie de la Comptabilité à la fois, au lieu d'une longue page. */
const ACCOUNTING_TABS: { id: AccountingTab; label: string }[] = [
  { id: 'sheet', label: 'Fiche de compta' },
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
}: {
  data: AccountingView;
  adjust: (input: {
    week: string;
    gameId: string;
    amount: string;
    note: string;
  }) => Promise<StaffResult>;
  saveSheet: (input: { week: string; text: string }) => Promise<StaffResult>;
}) {
  const submit = useSubmit();
  const { toast } = useShell();
  const [editing, setEditing] = useState<AccountingView['bonuses'][number] | null>(null);
  const [pasting, setPasting] = useState(false);
  const params = useSearchParams();
  const tabs = ACCOUNTING_TABS.filter((item) => item.id !== 'check' || data.toCheck.length);
  const asked = params.get('tab');
  const [chosen, setTab] = useState<AccountingTab>(
    tabs.find((item) => item.id === asked)?.id ?? 'sheet',
  );
  // « À vérifier » peut disparaître pendant une mise à jour en direct : retour à la fiche.
  const tab = tabs.some((item) => item.id === chosen) ? chosen : 'sheet';
  const counts: Record<AccountingTab, number> = {
    sheet: data.sheet.lines.length,
    bonuses: data.bonuses.length,
    salaries: data.salaries.length,
    transfers: data.transfers.length,
    invoices: data.invoices.length,
    check: data.toCheck.length,
  };
  // Onglet gardé dans l'adresse sans recharger la page : retour, rechargement et lien partagé.
  const open = (next: AccountingTab) => {
    setTab(next);
    const query = new URLSearchParams(window.location.search);
    if (next === 'sheet') query.delete('tab');
    else query.set('tab', next);
    const text = query.toString();
    window.history.replaceState(null, '', text ? `?${text}` : window.location.pathname);
  };
  // Flèches gauche/droite, Début et Fin entre les onglets (motif ARIA des onglets).
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.findIndex((item) => item.id === tab);
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    open(tabs[target]!.id);
    document.getElementById(`accounting-tab-${tabs[target]!.id}`)?.focus();
  };
  const panel = (id: AccountingTab) => ({
    id: `accounting-panel-${id}`,
    role: 'tabpanel',
    'aria-labelledby': `accounting-tab-${id}`,
    tabIndex: 0,
  });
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
      <WeekNav week={data.week} page="accounting" tab={tab === 'sheet' ? undefined : tab} />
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

      <div className="staff-tabs" role="tablist" aria-label="Parties de la comptabilité">
        {tabs.map((item) => (
          <button
            key={item.id}
            id={`accounting-tab-${item.id}`}
            className="staff-tab"
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`accounting-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => open(item.id)}
            onKeyDown={onTabKey}
          >
            {item.label}
            <span className="staff-tab-count">{counts[item.id]}</span>
          </button>
        ))}
      </div>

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
          <p className="form-note">
            {data.sheet.savedAt
              ? `Fiche collée le ${clock.format(data.sheet.savedAt)}. `
              : 'Aucune fiche collée pour cette semaine : seuls les employés du site sont listés. '}
            « Tout copier » donne une ligne par employé, dans l’ordre de ton tableau de paie :
            Salarié, Grade, Facture, Run, Vente, Salaires quart d’heures, CA total (vide), Salaire
            (part employé), Prime (correction comprise), Total salaire (vide). Pas de titres ni de
            total : colle sous la ligne des titres. Les employés absents de la fiche sont ajoutés à
            la fin.
          </p>
          {data.sheet.lines.length ? (
            <div className="table-wrap">
              <table className="history-table staff-sheet">
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th>Rang</th>
                    <th>Factures</th>
                    <th>Runs</th>
                    <th>Ventes</th>
                    <th>Total entreprise</th>
                    <th>Part employé</th>
                    <th>Salaires</th>
                    <th>Quota</th>
                    <th>Prime</th>
                    <th>Correction</th>
                    <th>À verser</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sheet.lines.map((line, index) => (
                    <tr key={`${line.gameId ?? line.name}-${index}`}>
                      <td>
                        {line.name}{' '}
                        {line.added ? <span className="badge wait">absent de la fiche</span> : null}
                      </td>
                      <td>{line.rank || '—'}</td>
                      <td>{money(line.invoices)}</td>
                      <td>{money(line.runs)}</td>
                      <td>{money(line.sales)}</td>
                      <td>{money(line.company)}</td>
                      <td>{money(line.share)}</td>
                      <td>{money(line.salaries)}</td>
                      <td>
                        {line.status ? (
                          <span className={STATUS[line.status].className}>
                            {STATUS[line.status].label}
                          </span>
                        ) : (
                          <span className="badge wait">inconnu du site</span>
                        )}
                      </td>
                      <td>{money(line.prime)}</td>
                      <td>{line.adjustment ? money(line.adjustment) : '—'}</td>
                      <td>
                        <strong>{money(line.total)}</strong>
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
