'use client';

import { useState } from 'react';

import type { LineChange } from '@/app/app/declaration-actions';
import type { StaffResult } from '@/app/app/staff-actions';
import type { DeclarationView } from '@/server/staff/declaration';
import type { AccountingView } from '@/server/staff/views';

import { useShell } from '../shell-context';
import { AccountingLogPanels, type LogTab } from './accounting-logs';
import { AccountingRecap } from './accounting-recap';
import {
  DECLARATION_TABS,
  DeclarationPart,
  declarationTabs,
  type DeclarationTab,
} from './declaration-page';
import { DotPanel, DotSummary, SheetWithDot } from './dot-panel';
import { type SaveSheetRows, SheetTable } from './sheet-table';
import { Field, FormDialog } from './form-dialog';
import { frenchDay } from './format';
import { clock, money, number, STATUS, useSubmit, WeekNav } from './staff-common';
import { type TabGroup, type TabItem, useTabs } from './tabs';

/**
 * Page Comptabilité (ADR 0008, 0011) : les chiffres DOT de la semaine en haut, la barre du relevé,
 * puis les onglets en trois rangées : les comptes, la Déclaration (ADR 0009) et les logs du jeu.
 */

type AccountsTab = 'recap' | 'sheet' | 'payouts' | 'bonuses' | 'dot';
type AccountingTab = AccountsTab | DeclarationTab | LogTab;

const GROUPS: readonly TabGroup<AccountingTab>[] = [
  { label: 'Comptes', ids: ['sheet', 'recap', 'payouts', 'bonuses', 'dot'] },
  { label: 'Déclaration', ids: DECLARATION_TABS },
  { label: 'Logs du jeu', ids: ['transfers', 'invoices', 'check'] },
];

export interface DeclarationProps {
  data: DeclarationView;
  saveStatement: (input: { week: string; text: string }) => Promise<StaffResult>;
  editLine: (input: LineChange) => Promise<StaffResult>;
}

export function AccountingPage({
  data,
  declaration,
  adjust,
  saveSheet,
  editSheet,
  fixSalary,
  setPaid,
  saveDotWeek,
}: {
  data: AccountingView;
  /** Déclaration de la semaine, pour qui a le droit de l'ouvrir ; null sinon. */
  declaration: DeclarationProps | null;
  adjust: (input: {
    week: string;
    gameId: string;
    amount: string;
    note: string;
  }) => Promise<StaffResult>;
  saveSheet: (input: { week: string; text: string }) => Promise<StaffResult>;
  editSheet: SaveSheetRows;
  fixSalary: (input: {
    week: string;
    key: string;
    amount: string;
    note: string;
  }) => Promise<StaffResult>;
  setPaid: (input: { week: string; key: string; paid: boolean }) => Promise<StaffResult>;
  saveDotWeek: (input: { week: string; balance: string; note: string }) => Promise<StaffResult>;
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
  // Versée : cochée à la main, ou couverte par les versements vus dans le jeu.
  const { payments } = data.sheet;
  const inGame = (key: string) => payments.paid[key]?.amount ?? 0;
  const toPay = data.sheet.lines.filter((line) => line.pay > 0);
  const done = new Set(
    toPay
      .filter((line) => paid.has(line.key) || inGame(line.key) >= line.pay)
      .map((line) => line.key),
  );
  const paidCount = done.size;
  const toPayKeys = new Set(toPay.map((line) => line.key));
  const otherPayments = data.salaries.filter((log) => !toPayKeys.has(payments.keyOf[log.id] ?? ''));
  const leftToPay = toPay
    .filter((line) => !done.has(line.key))
    .reduce((sum, line) => sum + line.pay, 0);
  const [editing, setEditing] = useState<AccountingView['bonuses'][number] | null>(null);
  const [pasting, setPasting] = useState(false);
  const [fixing, setFixing] = useState<AccountingView['sheet']['lines'][number] | null>(null);
  const tabs: TabItem<AccountingTab>[] = [
    { id: 'sheet', label: 'Fiche de compta', count: data.sheet.lines.length },
    { id: 'recap', label: 'Récapitulatif' },
    { id: 'payouts', label: 'À verser', count: toPay.length },
    { id: 'bonuses', label: 'Primes', count: data.bonuses.length },
    { id: 'dot', label: 'Barème DOT' },
    ...(declaration ? declarationTabs(declaration.data) : []),
    { id: 'transfers', label: 'Transferts', count: data.transfers.length },
    { id: 'invoices', label: 'Factures', count: data.invoices.length },
    ...(data.toCheck.length
      ? [{ id: 'check' as const, label: 'À vérifier', count: data.toCheck.length }]
      : []),
  ];
  const { tab, panel, list, kept, open } = useTabs('accounting', tabs);
  const tabBar = list('Parties de la comptabilité', GROUPS);
  const copySheet = async () => {
    try {
      await navigator.clipboard.writeText(data.sheet.text);
      toast('Fiche copiée : colle-la dans le tableur.');
    } catch {
      toast('Copie refusée par le navigateur.');
    }
  };
  return (
    <>
      <WeekNav week={data.week} page="accounting" tab={kept} />
      <section className="panel accounting-figures" aria-label="Chiffres DOT de la semaine">
        <DotSummary profit={data.profit} />
      </section>

      {declaration ? (
        <DeclarationPart {...declaration} tab={tab} panel={panel} tabs={tabBar} />
      ) : (
        tabBar
      )}

      {tab === 'recap' ? (
        <AccountingRecap
          data={data}
          declaration={declaration?.data ?? null}
          paid={done}
          panel={panel('recap')}
          open={open}
        />
      ) : null}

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
          <SheetWithDot
            profit={data.profit}
            account={data.account}
            week={data.week}
            save={saveDotWeek}
          >
            <SheetTable
              week={data.week.key}
              lines={data.sheet.lines}
              paid={done}
              bonuses={data.bonuses}
              onPrime={setEditing}
              onSalary={setFixing}
              save={editSheet}
            />
          </SheetWithDot>
        </section>
      ) : null}

      {tab === 'payouts' ? (
        <section className="panel journal-panel" {...panel('payouts')}>
          <p className="eyebrow">LES VERSEMENTS</p>
          <h2>À verser</h2>
          <p className="form-note">
            Clique sur un nom ou sur un montant pour le copier et colle-le dans le jeu. La case se
            coche toute seule quand le bot voit le versement dans le jeu (la semaine suivante) ; tu
            peux aussi la cocher à la main.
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
                    <th>Dans le jeu</th>
                    <th>Versé</th>
                  </tr>
                </thead>
                <tbody>
                  {toPay.map((line) => {
                    const seen = payments.paid[line.key];
                    const auto = (seen?.amount ?? 0) >= line.pay;
                    const isDone = done.has(line.key);
                    return (
                      <tr key={line.key} className={isDone ? 'staff-payout-done' : undefined}>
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
                        <td className="staff-payout-seen">
                          {seen ? (
                            <span className={auto ? 'badge done' : 'badge wait'}>
                              {auto
                                ? `versé le ${clock.format(seen.last)}`
                                : `${money(seen.amount)} sur ${money(line.pay)}`}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="staff-payout-check">
                          <input
                            type="checkbox"
                            aria-label={`${line.name} versé`}
                            title={auto ? 'Versement vu dans le jeu' : undefined}
                            checked={isDone}
                            disabled={auto}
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
          {otherPayments.length ? (
            <>
              <h3 className="staff-subtitle">Autres versements vus dans le jeu</h3>
              <p className="form-note">
                Faits pour cette semaine à quelqu’un qui n’a rien à recevoir dans la fiche.
              </p>
              <ul className="staff-check">
                {otherPayments.map((log) => (
                  <li key={log.id}>
                    {clock.format(log.at)} · {log.to} · {money(log.amount)}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}

      {tab === 'dot' ? (
        <section className="panel journal-panel" {...panel('dot')}>
          <DotPanel profit={data.profit} />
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
                    <th className="num">Bouteilles</th>
                    <th className="num">Recrutements</th>
                    <th className="num">Factures</th>
                    <th className="num">Calculée</th>
                    <th className="num">Correction</th>
                    <th className="num">À verser</th>
                    <th className="num">Déjà versé</th>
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
                      <td className="num">{number.format(row.bottles)}</td>
                      <td className="num">{row.recruits}</td>
                      <td className="num">{money(row.invoiceTotal)}</td>
                      <td className="num">{money(row.computed)}</td>
                      <td className="num">{row.adjustment ? money(row.adjustment) : '—'}</td>
                      <td className="num">
                        <strong>{money(row.total)}</strong>
                      </td>
                      <td className="num">{row.paid ? money(row.paid) : '—'}</td>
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

      <AccountingLogPanels data={data} tab={tab} panel={panel} />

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
            Fiche de la semaine du {frenchDay(data.week.key)}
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

      {fixing ? (
        <FormDialog
          title={`Salaire de ${fixing.name}`}
          eyebrow="LA FICHE DE COMPTA · SALAIRE"
          note={null}
          submitLabel="Enregistrer le salaire"
          onClose={() => setFixing(null)}
          onSubmit={(values) =>
            submit(
              () =>
                fixSalary({
                  week: data.week.key,
                  key: fixing.key,
                  amount: values.amount ?? '',
                  note: values.note ?? '',
                }),
              values.amount?.trim() ? 'Salaire enregistré.' : 'Salaire rendu au calcul.',
            )
          }
        >
          <p className="form-note">
            Salaire calculé cette semaine : {money(fixing.salaryComputed)} (grade, recrutements,
            direction). Le montant tapé le remplace pour la semaine {data.week.number} seulement. Le
            plafond du barème s’applique toujours : un surplus est reporté à la semaine suivante.
            Laisse vide pour revenir au salaire calculé.
          </p>
          <Field
            label="Salaire de la semaine ($)"
            name="amount"
            inputMode="numeric"
            defaultValue={fixing.salaryFixed ?? ''}
          />
          <Field label="Raison" name="note" maxLength={200} />
        </FormDialog>
      ) : null}

      {editing ? (
        <FormDialog
          title={`Prime de ${editing.name}`}
          eyebrow="LES PRIMES · CORRECTION"
          note={null}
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
