'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { StaffResult } from '@/app/app/staff-actions';

import type { AccountingView } from '@/server/staff/views';

import { DEDUCTIBLE_CAP, TAX_BRACKETS } from '@/server/staff/tax';

import { money, number, useSubmit } from './staff-common';

/**
 * Bénéfice, impôts et compte de la Comptabilité : bandeau des chiffres (haut de page), calcul
 * détaillé et contrôle du compte (Fiche de compta), barème avec la tranche atteinte (Barème DOT).
 */

type Profit = AccountingView['profit'];
type Account = AccountingView['account'];
type Week = AccountingView['week'];
type SaveDotWeek = (input: { week: string; balance: string; note: string }) => Promise<StaffResult>;

const plural = (count: number, word: string) =>
  `${number.format(count)} ${word}${count > 1 ? 's' : ''}`;

const bracketLabel = (profit: Profit) =>
  profit.bracket
    ? `tranche ${money(profit.bracket.from)} → ${money(profit.bracket.to)}`
    : `sous le seuil de ${money(TAX_BRACKETS[0]!.from)}`;

/** Écart avec la semaine passée : flèche et pourcentage, rien si la semaine passée est à 0. */
function Trend({ now, before }: { now: number; before: number }) {
  if (!before) return null;
  const change = Math.round(((now - before) / Math.abs(before)) * 100);
  const arrow = change > 0 ? '↑' : change < 0 ? '↓' : '=';
  return (
    <dd className="dot-trend" title={`Semaine passée : ${money(before)}`}>
      {arrow} {change > 0 ? '+' : ''}
      {change} % <span>vs sem. passée</span>
    </dd>
  );
}

/** Bandeau : les cinq chiffres de la semaine, impôts mis en avant, comparés à la semaine passée. */
export function DotSummary({ profit }: { profit: Profit }) {
  const { previous } = profit;
  const capShare = Math.min(100, Math.round((profit.deductible / DEDUCTIBLE_CAP) * 100));
  return (
    <dl className="dot-summary">
      <div>
        <dt>CA brut</dt>
        <dd>{money(profit.revenue)}</dd>
        <dd className="dot-summary-note">{plural(profit.salaried, 'salarié')}</dd>
        <Trend now={profit.revenue} before={previous.revenue} />
      </div>
      <div>
        <dt>Dépenses déductibles</dt>
        <dd>{money(profit.deductible)}</dd>
        <dd className="dot-summary-note dot-cap">
          <span className="dot-cap-bar" aria-hidden="true">
            <span style={{ width: `${capShare}%` }} />
          </span>
          <span className="dot-cap-text">{capShare} % du plafond</span>
        </dd>
        <Trend now={profit.deductible} before={previous.deductible} />
      </div>
      <div>
        <dt>Bénéfice</dt>
        <dd className={toneOf(profit.profit)}>{money(profit.profit)}</dd>
        <dd className="dot-summary-note">
          {profit.bracket ? bracketLabel(profit) : 'sous le seuil d’imposition'}
        </dd>
        <Trend now={profit.profit} before={previous.profit} />
      </div>
      <div className="dot-summary-tax">
        <dt>Impôts à payer</dt>
        <dd>{money(profit.tax)}</dd>
        <dd className="dot-summary-note">taux {profit.rate} %</dd>
        <Trend now={profit.tax} before={previous.tax} />
      </div>
      <div>
        <dt>Reste après primes</dt>
        <dd className={profit.afterBonuses < 0 ? 'loss' : undefined}>
          {money(profit.afterBonuses)}
        </dd>
        <dd className="dot-summary-note">primes {money(profit.bonuses)}</dd>
        <Trend now={profit.afterBonuses} before={previous.afterBonuses} />
      </div>
    </dl>
  );
}

/** Couleur d'un résultat : vert en gain, rouge en perte. */
type Tone = 'gain' | 'loss';
const toneOf = (value: number): Tone | undefined =>
  value > 0 ? 'gain' : value < 0 ? 'loss' : undefined;

function CalcRow({
  sign,
  label,
  note,
  value,
  strong,
  tone,
}: {
  sign: string;
  label: string;
  note?: string;
  value: string;
  strong?: boolean;
  tone?: Tone | undefined;
}) {
  return (
    <div className={['dot-row', strong ? 'strong' : '', tone ?? ''].filter(Boolean).join(' ')}>
      <span className="dot-sign" aria-hidden="true">
        {sign}
      </span>
      <span className="dot-label">
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      <span className="dot-value">{value}</span>
    </div>
  );
}

/** Calcul détaillé, ligne à ligne, avec les plafonds de la tranche. */
function DotDetail({ profit }: { profit: Profit }) {
  const [open, setOpen] = useState(true);
  const ceilings: [string, number][] = [
    ['Salaire employé', profit.bracket?.salaryEmployee ?? 0],
    ['Salaire patron', profit.bracket?.salaryBoss ?? 0],
    ['Prime employé', profit.bracket?.primeEmployee ?? 0],
    ['Prime patron', profit.bracket?.primeBoss ?? 0],
  ];
  return (
    <section className="dot-detail" aria-labelledby="dot-detail-title">
      <div className="dot-detail-head">
        <h3 id="dot-detail-title">Calcul détaillé</h3>
        <button
          className="dot-detail-toggle"
          type="button"
          aria-expanded={open}
          aria-controls="dot-detail-body"
          onClick={() => setOpen(!open)}
        >
          {open ? 'Masquer' : 'Afficher'}
        </button>
      </div>
      {open ? (
        <div id="dot-detail-body">
          <CalcRow
            sign=""
            label="CA brut"
            note={`fiche du jeu ${money(profit.employeeRevenue)} + Déclaration ${money(profit.income)}`}
            value={money(profit.revenue)}
          />
          <CalcRow
            sign="−"
            label="Dépenses déductibles"
            note={`salaires ${money(profit.salaries)} + Déclaration ${money(profit.expenses)}${
              profit.capped ? ` · plafonnées à ${money(DEDUCTIBLE_CAP)}` : ''
            }`}
            value={money(profit.deductible)}
          />
          <CalcRow
            sign="="
            label="Bénéfice"
            value={money(profit.profit)}
            strong
            tone={toneOf(profit.profit)}
          />
          <CalcRow
            sign="×"
            label="Taux appliqué"
            note={bracketLabel(profit)}
            value={`${profit.rate} %`}
          />
          <div className="dot-tax">
            <CalcRow sign="=" label="Impôts à payer" value={money(profit.tax)} strong />
          </div>
          <CalcRow sign="−" label="Primes" value={money(profit.bonuses)} />
          <CalcRow
            sign="="
            label="Reste après primes"
            value={money(profit.afterBonuses)}
            strong
            tone={profit.afterBonuses < 0 ? 'loss' : undefined}
          />
          {profit.afterBonuses < 0 ? (
            <p className="dot-alert" role="status">
              Les dépenses, les impôts et les primes dépassent le CA de la semaine.
            </p>
          ) : null}

          <p className="dot-detail-eyebrow">Plafonds de la tranche</p>
          <dl className="dot-ceilings">
            {ceilings.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{money(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="dot-detail-note">
            Patron : salaire et prime « patron ». Co-Patron : salaire et prime « employé ».
          </p>
        </div>
      ) : null}
    </section>
  );
}

const balanceText = (value: number | null) => (value === null ? '' : number.format(value));

/**
 * Contrôle du compte par la DOT : solde attendu (solde réel de la semaine passée + CA − dépenses −
 * primes − salaires − retraits), solde réel saisi chaque semaine, écart, note pour la DOT.
 */
function AccountControl({
  account,
  week,
  save,
}: {
  account: Account;
  week: Week;
  save: SaveDotWeek;
}) {
  const submit = useSubmit();
  const [balance, setBalance] = useState(balanceText(account.balance));
  const [note, setNote] = useState(account.note);
  const [seen, setSeen] = useState(account);
  const [saving, setSaving] = useState(false);
  if (seen !== account) {
    // Nouvelles données du serveur (enregistrement, autre appareil) : elles font foi.
    setSeen(account);
    setBalance(balanceText(account.balance));
    setNote(account.note);
  }
  const changed = balance !== balanceText(account.balance) || note.trim() !== account.note;
  const last = week.number > 1 ? `S${week.number - 1}` : 'semaine passée';
  const here = `S${week.number}`;
  const onSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    await submit(() => save({ week: week.key, balance, note }), 'Solde et note enregistrés.');
    setSaving(false);
  };
  return (
    <form className="dot-detail dot-account" aria-labelledby="dot-account-title" onSubmit={onSave}>
      <div className="dot-detail-head">
        <h3 id="dot-account-title">Contrôle du compte</h3>
      </div>
      {account.previousBalance === null ? (
        <p className="dot-declaration missing">
          Solde réel de la {last} pas encore saisi : il sert de départ.{' '}
          <Link href={`/app/accounting?week=${account.previousWeek}&tab=sheet`}>
            Le saisir dans la {last} →
          </Link>
        </p>
      ) : null}
      <CalcRow
        sign=""
        label={`Solde réel ${last}`}
        value={account.previousBalance === null ? '—' : money(account.previousBalance)}
      />
      <CalcRow sign="+" label={`CA total ${here}`} value={money(account.revenue)} />
      <CalcRow
        sign="−"
        label="Dépenses de la Déclaration"
        note="« #1 », montant payé, sans les salaires"
        value={money(account.expenses)}
      />
      <CalcRow sign="−" label="Primes" value={money(account.bonuses)} />
      <CalcRow
        sign="−"
        label="Salaires ¼ h"
        note="colonne de la fiche de compta"
        value={money(account.salaries)}
      />
      <CalcRow
        sign="−"
        label="Salaires"
        note="colonne « Salaire » de la fiche"
        value={money(account.fixedSalaries)}
      />
      <CalcRow
        sign="−"
        label="Retraits"
        note="Déclaration, « #2 » (hors bénéfice)"
        value={money(account.withdrawals)}
      />
      <div className="dot-tax">
        <CalcRow
          sign="="
          label={`Solde attendu ${here}`}
          value={account.expected === null ? '—' : money(account.expected)}
          strong
        />
      </div>

      <label className="dot-statement">
        <span>Solde réel du compte (fin de {here})</span>
        <input
          type="text"
          inputMode="numeric"
          placeholder="Ex. 6 124 382"
          value={balance}
          onChange={(event) => setBalance(event.target.value)}
        />
      </label>
      {account.gap !== null ? (
        <CalcRow
          sign="="
          label="Écart réel − attendu"
          note="normal avec le blanchiment : à expliquer dans la note si besoin"
          value={`${account.gap > 0 ? '+' : ''}${money(account.gap)}`}
          strong
        />
      ) : null}
      <label className="dot-statement">
        <span>Note pour le DOT</span>
        <textarea
          rows={3}
          maxLength={2000}
          placeholder="Contexte de la semaine, explication d’un écart…"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <div className="dot-account-actions">
        <button className="button primary" type="submit" disabled={saving || !changed}>
          {saving ? 'Enregistrement…' : 'Enregistrer le solde et la note'}
        </button>
      </div>
    </form>
  );
}

/** Ce que la Déclaration de la semaine apporte au calcul, ou qu'elle manque. */
export function DeclarationNote({ profit }: { profit: Profit }) {
  const { declaration } = profit;
  if (!declaration.saved) {
    return (
      <p className="dot-declaration missing" role="status">
        Relevé de la semaine pas encore collé : ses factures et ses dépenses déductibles comptent
        pour 0 $. Colle-le depuis un onglet de la Déclaration (« Coller le relevé »).
      </p>
    );
  }
  const apart: string[] = [];
  if (declaration.withdrawals) apart.push(`retraits #2 ${money(declaration.withdrawals)}`);
  if (declaration.grants) apart.push(`subventions ${money(declaration.grants)}`);
  if (declaration.paid) apart.push(`salaires et primes du relevé ${money(declaration.paid)}`);
  return (
    <p className="dot-declaration">
      <strong>Déclaration prise en compte</strong> : {plural(declaration.incomeLines, 'facture')} (
      {money(profit.income)}) dans le CA, {plural(declaration.deductibleLines, 'dépense')}{' '}
      déductible{declaration.deductibleLines > 1 ? 's' : ''} ({money(profit.expenses)}, à la part de
      leur catégorie).
      {apart.length ? ` Hors calcul : ${apart.join(', ')}.` : ''}
    </p>
  );
}

/**
 * Fiche de compta : la fiche du jeu (`children`) à côté du calcul détaillé et du contrôle du
 * compte. Le bandeau des chiffres est en haut de la page (`DotSummary`).
 */
export function SheetWithDot({
  profit,
  account,
  week,
  save,
  children,
}: {
  profit: Profit;
  account: Account;
  week: Week;
  save: SaveDotWeek;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="sheet-layout">
        <div className="sheet-main">{children}</div>
        <aside className="dot-side" aria-label="Bénéfice, impôts et compte">
          <DotDetail profit={profit} />
          <AccountControl account={account} week={week} save={save} />
        </aside>
      </div>
    </>
  );
}

/** Onglet « Barème DOT » : le barème, tranche de la semaine surlignée. */
export function DotPanel({ profit }: { profit: Profit }) {
  return (
    <>
      <p className="eyebrow">BARÈME DOT 2026 · LS NORD</p>
      <h2>Barème DOT</h2>
      <div className="dot-brackets-only">
        <div className="dot-brackets-side">
          <p className="form-note">
            Le salaire du Patron et du Co-Patron est lui-même déduit : le site retient la tranche la
            plus haute qui tient une fois ces salaires déduits. Calcul fait avec la fiche du jeu et
            la Déclaration de la semaine. Ta tranche est surlignée.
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
                    className={profit.bracket?.from === row.from ? 'dot-current' : undefined}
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
        </div>
      </div>
    </>
  );
}
