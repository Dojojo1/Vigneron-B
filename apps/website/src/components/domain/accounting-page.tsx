'use client';

import { useState } from 'react';

import type { StaffResult } from '@/app/app/staff-actions';
import type { AccountingView } from '@/server/staff/views';

import { TAX_BRACKETS } from '@/server/staff/tax';

import { useShell } from '../shell-context';
import { Field, FormDialog } from './form-dialog';
import { frenchDay } from './format';
import { clock, money, number, SourceLink, STATUS, useSubmit, WeekNav } from './staff-common';
import { useTabs } from './tabs';

/** Page Comptabilité (ADR 0008, 0011) : fiche du jeu, à verser, barème DOT, primes. */

/** Montant de la fiche de compta : aligné à droite, atténué quand il vaut zéro. */
function SheetAmount({ value, empty }: { value: number; empty?: string }) {
  return <td className={value ? 'num' : 'num zero'}>{!value && empty ? empty : money(value)}</td>;
}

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
