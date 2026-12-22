import { describe, expect, it } from 'vitest';

import { accountAfterPay, parseAmount } from './account-after-pay';

const lines = [
  { key: 'a', salary: 100_000, total: 100_000 },
  { key: 'b', salary: 100_000, total: 100_000 },
];

describe('account after pay', () => {
  it('takes the salaries, primes and DOT tax off the typed balance', () => {
    expect(
      accountAfterPay({ balance: 1_000_000, lines, paid: new Set(), tax: 200_000 }),
    ).toMatchObject({ salaries: 200_000, primes: 200_000, out: 600_000, remaining: 400_000 });
  });

  it('does not take off again the lines already paid', () => {
    expect(
      accountAfterPay({ balance: 800_000, lines, paid: new Set(['a']), tax: 200_000 }),
    ).toMatchObject({ alreadyPaid: 200_000, out: 400_000, remaining: 400_000 });
  });

  it('gives nothing without a balance', () => {
    expect(accountAfterPay({ balance: null, lines, paid: new Set(), tax: 0 }).remaining).toBeNull();
  });

  it('reads typed amounts', () => {
    expect(parseAmount('1 000 000 $')).toBe(1_000_000);
    expect(parseAmount('-12.000')).toBe(-12_000);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});
