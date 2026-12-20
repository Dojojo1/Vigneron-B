import { describe, expect, it } from 'vitest';

import { bracketMargin, bracketOf, deductibleShare, TAX_BRACKETS, weekProfit } from './tax';

describe('DOT 2026 brackets', () => {
  it('finds the bracket of the weekly profit, edges included', () => {
    expect(bracketOf(99)).toBeNull();
    expect(bracketOf(100)?.rate).toBe(6);
    expect(bracketOf(9_999)?.rate).toBe(6);
    expect(bracketOf(10_000)?.rate).toBe(8);
    expect(bracketOf(249_999)?.primeBoss).toBe(30_000);
    expect(bracketOf(250_000)?.primeBoss).toBe(35_000);
    expect(bracketOf(150_000_000)?.rate).toBe(45);
  });

  it('reads the deductible share from the category', () => {
    expect(deductibleShare('Dons aux associations (30 %)')).toBe(0.3);
    expect(deductibleShare('Paniers repas / menus employés (50 %)')).toBe(0.5);
    expect(deductibleShare('Essence')).toBe(1);
    expect(deductibleShare(null)).toBe(1);
  });

  it('computes the profit and the primes of the Patron and the Co-Patron', () => {
    // CA brut 300 000 + 50 000 ; déductible 40 000 + 60 000 : bénéfice 250 000 → 24 %.
    const result = weekProfit({
      employeeRevenue: 300_000,
      income: 50_000,
      expenses: 40_000,
      salaries: () => 60_000,
    });
    expect(result).toMatchObject({
      revenue: 350_000,
      deductible: 100_000,
      profit: 250_000,
      capped: false,
      primes: { patron: 35_000, copatron: 32_500 },
      rate: 24,
      tax: 60_000,
    });
  });

  it('caps the deductible expenses at 2 000 000 $ and gives no prime under 100 $', () => {
    const big = weekProfit({
      employeeRevenue: 3_000_000,
      income: 0,
      expenses: 2_500_000,
      salaries: () => 0,
    });
    expect(big).toMatchObject({ deductible: 2_000_000, capped: true, profit: 1_000_000 });
    expect(big.primes).toEqual({ patron: 50_000, copatron: 47_500 });
    const loss = weekProfit({
      employeeRevenue: 0,
      income: 0,
      expenses: 5_000,
      salaries: (row) => row?.salaryBoss ?? 0,
    });
    expect(loss.primes).toEqual({ patron: 0, copatron: 0 });
    expect(loss).toMatchObject({ profit: -5_000, rate: 0, tax: 0 });
    // Sous le seuil de 100 $ : aucun impôt.
    expect(
      weekProfit({
        employeeRevenue: 99,
        income: 0,
        expenses: 0,
        salaries: () => 0,
      }),
    ).toMatchObject({ profit: 99, rate: 0, tax: 0 });
  });

  it('pays the Patron and the Co-Patron the bracket salary, deducted before the bracket is set', () => {
    // 24 % donnerait 70 000 + 65 000 de salaires : bénéfice 115 000, trop bas pour 24 %.
    // 20 % : 60 000 + 55 000 de salaires, bénéfice 135 000, qui reste bien dans 20 %.
    const result = weekProfit({
      employeeRevenue: 300_000,
      income: 50_000,
      expenses: 40_000,
      salaries: (row) => 60_000 + (row?.salaryBoss ?? 0) + (row?.salaryEmployee ?? 0),
    });
    expect(result).toMatchObject({
      salaries: 175_000,
      deductible: 215_000,
      profit: 135_000,
      bracket: { rate: 20 },
      leaderSalaries: { patron: 60_000, copatron: 55_000 },
      primes: { patron: 30_000, copatron: 27_500 },
      tax: 27_000,
    });
  });
});

describe('margin before the next bracket', () => {
  it('counts the profit left before the next bracket and gives its rate', () => {
    expect(bracketMargin(1_613_500)).toEqual({ remaining: 186_500, rate: 39 });
    expect(bracketMargin(50)).toEqual({ remaining: 50, rate: 6 });
    expect(bracketMargin(99_999)).toEqual({ remaining: 1, rate: 20 });
  });

  it('has none in the last bracket', () => {
    expect(bracketMargin(TAX_BRACKETS.at(-1)!.from)).toBeNull();
  });
});
