'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import type { StaffRules } from '@heritage/contracts';

import type { EmployeeInput, StaffResult } from '@/app/app/staff-actions';
import type { GradesView, RecruitmentView, StaffListView } from '@/server/staff/views';

import { Field, FormDialog } from './form-dialog';
import { clock, day, hours, number, SourceLink, useSubmit, WeekNav } from './staff-common';
import { useUnsaved } from './unsaved';

/** Pages Employés, Réglages des grades et Recrutements (ADR 0008). */

// ── Employés ──────────────────────────────────────────────────────────────────────────────

type StaffRow = StaffListView['employees'][number];

export function StaffPage({
  data,
  save,
  archive,
  sweep,
}: {
  data: StaffListView;
  save: (input: EmployeeInput) => Promise<StaffResult>;
  archive: (input: { gameId: string }) => Promise<StaffResult>;
  sweep: (input: { categoryId: string }) => Promise<StaffResult>;
}) {
  const [sweeping, setSweeping] = useState(false);
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null);
  const [archiving, setArchiving] = useState<StaffRow | null>(null);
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
          <button className="button glass" type="button" onClick={() => setSweeping(true)}>
            Vider une catégorie de tickets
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
                      {employee.active ? null : (
                        <button
                          className="button glass"
                          type="button"
                          onClick={() => setArchiving(employee)}
                        >
                          Transcript et suppression du ticket
                        </button>
                      )}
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
      {sweeping ? (
        <FormDialog
          title="Vider une catégorie de tickets"
          eyebrow="LE PERSONNEL · ANCIENS TICKETS"
          note={null}
          submitLabel="Transcript et suppression de tous les tickets"
          onClose={() => setSweeping(false)}
          onSubmit={(values) =>
            submit(
              () => sweep({ categoryId: values.categoryId ?? '' }),
              'Demandé à vinbot : il traite les tickets un par un.',
            )
          }
        >
          {data.canSweep ? (
            <>
              <p className="form-note">
                Pour <strong>chaque ticket</strong> de la catégorie choisie, vinbot poste la fiche
                et toutes les photos dans le salon des fiches de départ, le transcript dans le salon
                des transcripts, puis <strong>supprime le ticket</strong>. Un ticket dont le
                transcript échoue est gardé. Les catégories des tickets des grades sont refusées.
              </p>
              <label className="field">
                Catégorie
                <select name="categoryId" required defaultValue="">
                  <option value="" disabled>
                    Choisis la catégorie…
                  </option>
                  {data.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <p className="form-note">
              Indique d’abord l’ID du salon des transcripts dans Réglages des grades.
            </p>
          )}
        </FormDialog>
      ) : null}
      {archiving ? (
        <FormDialog
          title={`Ticket de ${archiving.name}`}
          eyebrow="LE PERSONNEL · ANCIEN EMPLOYÉ"
          note={null}
          submitLabel="Transcript et suppression du ticket"
          onClose={() => setArchiving(null)}
          onSubmit={() =>
            submit(
              () => archive({ gameId: archiving.gameId }),
              'Demandé à vinbot : transcript puis suppression du ticket.',
            )
          }
        >
          <p className="form-note">
            vinbot poste la fiche de départ et toutes les photos du ticket dans le salon des fiches,
            le transcript dans le salon des transcripts, puis supprime le ticket. Si le transcript
            échoue, ou si rien ne montre que le ticket est à {archiving.name}, le ticket est gardé.
          </p>
        </FormDialog>
      ) : null}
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

// ── Réglages des grades ───────────────────────────────────────────────────────────────────

type GradeRow = StaffRules['grades'][number];

const emptyGrade = (name = ''): GradeRow => ({
  name,
  roleId: null,
  minimum: 0,
  promoteAt: null,
  next: null,
  salary: 0,
  minHours: 0,
  bonus: 0,
  perRecruit: 0,
  perBottle: 0,
  salesPercent: 0,
  primeToSalary: false,
  ticketCategoryIds: [],
  ticketEmoji: null,
});

/** Catégories de ticket par grade : la suivante sert quand la précédente est pleine. */
const TICKET_SLOTS = [0, 1, 2];

/** Catégories au même nom (« Saisonnier » ×2) numérotées dans l'ordre du serveur, pour les distinguer. */
function numbered<T extends { name: string }>(categories: readonly T[]) {
  const total = new Map<string, number>();
  for (const { name } of categories) total.set(name, (total.get(name) ?? 0) + 1);
  const seen = new Map<string, number>();
  return categories.map((category) => {
    if (total.get(category.name) === 1) return category;
    const n = (seen.get(category.name) ?? 0) + 1;
    seen.set(category.name, n);
    return { ...category, name: `${category.name} · ${n}` };
  });
}

let rowSeed = 0;
const keyed = (grade: GradeRow) => ({ key: ++rowSeed, grade });

const letters = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^\p{L}]/gu, '')
    .toLowerCase();

/**
 * Page Réglages des grades (droit donné au Conseil des Accès) : un bloc par grade, nommé comme en jeu, avec son quota,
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
  const { rules, roles, known, counts } = data;
  const categories = numbered(data.categories);
  // Clé stable par ligne : déplacer un grade garde ce qui a déjà été tapé.
  const [rows, setRows] = useState(() =>
    (rules.grades.length ? rules.grades : known.map((name) => emptyGrade(name))).map(keyed),
  );
  const unsaved = useUnsaved();
  const edit = (next: typeof rows) => {
    setRows(next);
    unsaved.touched();
  };
  const grades = rows.map((row) => row.grade);
  const move = (index: number, offset: number) => {
    const target = index + offset;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target]!, next[index]!];
    edit(next);
  };
  const [busy, setBusy] = useState(false);
  // Refus du serveur, gardé à côté du bouton tant qu'il n'est pas réglé (la bulle disparaît seule).
  const [refused, setRefused] = useState<string | null>(null);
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
          minHours: Math.min(168, Number(text(values.get(`hours-${i}`)).replace(',', '.')) || 0),
          bonus: numberOf(values.get(`bonus-${i}`)),
          perRecruit: numberOf(values.get(`recruit-${i}`)),
          perBottle: numberOf(values.get(`bottle-${i}`)),
          salesPercent: Math.min(
            100,
            Number(text(values.get(`sales-${i}`)).replace(',', '.')) || 0,
          ),
          primeToSalary: values.get(`primeToSalary-${i}`) === 'on',
          ticketCategoryIds: [
            ...new Set(
              TICKET_SLOTS.map((n) => text(values.get(`ticketCategory-${i}-${n}`))).filter(Boolean),
            ),
          ],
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
        deleteTicket: values.get('deleteTicket') === 'on',
        transcriptChannelId: text(values.get('transcriptChannelId')) || null,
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
      const done = await submit(async () => {
        const result = await save(next);
        setRefused(result.ok ? null : result.error);
        return result;
      }, 'Réglages enregistrés.');
      if (done) unsaved.saved();
    } catch {
      // Le site n'a pas répondu (coupure, erreur du serveur) : rien n'est enregistré.
      setRefused('le site n’a pas répondu. Réessaie dans un instant.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="staff-grades" onSubmit={onSubmit} onChange={unsaved.touched}>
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
                <legend className="staff-grade-head">
                  <span className="staff-grade-rank" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="staff-grade-title">{grade.name || 'Nouveau grade'}</span>
                  <span className="staff-grade-count">
                    {count} employé{count > 1 ? 's' : ''}
                  </span>
                </legend>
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
                    onClick={() => edit(rows.filter((_, j) => j !== i))}
                  >
                    Retirer
                  </button>
                </div>
                <div className="staff-grade-groups">
                  <div className="staff-grade-group">
                    <p className="staff-grade-group-title">Grade et montée</p>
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
                        {grade.roleId && !roles.some((role) => role.id === grade.roleId) ? (
                          <option value={grade.roleId}>Rôle introuvable sur Discord</option>
                        ) : null}
                        {roles.map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                      </select>
                    </label>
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
                  </div>
                  <div className="staff-grade-group">
                    <p className="staff-grade-group-title">Quota et paie</p>
                    <Field
                      label="Minimum (bout.)"
                      name={`minimum-${i}`}
                      inputMode="numeric"
                      defaultValue={grade.minimum}
                    />
                    <Field
                      label="Salaire fixe ($)"
                      name={`salary-${i}`}
                      inputMode="numeric"
                      defaultValue={grade.salary}
                    />
                    <Field
                      label="Heures min. pour le salaire"
                      name={`hours-${i}`}
                      inputMode="decimal"
                      defaultValue={grade.minHours}
                    />
                    <Field
                      label="Prime fixe ($)"
                      name={`bonus-${i}`}
                      inputMode="numeric"
                      defaultValue={grade.bonus}
                    />
                    <Field
                      label="Par bouteille ($)"
                      name={`bottle-${i}`}
                      inputMode="numeric"
                      defaultValue={grade.perBottle}
                    />
                    <Field
                      label="Par recrutement ($)"
                      name={`recruit-${i}`}
                      inputMode="numeric"
                      defaultValue={grade.perRecruit}
                    />
                    <Field
                      label="% des factures"
                      name={`sales-${i}`}
                      inputMode="decimal"
                      defaultValue={grade.salesPercent}
                    />
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        name={`primeToSalary-${i}`}
                        defaultChecked={grade.primeToSalary}
                      />
                      Prime versée en salaire tant que le salaire max de la tranche le permet
                    </label>
                  </div>
                  <div className="staff-grade-group">
                    <p className="staff-grade-group-title">Ticket Discord</p>
                    {TICKET_SLOTS.map((n) => {
                      const current = grade.ticketCategoryIds[n];
                      return (
                        <label className="field" key={n}>
                          {n === 0 ? 'Catégorie' : `Si pleine, catégorie ${n + 1}`}
                          <select name={`ticketCategory-${i}-${n}`} defaultValue={current ?? ''}>
                            <option value="">
                              {n === 0 ? 'Le ticket reste en place' : 'Aucune'}
                            </option>
                            {current && !categories.some((c) => c.id === current) ? (
                              <option value={current}>{current}</option>
                            ) : null}
                            {categories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                    <Field
                      label="Emoji"
                      name={`ticketEmoji-${i}`}
                      maxLength={16}
                      placeholder="auto"
                      defaultValue={grade.ticketEmoji ?? ''}
                    />
                  </div>
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="toolbar">
          <button
            className="button glass"
            type="button"
            onClick={() => edit([...rows, keyed(emptyGrade())])}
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
        <label className="checkbox-field staff-strip">
          <input
            type="checkbox"
            name="deleteTicket"
            defaultChecked={rules.departures.deleteTicket}
          />
          Départ de l’entreprise : poster le transcript du ticket (messages et photos) dans le salon
          des transcripts, puis supprimer le ticket. Si le transcript échoue, le ticket est gardé.
        </label>
        <div className="staff-grade-common">
          <Field
            label="ID du salon des transcripts"
            name="transcriptChannelId"
            inputMode="numeric"
            maxLength={20}
            defaultValue={rules.departures.transcriptChannelId ?? ''}
          />
        </div>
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
        {refused ? (
          <p className="staff-unsaved refused" role="alert">
            Pas enregistré : {refused}
          </p>
        ) : unsaved.dirty ? (
          <p className="staff-unsaved" role="status">
            Changements pas encore enregistrés
          </p>
        ) : null}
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
