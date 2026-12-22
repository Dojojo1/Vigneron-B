import { describe, expect, it } from 'vitest';

import { carryOutOf, payroll } from './payroll';
import type { SheetLine } from './sheet';
import { bracketOf } from './tax';

const line = (name: string, rank: string, values: Partial<SheetLine> = {}): SheetLine => ({
  name,
  rank,
  invoices: 0,
  runs: 0,
  sales: 0,
  company: 0,
  share: 0,
  salaries: 0,
  gameId: name,
  status: 'done',
  prime: 0,
  adjustment: 0,
  total: 0,
  salary: 0,
  pay: 0,
  key: name,
  added: false,
  hoursMissed: false,
  ...values,
});
const leaderOf = (rank: string | null) =>
  rank === 'Patron' ? ('patron' as const) : rank === 'Co-Patron' ? ('copatron' as const) : null;
// Tranche 600 000 → 899 999 : salaire max 85 000 / 90 000, prime max 42 500 / 45 000.
const row = bracketOf(627_105);

describe('payroll capped by the DOT brackets', () => {
  it('pays at most the bracket prime and carries the rest to next week, in the same box', () => {
    const [nelson] = payroll([line('Nelson', 'RH', { prime: 60_000 })], row, new Map(), leaderOf);
    expect(nelson).toMatchObject({
      total: 42_500,
      pay: 42_500,
      carryOut: { salary: 0, prime: 17_500 },
    });
    // Semaine suivante : Nelson commence avec 17 500 de prime, plafonnée à nouveau.
    const next = payroll(
      [line('Nelson', 'RH', { prime: 30_000 })],
      row,
      carryOutOf([nelson!]),
      leaderOf,
    );
    expect(next[0]).toMatchObject({
      carryIn: { prime: 17_500 },
      total: 42_500,
      carryOut: { prime: 5_000 },
    });
  });

  it('caps the salary, recruitments included, and gives the leaders the bracket amounts', () => {
    const lines = payroll(
      [
        line('Rh', 'RH', { salary: 50_000 + 9 * 5_000 }),
        line('Boss', 'Patron', { salary: 5_000 }),
        line('Co', 'Co-Patron', { adjustment: -2_500 }),
      ],
      row,
      new Map(),
      leaderOf,
    );
    expect(lines.map((paid) => [paid.salary, paid.total, paid.carryOut])).toEqual([
      [85_000, 0, { salary: 10_000, prime: 0 }],
      // Patron : salaire et prime « patron » ; son recrutement dépasse et part en report.
      [90_000, 45_000, { salary: 5_000, prime: 0 }],
      // Co-Patron : salaire et prime « employé », correction appliquée.
      [85_000, 40_000, { salary: 0, prime: 0 }],
    ]);
  });

  it('pays a leaver the carry within the bracket and flags the line', () => {
    const [gone] = payroll(
      [line('Gone', '', { status: 'left' })],
      row,
      new Map([['Gone', { salary: 0, prime: 50_000 }]]),
      leaderOf,
    );
    expect(gone).toMatchObject({
      total: 42_500,
      leftWithCarry: true,
      carryOut: { prime: 7_500 },
    });
  });

  it('replaces the computed salary with a hand-set one, still capped and carried', () => {
    const lines = [
      line('Vendeur', 'Vendeur', { salary: 30_000 }),
      line('Patron', 'Patron'),
      line('Recrue', 'Recrue', { salary: 10_000 }),
    ];
    const fixes = {
      salary: new Map([
        ['Vendeur', 50_000],
        ['Patron', 20_000],
        ['Recrue', 100_000],
      ]),
      prime: new Map<string, number>(),
    };
    const [seller, boss, recruit] = payroll(lines, row, new Map(), leaderOf, fixes);
    expect(seller).toMatchObject({ salary: 50_000, salaryComputed: 30_000, salaryFixed: 50_000 });
    // Le Patron touche le montant fixé à la place du maximum de sa tranche.
    expect(boss).toMatchObject({ salary: 20_000, salaryComputed: 90_000, salaryFixed: 20_000 });
    // Au-delà du plafond (85 000), le surplus est reporté comme d'habitude.
    expect(recruit).toMatchObject({ salary: 85_000, carryOut: { salary: 15_000, prime: 0 } });
  });

  it('sets a prime by hand, zero included, over the computed prime and correction', () => {
    const lines = [
      line('Vendeur', 'Vendeur', { prime: 40_000, adjustment: 5_000 }),
      line('Patron', 'Patron'),
      line('Recrue', 'Recrue', { prime: 10_000 }),
    ];
    const fixes = {
      salary: new Map<string, number>(),
      prime: new Map([
        ['Vendeur', 0],
        ['Patron', 0],
        ['Recrue', 25_000],
      ]),
    };
    const [seller, boss, recruit] = payroll(lines, row, new Map(), leaderOf, fixes);
    expect(seller).toMatchObject({ total: 0, primeFixed: 0, carryOut: { salary: 0, prime: 0 } });
    expect(boss).toMatchObject({ total: 0, primeFixed: 0 });
    expect(recruit).toMatchObject({ total: 25_000, primeFixed: 25_000 });
  });

  it('never pays a negative prime when a correction goes below zero', () => {
    const [low] = payroll(
      [line('Low', 'Vendeur', { prime: 10_000, adjustment: -30_000 })],
      row,
      new Map(),
      leaderOf,
    );
    expect(low).toMatchObject({ total: 0, carryOut: { salary: 0, prime: 0 } });
  });

  it('pays nothing under the brackets and carries everything', () => {
    const [low] = payroll(
      [line('Low', 'Vendeur', { salary: 20_000, prime: 10_000 })],
      null,
      new Map(),
      leaderOf,
    );
    expect(low).toMatchObject({ pay: 0, carryOut: { salary: 20_000, prime: 10_000 } });
  });
});

describe('payroll with the prime paid as salary', () => {
  const asSalary = (rank: string | null) => rank === 'Vendeur';
  const noFixes = { salary: new Map<string, number>(), prime: new Map<string, number>() };
  // Tranche 600 000 → 899 999 : salaire max employé 85 000, prime max 42 500.

  it('moves the prime into the salary up to the salary cap', () => {
    const [ana] = payroll(
      [line('Ana', 'Vendeur', { salary: 25_000, prime: 25_000 })],
      row,
      new Map(),
      leaderOf,
      noFixes,
      asSalary,
    );
    expect(ana).toMatchObject({ salary: 50_000, total: 0, pay: 50_000, primeMoved: 25_000 });
  });

  it('pays only the part above the salary cap as prime, still capped and carried', () => {
    const [ana] = payroll(
      [line('Ana', 'Vendeur', { salary: 25_000, prime: 110_000 })],
      row,
      new Map(),
      leaderOf,
      noFixes,
      asSalary,
    );
    expect(ana).toMatchObject({
      salary: 85_000,
      total: 42_500,
      primeMoved: 60_000,
      carryOut: { salary: 0, prime: 7_500 },
    });
  });

  it('leaves other grades unchanged', () => {
    const [bob] = payroll(
      [line('Bob', 'RH', { salary: 25_000, prime: 25_000 })],
      row,
      new Map(),
      leaderOf,
      noFixes,
      asSalary,
    );
    expect(bob).toMatchObject({ salary: 25_000, total: 25_000, primeMoved: 0 });
  });
});

describe('payroll with a carry cancelled by hand', () => {
  it('ignores the carry received and carries nothing more', () => {
    const [ana] = payroll(
      [line('Ana', 'Vendeur', { salary: 50_000 })],
      row,
      new Map([['Ana', { salary: 72_500, prime: 0 }]]),
      leaderOf,
      {
        salary: new Map(),
        prime: new Map(),
        dropCarry: { salary: new Set(['Ana']), prime: new Set() },
      },
    );
    expect(ana).toMatchObject({
      salary: 50_000,
      carryIn: { salary: 0, prime: 0 },
      carryOut: { salary: 0, prime: 0 },
      carryDropped: { salary: 72_500, prime: 0 },
    });
  });
});
