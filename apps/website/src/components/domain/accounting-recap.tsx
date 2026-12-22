'use client';

import type { DeclarationView } from '@/server/staff/declaration';
import type { AccountingView } from '@/server/staff/views';

import { DEDUCTIBLE_CAP } from '@/server/staff/tax';

import { DeclarationNote } from './dot-panel';
import { money, number } from './staff-common';
import type { TabPanelProps } from './tabs';

/**
 * Onglet « Récapitulatif » de la Comptabilité : la paie, le compte, la marge avant la tranche
 * d'impôts suivante, les ventes et les meilleurs vendeurs, puis ce qu'il reste à faire, chaque point
 * menant à son onglet.
 */

export type RecapTarget = 'sheet' | 'payouts' | 'check' | 'income' | 'control';

interface Todo {
  label: string;
  detail: string;
  done: boolean;
  target: RecapTarget;
}

const sum = <T,>(items: readonly T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0);

function Figure({ label, value, tone }: { label: string; value: string; tone?: 'gain' | 'loss' }) {
  return (
    <div className="recap-figure">
      <dt>{label}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  );
}

export function AccountingRecap({
  data,
  declaration,
  paid,
  panel,
  open,
}: {
  data: AccountingView;
  declaration: DeclarationView | null;
  paid: ReadonlySet<string>;
  panel: TabPanelProps;
  open: (target: RecapTarget) => void;
}) {
  const { lines } = data.sheet;
  const toPay = lines.filter((line) => line.pay > 0);
  const paidCount = toPay.filter((line) => paid.has(line.key)).length;
  const payTotal = sum(lines, (line) => line.pay);
  const carried = sum(lines, (line) => line.carryOut.salary + line.carryOut.prime);
  const paidShare = toPay.length ? Math.round((paidCount / toPay.length) * 100) : 0;
  const { account, totals } = data;
  const { afterPay } = account;
  const { margin } = data.profit;
  const sellers = [...lines]
    .filter((line) => line.company > 0)
    .sort((a, b) => b.company - a.company)
    .slice(0, 5);
  const best = sellers[0]?.company ?? 0;
  const leftWithCarry = lines.filter((line) => line.leftWithCarry).length;
  const toControl = declaration
    ? declaration.missing.length +
      declaration.lines.filter((line) => !line.deleted && !line.log && line.amount < 0).length
    : 0;

  const todos: Todo[] = [
    {
      label: 'Fiche du jeu',
      detail: data.sheet.savedAt ? 'collée' : 'à coller dans « Fiche de compta »',
      done: Boolean(data.sheet.savedAt),
      target: 'sheet',
    },
    ...(declaration
      ? [
          {
            label: 'Relevé de la déclaration',
            detail: declaration.savedAt ? 'collé' : 'à coller depuis un onglet de la Déclaration',
            done: Boolean(declaration.savedAt),
            target: 'income' as const,
          },
        ]
      : []),
    {
      label: 'Solde réel du compte',
      detail:
        account.balance === null ? 'à saisir dans « Fiche de compta »' : money(account.balance),
      done: account.balance !== null,
      target: 'sheet',
    },
    {
      label: 'Paie versée',
      detail: toPay.length ? `${paidCount} sur ${toPay.length}` : 'personne à payer',
      done: paidCount === toPay.length,
      target: 'payouts',
    },
    ...(declaration && toControl
      ? [
          {
            label: 'Lignes à contrôler',
            detail: `${toControl} entre le relevé et les logs`,
            done: false,
            target: 'control' as const,
          },
        ]
      : []),
    ...(leftWithCarry
      ? [
          {
            label: 'Départs avec un report',
            detail: `${leftWithCarry} à décider`,
            done: false,
            target: 'sheet' as const,
          },
        ]
      : []),
    ...(data.toCheck.length
      ? [
          {
            label: 'Logs non reconnus',
            detail: `${data.toCheck.length} à lire`,
            done: false,
            target: 'check' as const,
          },
        ]
      : []),
  ];
  const left = todos.filter((todo) => !todo.done).length;

  return (
    <section className="panel journal-panel recap" {...panel}>
      <div className="recap-head">
        <div>
          <p className="eyebrow">SEMAINE {data.week.number}</p>
          <h2>Récapitulatif</h2>
        </div>
        <p className="recap-status" role="status">
          {left ? `${left} point${left > 1 ? 's' : ''} à régler` : 'Tout est en ordre'}
        </p>
      </div>

      <article className="recap-card recap-after-pay">
        <h3>Reste sur le compte après la paie et la DOT</h3>
        <p
          className={`recap-big ${afterPay.remaining === null ? '' : afterPay.remaining < 0 ? 'loss' : 'gain'}`}
        >
          {afterPay.remaining === null ? '—' : money(afterPay.remaining)}
        </p>
        <p className="recap-caption">
          {afterPay.remaining === null
            ? 'Saisis le solde réel du compte dans « Fiche de compta » pour le calcul'
            : 'solde réel − salaires − primes − impôt DOT de la semaine'}
        </p>
        <dl>
          <Figure
            label="Solde réel du compte"
            value={afterPay.balance === null ? '—' : money(afterPay.balance)}
          />
          <Figure label="− Salaires à verser" value={money(afterPay.salaries)} />
          <Figure label="− Primes à verser" value={money(afterPay.primes)} />
          <Figure label="− Impôt DOT" value={money(afterPay.tax)} />
          <Figure label="Total qui sort du compte" value={money(afterPay.out)} tone="loss" />
        </dl>
      </article>

      <div className="recap-grid">
        <article className="recap-card recap-pay">
          <h3>Paie de la semaine</h3>
          <p className="recap-big">{money(payTotal)}</p>
          <div
            className="recap-progress"
            role="progressbar"
            aria-label="Paie versée"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={paidShare}
          >
            <span style={{ width: `${paidShare}%` }} />
          </div>
          <p className="recap-caption">
            {toPay.length
              ? `${paidCount} sur ${toPay.length} versé${paidCount > 1 ? 's' : ''}`
              : 'Personne à payer'}
          </p>
          <dl>
            <Figure label="Salaires" value={money(sum(lines, (line) => line.salary))} />
            <Figure label="Primes" value={money(sum(lines, (line) => line.total))} />
            <Figure label="Reporté à la semaine suivante" value={money(carried)} />
            <Figure label="Versé dans le jeu" value={money(totals.salaries)} />
          </dl>
        </article>

        <article className="recap-card">
          <h3>Contrôle du compte</h3>
          <p
            className={`recap-big ${account.gap === null ? '' : account.gap < 0 ? 'loss' : 'gain'}`}
          >
            {account.gap === null ? '—' : `${account.gap > 0 ? '+' : ''}${money(account.gap)}`}
          </p>
          <p className="recap-caption">
            {account.gap === null
              ? account.balance === null
                ? 'Solde réel pas encore saisi'
                : 'Solde de la semaine passée manquant'
              : 'écart entre le solde réel et le solde attendu'}
          </p>
          <dl>
            <Figure
              label="Solde attendu"
              value={account.expected === null ? '—' : money(account.expected)}
            />
            <Figure
              label="Solde réel"
              value={account.balance === null ? '—' : money(account.balance)}
            />
            <Figure
              label="Solde de la semaine passée"
              value={account.previousBalance === null ? '—' : money(account.previousBalance)}
            />
          </dl>
        </article>

        <article className="recap-card">
          <h3>Avant la tranche suivante</h3>
          <p className="recap-big">{margin ? money(margin.remaining) : '—'}</p>
          <p className="recap-caption">
            {margin
              ? `de bénéfice avant de passer à ${margin.rate} % d’impôts (environ)`
              : 'Dernière tranche du barème atteinte'}
          </p>
          <dl>
            <Figure label="Taux de la semaine" value={`${data.profit.rate} %`} />
            <Figure
              label="Dépenses déductibles encore possibles"
              value={money(Math.max(0, DEDUCTIBLE_CAP - data.profit.deductible))}
            />
            <Figure label="Plafond déductible" value={money(DEDUCTIBLE_CAP)} />
          </dl>
        </article>
      </div>

      <div className="recap-grid recap-grid-wide">
        <article className="recap-card">
          <h3>Meilleurs vendeurs</h3>
          <p className="recap-caption recap-sales">
            Ventes de vin (société) : <strong>{money(totals.wineCompany)}</strong> ·{' '}
            {number.format(totals.bottles)} bouteilles
          </p>
          {sellers.length ? (
            <ol className="recap-sellers">
              {sellers.map((line) => (
                <li key={line.key}>
                  <span className="recap-seller-name">
                    {line.name}
                    <small>{line.rank || '—'}</small>
                  </span>
                  <span className="recap-seller-bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(4, (line.company / best) * 100)}%` }} />
                  </span>
                  <strong>{money(line.company)}</strong>
                </li>
              ))}
            </ol>
          ) : (
            <p className="recap-caption">
              Les ventes apparaissent une fois la fiche du jeu collée.
            </p>
          )}
        </article>

        <article className="recap-card">
          <h3>À faire cette semaine</h3>
          <ul className="recap-todos">
            {todos.map((todo) => (
              <li key={todo.label}>
                <button
                  type="button"
                  className={todo.done ? 'done' : undefined}
                  onClick={() => open(todo.target)}
                >
                  <span className="recap-todo-mark" aria-hidden="true">
                    {todo.done ? '✓' : '!'}
                  </span>
                  <span className="recap-todo-text">
                    <strong>{todo.label}</strong>
                    <small>{todo.detail}</small>
                  </span>
                  <span className="recap-todo-go" aria-hidden="true">
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </article>
      </div>

      <DeclarationNote profit={data.profit} />
    </section>
  );
}
