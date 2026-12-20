'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { LineChange } from '@/app/app/declaration-actions';
import type { StaffResult } from '@/app/app/staff-actions';
import type { DeclarationView } from '@/server/staff/declaration';
import {
  DEDUCTIBLE_CATEGORIES,
  frenchDay,
  type DeductibleCategory,
  type StatementTab,
} from '@/server/staff/statement';

import { useShell } from '../shell-context';
import { FormDialog } from './form-dialog';
import { clock, money, SourceLink, useSubmit, WeekNav } from './staff-common';
import { useStatementCaptures, type Proof } from './statement-captures';
import { type TabItem, type TabPanelProps, useTabs } from './tabs';

/**
 * Déclaration (ADR 0009) : relevé du compte collé, rangé, vérifié et prêt à coller. Elle vit dans
 * la Comptabilité (`DeclarationPart`) ; la page seule reste pour qui n'ouvre pas la Comptabilité.
 */

type Line = DeclarationView['lines'][number];
export type DeclarationTab = StatementTab | 'control';

/** Chaque onglet du tableau de déclaration, avec les colonnes que « Tout copier » remplit. */
const TABS: Record<StatementTab, { label: string; short: string; columns: string; empty: string }> =
  {
    income: {
      label: 'Factures & encaissements',
      short: 'Encaissements',
      columns: 'Date, Référence / client, Nature (FACTURE), Montant',
      empty: 'Aucune entrée d’argent cette semaine.',
    },
    deductible: {
      label: 'Dépenses déductibles',
      short: 'Déductibles',
      columns: 'Date, Catégorie déductible, Justificatif, Montant',
      empty: 'Aucune dépense « #1 » cette semaine.',
    },
    withdrawal: {
      label: 'Retraits',
      short: 'Retraits',
      columns: 'Date, Justificatif, Montant',
      empty: 'Aucun retrait cette semaine.',
    },
    grant: {
      label: 'Subventions & dons',
      short: 'Subventions',
      columns: 'Date, Donateur / subvention, Montant',
      empty: 'Aucune subvention cette semaine.',
    },
    salary: {
      label: 'Salaires',
      short: 'Salaires',
      columns: '',
      empty: 'Aucun salaire dans le relevé.',
    },
  };
const ORDER: StatementTab[] = ['income', 'deductible', 'withdrawal', 'grant', 'salary'];
export const DECLARATION_TABS: readonly DeclarationTab[] = [...ORDER, 'control'];

/** Sorties d'argent du relevé sans log du jeu : à contrôler. */
const withoutLog = (data: DeclarationView) =>
  data.lines.filter((line) => !line.deleted && !line.log && line.amount < 0);

/** Onglets de la déclaration, avec le nombre de lignes de chacun. */
export function declarationTabs(data: DeclarationView): TabItem<DeclarationTab>[] {
  const live = data.lines.filter((line) => !line.deleted);
  return [
    ...ORDER.map((id) => ({
      id,
      label: TABS[id].label,
      count: live.filter((line) => line.tab === id).length,
    })),
    { id: 'control', label: 'Contrôle', count: data.missing.length + withoutLog(data).length },
  ];
}

function LogBadge({ line }: { line: Line }) {
  if (line.log) {
    return (
      <span className="badge done" title={line.log.party ?? undefined}>
        Vérifié
      </span>
    );
  }
  // Le jeu ne publie aucun log pour l'argent qui rentre : rien d'anormal.
  return line.amount > 0 ? (
    <span className="badge">Pas de log</span>
  ) : (
    <span className="badge wait">Absent des logs</span>
  );
}

/** Preuve d'une ligne : la bande de la capture, à copier (Ctrl+V dans le tableau) ou télécharger. */
function ProofCell({
  line,
  proof,
  captures,
  onCopy,
  onZoom,
}: {
  line: Line;
  proof: Proof | undefined;
  captures: number;
  onCopy: (proof: Proof) => void;
  onZoom: (proof: Proof) => void;
}) {
  if (!proof) {
    return captures ? <span className="badge wait">Pas sur les captures</span> : <span>—</span>;
  }
  const file = `preuve-${line.day}-${Math.abs(line.amount)}.png`;
  return (
    <div className="declaration-proof">
      <button
        type="button"
        className="declaration-proof-thumb"
        title="Agrandir la preuve"
        onClick={() => onZoom(proof)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- image locale du navigateur */}
        <img src={proof.url} alt={`Preuve : ${line.label}`} />
      </button>
      <div>
        <button className="button glass" type="button" onClick={() => onCopy(proof)}>
          Copier
        </button>
        <a className="button glass" href={proof.url} download={file}>
          Télécharger
        </a>
      </div>
    </div>
  );
}

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Lecture impossible.'));
    reader.readAsDataURL(blob);
  });

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  );

/** Lignes de « Tout copier » en tableau HTML, la preuve (image) dans une dernière colonne. */
async function proofTable(
  text: string,
  lines: readonly Line[],
  proofs: ReadonlyMap<string, Proof>,
) {
  const rows = await Promise.all(
    text.split('\n').map(async (row, index) => {
      const line = lines[index];
      const proof = line ? proofs.get(line.id) : undefined;
      const image = proof ? `<img src="${await readAsDataUrl(proof.blob)}" alt="Preuve">` : '';
      const cells = row.split('\t').map((cell) => `<td>${escapeHtml(cell)}</td>`);
      return `<tr>${cells.join('')}<td>${image}</td></tr>`;
    }),
  );
  return `<table>${rows.join('')}</table>`;
}

/** Preuve agrandie dans la page ; clic ou Échap pour fermer. */
function ProofZoom({ proof, onClose }: { proof: Proof; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="proof-zoom"
      onClose={onClose}
      onClick={() => dialog.current?.close()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- image locale du navigateur */}
      <img src={proof.url} alt="Preuve agrandie" />
      <p>Clique n’importe où pour fermer</p>
    </dialog>
  );
}

/**
 * Fenêtre « Ajouter des captures » : Ctrl+V dans la fenêtre, clic sur le cadre pour choisir des
 * images, ou glisser-déposer. Le collage n'est écouté que tant qu'elle est ouverte.
 */
function CaptureDialog({
  add,
  status,
  onClose,
}: {
  add: (files: readonly Blob[]) => boolean;
  status: string;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (add([...(event.clipboardData?.files ?? [])])) event.preventDefault();
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [add]);
  return (
    <FormDialog
      title="Ajouter des captures du relevé"
      eyebrow="LA DÉCLARATION · PREUVES"
      note={null}
      submitLabel="Terminé"
      onClose={onClose}
      onSubmit={async () => true}
    >
      <button
        type="button"
        className={dragging ? 'capture-drop dragging' : 'capture-drop'}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          add([...event.dataTransfer.files]);
        }}
      >
        <strong>
          Colle ta capture : <kbd>Ctrl</kbd> + <kbd>V</kbd>
        </strong>
        <span>ou clique ici pour choisir une image dans tes dossiers</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          add([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      <p className="declaration-captures-status" role="status">
        {status}
      </p>
      <p className="form-note">
        Une capture par écran si la liste défile : colle-les l’une après l’autre, puis « Terminé ».
      </p>
    </FormDialog>
  );
}

interface DeclarationActions {
  saveStatement: (input: { week: string; text: string }) => Promise<StaffResult>;
  editLine: (input: LineChange) => Promise<StaffResult>;
}

/** Page Déclaration seule : pour qui a la Déclaration sans la Comptabilité. */
export function DeclarationPage({
  data,
  ...actions
}: { data: DeclarationView } & DeclarationActions) {
  const { tab, panel, list, kept } = useTabs<DeclarationTab>('declaration', declarationTabs(data));
  return (
    <>
      <WeekNav week={data.week} page="declaration" tab={kept} />
      <DeclarationPart
        data={data}
        {...actions}
        tab={tab}
        panel={panel}
        tabs={list('Onglets de la déclaration')}
      />
    </>
  );
}

const isDeclarationTab = (tab: string): tab is DeclarationTab =>
  (DECLARATION_TABS as readonly string[]).includes(tab);
const isStatementTab = (tab: string): tab is StatementTab =>
  (ORDER as readonly string[]).includes(tab);

/**
 * La barre d'onglets reçue (`tabs`), puis, sur un onglet de la déclaration, une barre compacte du
 * relevé et des captures et l'onglet ouvert. Les captures restent chargées d'un onglet à l'autre.
 */
export function DeclarationPart({
  data,
  saveStatement,
  editLine,
  tab,
  panel,
  tabs,
}: {
  data: DeclarationView;
  tab: string;
  panel: (id: DeclarationTab) => TabPanelProps;
  tabs: ReactNode;
} & DeclarationActions) {
  const submit = useSubmit();
  const { toast } = useShell();
  const [pasting, setPasting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [zoomed, setZoomed] = useState<Proof | null>(null);
  const live = data.lines.filter((line) => !line.deleted);
  const targets = useMemo(
    () =>
      data.lines
        .filter((line) => !line.deleted)
        .map(({ id, day, label, amount }) => ({ id, day, label, amount })),
    [data.lines],
  );
  const shots = useStatementCaptures(targets, data.week.key);
  const { add } = shots;

  const captureStatus = shots.reading
    ? `Lecture de ${shots.reading} capture${shots.reading > 1 ? 's' : ''}… (la première prend quelques secondes)`
    : shots.captures
      ? `${shots.captures} capture${shots.captures > 1 ? 's' : ''} · ${shots.proofs.size} ligne${shots.proofs.size > 1 ? 's' : ''} sur ${targets.length} retrouvée${shots.proofs.size > 1 ? 's' : ''}${shots.extra.length ? ` · ${shots.extra.length} sur les captures mais pas dans le relevé (voir Contrôle)` : ''}`
      : 'Aucune capture pour l’instant.';

  const copyProof = async (
    proof: Proof,
    done = 'Preuve copiée : colle-la (Ctrl+V) dans la case « Preuve » du tableau.',
  ) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ [proof.blob.type]: proof.blob })]);
      toast(done);
      return true;
    } catch {
      toast('Copie de l’image refusée par le navigateur : utilise « Télécharger ».');
      return false;
    }
  };

  // « Copier la preuve suivante » : une preuve après l'autre, dans l'ordre de « Tout copier ».
  const [steps, setSteps] = useState<Partial<Record<StatementTab, number>>>({});
  const stepTo = (which: StatementTab, index: number) =>
    setSteps((current) => ({ ...current, [which]: index }));

  const change = (line: Line, patch: Omit<LineChange, 'week' | 'id'>, done: string) =>
    submit(() => editLine({ week: data.week.key, id: line.id, ...patch }), done);

  /**
   * « Tout copier » : le texte du tableau, plus la même chose en tableau HTML avec la preuve en fin
   * de ligne, pour un tableur qui accepte les images collées. Sans capture : le texte seul.
   */
  const copy = async (which: StatementTab) => {
    const text = data.copy[which];
    if (!text) return;
    const lines = data.lines.filter((line) => line.tab === which && !line.deleted);
    const withProof = lines.filter((line) => shots.proofs.has(line.id)).length;
    try {
      if (withProof && typeof ClipboardItem !== 'undefined') {
        const html = await proofTable(text, lines, shots.proofs);
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          }),
        ]);
        toast(
          `${TABS[which].label} : lignes copiées avec ${withProof} preuve${withProof > 1 ? 's' : ''} sur ${lines.length}.`,
        );
      } else {
        await navigator.clipboard.writeText(text);
        toast(`${TABS[which].label} : lignes copiées, colle-les dans le tableau.`);
      }
    } catch {
      toast('Copie refusée par le navigateur.');
    }
  };

  const table = (which: StatementTab) => {
    const lines = data.lines.filter((line) => line.tab === which);
    const shown = lines.filter((line) => !line.deleted);
    const removed = lines.filter((line) => line.deleted);
    const noCategory = which === 'deductible' ? shown.filter((line) => !line.category).length : 0;
    const total = shown.reduce((sum, line) => sum + Math.abs(line.amount), 0);
    const step = Math.min(steps[which] ?? 0, shown.length);
    const current = shots.captures && which !== 'salary' ? shown[step] : undefined;
    const currentProof = current ? shots.proofs.get(current.id) : undefined;
    const stepper =
      shots.captures && which !== 'salary' && shown.length ? (
        <div className="proof-stepper" role="status">
          {current ? (
            <>
              <div>
                <strong>
                  Preuve {step + 1} / {shown.length}
                </strong>
                <span>
                  {frenchDay(current.day)} · {current.label} · {money(Math.abs(current.amount))}
                </span>
              </div>
              {currentProof ? (
                <button
                  className="button primary"
                  type="button"
                  onClick={async () => {
                    const copied = await copyProof(
                      currentProof,
                      `Preuve ${step + 1} / ${shown.length} copiée : clique sa case dans le tableau, puis Ctrl+V.`,
                    );
                    if (copied) stepTo(which, step + 1);
                  }}
                >
                  Copier la preuve {step + 1}
                </button>
              ) : (
                <button
                  className="button glass"
                  type="button"
                  onClick={() => stepTo(which, step + 1)}
                >
                  Pas sur les captures : passer
                </button>
              )}
            </>
          ) : (
            <div>
              <strong>Toutes les preuves de l’onglet sont passées.</strong>
            </div>
          )}
          {step > 0 ? (
            <button className="button glass" type="button" onClick={() => stepTo(which, 0)}>
              Recommencer
            </button>
          ) : null}
        </div>
      ) : null;
    return (
      <section className="panel journal-panel" {...panel(which)}>
        <div className="staff-sheet-head">
          <h2>{TABS[which].label}</h2>
          {which === 'salary' ? null : (
            <button
              className="button primary"
              type="button"
              disabled={!shown.length}
              onClick={() => copy(which)}
            >
              Tout copier
            </button>
          )}
        </div>
        {which === 'salary' ? (
          <p className="form-note">
            Les salaires et primes sont déjà dans la fiche de compta (page Comptabilité) : ils ne
            vont dans aucun onglet de la déclaration. Une ligne rangée ici par erreur peut être
            déplacée.
          </p>
        ) : (
          <p className="form-note">
            « Tout copier » donne une ligne par opération, colonnes {TABS[which].columns}. La preuve
            se copie ensuite une à une : « Copier la preuve », clic sur sa case dans le tableau,
            Ctrl+V, et ainsi de suite.
          </p>
        )}
        {stepper}
        {noCategory ? (
          <p className="staff-errors declaration-warning" role="status">
            {noCategory === 1
              ? '1 dépense sans catégorie : choisis-la ci-dessous, le site la retiendra pour la suite.'
              : `${noCategory} dépenses sans catégorie : choisis-les ci-dessous, le site les retiendra pour la suite.`}
          </p>
        ) : null}
        {shown.length ? (
          <div className="table-wrap">
            <table className="history-table declaration-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Libellé</th>
                  {which === 'deductible' ? <th>Catégorie</th> : null}
                  <th className="numeric">Montant</th>
                  <th>Logs</th>
                  <th>Preuve</th>
                  <th>Ranger dans</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((line) => (
                  <tr key={line.id} className={line === current ? 'proof-current' : undefined}>
                    <td>{frenchDay(line.day)}</td>
                    <td className="declaration-label">
                      {line.label}
                      {line.log?.party &&
                      !line.label.toLowerCase().includes(line.log.party.toLowerCase()) ? (
                        <small>{line.log.party}</small>
                      ) : null}
                    </td>
                    {which === 'deductible' ? (
                      <td>
                        <select
                          className="declaration-select"
                          aria-label={`Catégorie de ${line.label}`}
                          value={line.category ?? ''}
                          onChange={(event) =>
                            change(
                              line,
                              {
                                category: event.target.value as DeductibleCategory,
                                party: line.log?.party ?? null,
                              },
                              'Catégorie retenue.',
                            )
                          }
                        >
                          <option value="" disabled>
                            À choisir
                          </option>
                          {DEDUCTIBLE_CATEGORIES.map((category) => (
                            <option key={category} value={category}>
                              {category}
                            </option>
                          ))}
                        </select>
                      </td>
                    ) : null}
                    <td className="numeric">
                      <strong>{money(Math.abs(line.amount))}</strong>
                    </td>
                    <td>
                      <LogBadge line={line} />
                    </td>
                    <td>
                      <ProofCell
                        line={line}
                        proof={shots.proofs.get(line.id)}
                        captures={shots.captures}
                        onCopy={copyProof}
                        onZoom={setZoomed}
                      />
                    </td>
                    <td>
                      <select
                        className="declaration-select"
                        aria-label={`Onglet de ${line.label}`}
                        value={line.tab}
                        onChange={(event) => {
                          const next = event.target.value as StatementTab;
                          void change(
                            line,
                            { tab: next === line.autoTab ? null : next },
                            `Ligne rangée dans « ${TABS[next].label} ».`,
                          );
                        }}
                      >
                        {ORDER.map((id) => (
                          <option key={id} value={id}>
                            {TABS[id].short}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        className="button glass"
                        type="button"
                        onClick={() => change(line, { deleted: true }, 'Ligne retirée.')}
                      >
                        Retirer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={which === 'deductible' ? 3 : 2}>
                    Total · {shown.length} {shown.length === 1 ? 'ligne' : 'lignes'}
                  </td>
                  <td className="numeric">
                    <strong>{money(total)}</strong>
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="empty">
            {data.lines.length ? TABS[which].empty : 'Colle d’abord le relevé.'}
          </p>
        )}
        {removed.length ? (
          <div className="declaration-removed">
            <h3 className="staff-subtitle">Lignes retirées</h3>
            <ul className="staff-check">
              {removed.map((line) => (
                <li key={line.id}>
                  <span>
                    {frenchDay(line.day)} · {line.label} · {money(Math.abs(line.amount))}
                  </span>
                  <button
                    className="button glass"
                    type="button"
                    onClick={() => change(line, { deleted: false }, 'Ligne remise.')}
                  >
                    Remettre
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    );
  };

  const unlogged = withoutLog(data);
  return (
    <>
      {tabs}

      {isDeclarationTab(tab) ? (
        <section className="declaration-bar" aria-label="Relevé et captures">
          <dl className="declaration-source-list">
            <div>
              <dt>Relevé</dt>
              <dd>
                {data.savedAt
                  ? `collé le ${clock.format(data.savedAt)} · ${live.length} opérations, ${
                      live.filter((line) => line.log).length
                    } confirmées par le bot`
                  : 'pas encore collé (historique du compte entreprise dans le jeu)'}
                {data.outside
                  ? ` · ${data.outside} hors semaine, ignorée${data.outside === 1 ? '' : 's'}`
                  : ''}
              </dd>
            </div>
            <div>
              <dt>Captures</dt>
              <dd className="declaration-captures-status" role="status">
                {captureStatus}
              </dd>
            </div>
          </dl>
          <div className="staff-sheet-actions">
            <button className="button primary" type="button" onClick={() => setPasting(true)}>
              {data.savedAt ? 'Recoller le relevé' : 'Coller le relevé'}
            </button>
            <button className="button primary" type="button" onClick={() => setCapturing(true)}>
              Ajouter des captures
            </button>
            {shots.captures ? (
              <button className="button glass" type="button" onClick={shots.clear}>
                Effacer les captures
              </button>
            ) : null}
          </div>
          {shots.failed ? <p className="staff-errors">{shots.failed}</p> : null}
        </section>
      ) : null}

      {tab === 'control' ? (
        <section className="panel journal-panel" {...panel('control')}>
          <h2>Contrôle avec les logs</h2>
          <h3 className="staff-subtitle">Dans les logs, absents du relevé</h3>
          {data.missing.length ? (
            <ul className="staff-check">
              {data.missing.map((log) => (
                <li key={log.id}>
                  <span>
                    {frenchDay(log.day)} · {log.party ?? '?'}
                    {log.text ? ` — ${log.text}` : ''} · {money(log.amount)}
                  </span>{' '}
                  <SourceLink url={log.sourceUrl} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Tous les mouvements vus par le bot sont dans le relevé.</p>
          )}
          <h3 className="staff-subtitle">Dans le relevé, absents des logs</h3>
          {unlogged.length ? (
            <ul className="staff-check">
              {unlogged.map((line) => (
                <li key={line.id}>
                  {frenchDay(line.day)} · {line.label} · {money(Math.abs(line.amount))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Chaque sortie d’argent du relevé a son log.</p>
          )}
          <p className="form-note">
            L’argent qui rentre (virements reçus) n’a pas de log dans le jeu : ces lignes ne sont
            pas contrôlées.
          </p>
          <h2>Contrôle avec les captures</h2>
          {shots.captures ? (
            <>
              <h3 className="staff-subtitle">Dans le relevé, absents des captures</h3>
              {live.some((line) => !shots.proofs.has(line.id)) ? (
                <ul className="staff-check">
                  {live
                    .filter((line) => !shots.proofs.has(line.id))
                    .map((line) => (
                      <li key={line.id}>
                        {frenchDay(line.day)} · {line.label} · {money(Math.abs(line.amount))}
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="empty">Chaque ligne du relevé est sur une capture.</p>
              )}
              <h3 className="staff-subtitle">Sur les captures, absents du relevé</h3>
              {shots.extra.length ? (
                <ul className="staff-check">
                  {shots.extra.map((line, index) => (
                    <li key={`${line.capture}-${index}`}>{line.text}</li>
                  ))}
                </ul>
              ) : (
                <p className="empty">Rien de plus sur les captures que dans le relevé.</p>
              )}
              <p className="form-note">
                La lecture d’une image peut se tromper sur un chiffre : une ligne signalée ici est à
                vérifier à l’œil, pas forcément une erreur.
              </p>
            </>
          ) : (
            <p className="empty">Colle des captures du relevé pour les comparer.</p>
          )}
        </section>
      ) : isStatementTab(tab) ? (
        table(tab)
      ) : null}

      {zoomed ? <ProofZoom proof={zoomed} onClose={() => setZoomed(null)} /> : null}

      {capturing ? (
        <CaptureDialog add={add} status={captureStatus} onClose={() => setCapturing(false)} />
      ) : null}

      {pasting ? (
        <FormDialog
          title="Coller le relevé du compte"
          eyebrow="LA DÉCLARATION · RELEVÉ"
          note={null}
          submitLabel="Enregistrer le relevé"
          onClose={() => setPasting(false)}
          onSubmit={(values) =>
            submit(
              () => saveStatement({ week: data.week.key, text: values.statement ?? '' }),
              values.statement?.trim() ? 'Relevé enregistré.' : 'Relevé effacé.',
            )
          }
        >
          <label className="field staff-sheet-input">
            Relevé de la semaine du {frenchDay(data.week.key)}
            <textarea
              name="statement"
              rows={12}
              spellCheck={false}
              placeholder={
                '19/12/2026\t#2 impot vigneron\t−387 382$\n16/12/2026\t#1 Location…\t−100 000$'
              }
            />
          </label>
          <p className="form-note">
            Une ligne par opération : date, libellé, montant (négatif pour une sortie). Les
            corrections déjà faites restent attachées à leurs lignes. Laisse vide puis enregistre
            pour effacer.
          </p>
        </FormDialog>
      ) : null}
    </>
  );
}
