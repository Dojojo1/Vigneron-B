import { describe, expect, it } from 'vitest';

import { accountAfterPay, accountCheck, parseBalance } from './dot-week';

describe('DOT account check', () => {
  it('reads a typed balance, spaces, dollar sign and minus included', () => {
    expect(parseBalance('6 124 382')).toBe(6_124_382);
    expect(parseBalance('6\u202f124\u00a0382 $')).toBe(6_124_382);
    expect(parseBalance('−12 000')).toBe(-12_000);
    expect(parseBalance('  ')).toBeNull();
    expect(parseBalance('6,5 M')).toBe('invalid');
  });

  it('expects last week balance + revenue − expenses − primes − both salaries − withdrawals', () => {
    const check = accountCheck({
      previousBalance: 5_000_000,
      revenue: 1_470_825,
      expenses: 100_000,
      bonuses: 635_319,
      salaries: 458_743,
      fixedSalaries: 175_000,
      withdrawals: 245_289,
      balance: 5_100_000,
    });
    // 5 000 000 + 1 470 825 − 100 000 − 635 319 − 458 743 − 175 000 − 245 289.
    expect(check.expected).toBe(4_856_474);
    // Écart normal avec le blanchiment : montré tel quel.
    expect(check.gap).toBe(243_526);
  });

  it('gives no expected balance without last week balance, and no gap without this week one', () => {
    const base = {
      revenue: 10,
      expenses: 0,
      bonuses: 0,
      salaries: 0,
      fixedSalaries: 0,
      withdrawals: 0,
    };
    expect(accountCheck({ ...base, previousBalance: null, balance: 100 })).toMatchObject({
      expected: null,
      gap: null,
    });
    expect(accountCheck({ ...base, previousBalance: 100, balance: null })).toMatchObject({
      expected: 110,
      gap: null,
    });
  });
});

describe('account after pay', () => {
  it('takes the salaries, primes and DOT tax off the real balance', () => {
    expect(
      accountAfterPay({ balance: 1_000_000, salaries: 200_000, primes: 200_000, tax: 200_000 }),
    ).toMatchObject({ out: 600_000, remaining: 400_000 });
  });

  it('gives nothing without a real balance', () => {
    expect(accountAfterPay({ balance: null, salaries: 1, primes: 2, tax: 3 })).toMatchObject({
      out: 6,
      remaining: null,
    });
  });
});
