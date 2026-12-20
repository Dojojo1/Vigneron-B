'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

import type { AccountingView } from '@/server/staff/views';

import { DEDUCTIBLE_CAP, TAX_BRACKETS } from '@/server/staff/tax';

import { money, number } from './staff-common';

/**
 * Onglet « Barème DOT » de la Comptabilité : bénéfice, impôts et reste de la semaine (bandeau de
 * chiffres et calcul détaillé), puis le barème avec la tranche atteinte.
 */

type Profit = AccountingView['profit'];

const plural = (count: number, word: string) =>
  `${number.format(count)} ${word}${count > 1 ? 's' : ''}`;

const bracketLabel = (profit: Profit) =>
  profit.bracket
    ? `tranche ${money(profit.bracket.from)} → ${money(profit.bracket.to)}`
    : `sous le seuil de ${money(TAX_BRACKETS[0]!.from)}`;

/** Bandeau : les cinq chiffres de la semaine, impôts mis en avant. */
function DotSummary({ profit }: { profit: Profit }) {
  const capShare = Math.min(100, Math.round((profit.deductible / DEDUCTIBLE_CAP) * 100));
  return (
    <dl className="dot-summary">
      <div>
        <dt>CA brut</dt>
        <dd>{money(profit.revenue)}</dd>
        <dd className="dot-summary-note">{plural(profit.salaried, 'salarié')}</dd>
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
      </div>
      <div>
        <dt>Bénéfice</dt>
        <dd className={toneOf(profit.profit)}>{money(profit.profit)}</dd>
        <dd className="dot-summary-note">
          {profit.bracket ? bracketLabel(profit) : 'sous le seuil d’imposition'}
        </dd>
      </div>
      <div className="dot-summary-tax">
        <dt>Impôts à payer</dt>
        <dd>{money(profit.tax)}</dd>
        <dd className="dot-summary-note">taux {profit.rate} %</dd>
      </div>
      <div>
        <dt>Reste après primes</dt>
        <dd className={profit.afterBonuses < 0 ? 'loss' : undefined}>
          {money(profit.afterBonuses)}
        </dd>
        <dd className="dot-summary-note">primes {money(profit.bonuses)}</dd>
      </div>
    </dl>
  );
}

/** Saisie de la semaine gardée dans ce navigateur (relevé du compte, note pour le DOT). */
const WEEK_VALUE_EVENT = 'heritage:dot-week-value';

function useWeekValue(key: string, clean: (text: string) => string = (text) => text) {
  const value = useSyncExternalStore(
    (notify) => {
      window.addEventListener(WEEK_VALUE_EVENT, notify);
      window.addEventListener('storage', notify);
      return () => {
        window.removeEventListener(WEEK_VALUE_EVENT, notify);
        window.removeEventListener('storage', notify);
      };
    },
    () => {
      try {
        return localStorage.getItem(key) ?? '';
      } catch {
        return '';
      }
    },
    () => '',
  );
  const save = (text: string) => {
    const kept = clean(text);
    try {
      if (kept) localStorage.setItem(key, kept);
      else localStorage.removeItem(key);
    } catch {
      // Stockage refusé : la saisie n'est pas gardée.
    }
    window.dispatchEvent(new Event(WEEK_VALUE_EVENT));
  };
  return [value, save] as const;
}

/** Montant signé : le signe et les chiffres seulement. */
const signedDigits = (text: string) => text.replace(/[^\d-]/g, '');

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

/** Calcul détaillé, ligne à ligne, avec les plafonds de la tranche et le relevé du compte. */
function DotDetail({ profit, week }: { profit: Profit; week: string }) {
  const [open, setOpen] = useState(true);
  const [statement, setStatement] = useWeekValue(`heritage-bank-statement-${week}`, signedDigits);
  const [note, setNote] = useWeekValue(`heritage-dot-note-${week}`, (text) => text.slice(0, 2000));
  const balance = statement && statement !== '-' ? Number(statement) : null;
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

          <label className="dot-statement">
            <span>Relevé du compte bancaire (après salaires)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Ex. 6 124 382"
              value={balance === null ? statement : number.format(balance)}
              onChange={(event) => setStatement(event.target.value)}
            />
          </label>
          {balance !== null ? (
            <CalcRow
              sign="="
              label="Compte après impôts et primes"
              note={`relevé − impôts ${money(profit.tax)} − primes ${money(profit.bonuses)}`}
              value={money(balance - profit.tax - profit.bonuses)}
              strong
              tone={balance - profit.tax - profit.bonuses < 0 ? 'loss' : undefined}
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
        </div>
      ) : null}
    </section>
  );
}

/** Ce que la Déclaration de la semaine apporte au calcul, ou qu'elle manque. */
function DeclarationNote({ profit, week }: { profit: Profit; week: string }) {
  const { declaration } = profit;
  const href = `/app/declaration?week=${week}`;
  if (!declaration.saved) {
    return (
      <p className="dot-declaration missing" role="status">
        Déclaration de la semaine pas encore collée : ses factures et ses dépenses déductibles
        comptent pour 0 $. <Link href={href}>Coller le relevé dans la Déclaration →</Link>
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
      {apart.length ? ` Hors calcul : ${apart.join(', ')}.` : ''}{' '}
      <Link href={href}>Voir la Déclaration →</Link>
    </p>
  );
}

export function DotPanel({ profit, week }: { profit: Profit; week: string }) {
  return (
    <>
      <p className="eyebrow">BARÈME DOT 2026 · LS NORD</p>
      <h2>Bénéfice et impôts de la semaine</h2>
      <DotSummary profit={profit} />
      <DeclarationNote profit={profit} week={week} />
      <div className="dot-layout">
        <DotDetail profit={profit} week={week} />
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
