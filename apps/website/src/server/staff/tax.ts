/**
 * Barème DOT 2026 (LS Nord) : la tranche du bénéfice de la semaine donne la prime maximale du
 * Patron et du Co-Patron (compté comme employé). Le site la calcule seul à partir de la fiche du
 * jeu, de la Déclaration et des salaires fixes des grades.
 *
 * Bénéfice = CA brut − dépenses déductibles.
 * - CA brut : CA des employés (colonne « Total entreprise » de la fiche du jeu) + « Factures &
 *   encaissements » de la Déclaration.
 * - Dépenses déductibles : onglet « Dépenses déductibles » de la Déclaration (à la part indiquée par
 *   la catégorie : dons 30 %, paniers repas 50 %…) + salaire fixe de chaque employé (pas les
 *   primes), le tout plafonné à 2 000 000 $.
 *
 * Impôts = bénéfice × taux de sa tranche (aucun sous 100 $). Les primes ne sont pas déductibles :
 * elles se retirent après les impôts.
 */

export interface TaxBracket {
  from: number;
  to: number;
  rate: number;
  salaryEmployee: number;
  salaryBoss: number;
  primeEmployee: number;
  primeBoss: number;
}

const bracket = (
  from: number,
  to: number,
  rate: number,
  salaryEmployee: number,
  salaryBoss: number,
  primeEmployee: number,
  primeBoss: number,
): TaxBracket => ({ from, to, rate, salaryEmployee, salaryBoss, primeEmployee, primeBoss });

export const TAX_BRACKETS: readonly TaxBracket[] = [
  bracket(100, 9_999, 6, 5_000, 8_000, 2_500, 4_000),
  bracket(10_000, 29_999, 8, 10_000, 15_000, 5_000, 7_500),
  bracket(30_000, 49_999, 13, 20_000, 25_000, 10_000, 12_500),
  bracket(50_000, 99_999, 18, 35_000, 40_000, 17_500, 20_000),
  bracket(100_000, 249_999, 20, 55_000, 60_000, 27_500, 30_000),
  bracket(250_000, 449_999, 24, 65_000, 70_000, 32_500, 35_000),
  bracket(450_000, 599_999, 26, 75_000, 80_000, 37_500, 40_000),
  bracket(600_000, 899_999, 29, 85_000, 90_000, 42_500, 45_000),
  bracket(900_000, 1_499_999, 32, 95_000, 100_000, 47_500, 50_000),
  bracket(1_500_000, 1_799_999, 35, 105_000, 110_000, 52_500, 55_000),
  bracket(1_800_000, 2_499_999, 39, 115_000, 125_000, 57_500, 62_500),
  bracket(2_500_000, 4_999_999, 42, 145_000, 150_000, 72_500, 75_000),
  bracket(5_000_000, 99_000_000, 45, 155_000, 170_000, 77_500, 85_000),
];

export const DEDUCTIBLE_CAP = 2_000_000;

/** Tranche du bénéfice ; null en dessous de 100 $ (aucune prime). Au-delà du barème : la dernière. */
export function bracketOf(profit: number): TaxBracket | null {
  if (profit < TAX_BRACKETS[0]!.from) return null;
  return TAX_BRACKETS.find((row) => profit <= row.to) ?? TAX_BRACKETS.at(-1)!;
}

/** Part déductible d'une catégorie : « (30 %) » dans son nom, sinon tout. */
export function deductibleShare(category: string | null) {
  const percent = /\((\d+)\s*%\)/.exec(category ?? '')?.[1];
  return percent ? Number(percent) / 100 : 1;
}

export interface ProfitInput {
  /** Colonne « Total entreprise » de la fiche du jeu, toutes lignes. */
  employeeRevenue: number;
  /** Onglet « Factures & encaissements » de la Déclaration. */
  income: number;
  /** Onglet « Dépenses déductibles », déjà à la part de chaque catégorie. */
  expenses: number;
  /**
   * Salaires versés si la semaine tombe dans la tranche `row` (sans les primes) : ceux de la
   * direction suivent la tranche, et tous sont plafonnés par elle (payroll.ts).
   */
  salaries: (row: TaxBracket | null) => number;
}

/**
 * Les salaires dépendent de la tranche (celui du Patron et du Co-Patron, et le plafond de tous),
 * mais ils sont eux-mêmes déduits du bénéfice. On retient la tranche la plus haute qui tient encore
 * une fois ses salaires déduits.
 */
export function weekProfit(input: ProfitInput) {
  const revenue = input.employeeRevenue + input.income;
  const settle = (row: TaxBracket | null) => {
    const leaderSalaries = {
      patron: row?.salaryBoss ?? 0,
      copatron: row?.salaryEmployee ?? 0,
    };
    const salaries = input.salaries(row);
    const total = input.expenses + salaries;
    const deductible = Math.min(DEDUCTIBLE_CAP, total);
    return { leaderSalaries, salaries, deductible, capped: total > DEDUCTIBLE_CAP };
  };
  let chosen: TaxBracket | null = null;
  for (const row of [...TAX_BRACKETS].reverse()) {
    const reached = bracketOf(revenue - settle(row).deductible);
    if (reached && reached.from >= row.from) {
      chosen = row;
      break;
    }
  }
  const settled = settle(chosen);
  const profit = revenue - settled.deductible;
  const rate = chosen?.rate ?? 0;
  return {
    employeeRevenue: input.employeeRevenue,
    income: input.income,
    expenses: input.expenses,
    revenue,
    salaries: settled.salaries,
    deductible: settled.deductible,
    capped: settled.capped,
    profit,
    bracket: chosen,
    rate,
    tax: profit > 0 ? Math.round((profit * rate) / 100) : 0,
    /** Patron : salaire et prime « max patron » ; Co-Patron : « max employé ». */
    leaderSalaries: settled.leaderSalaries,
    primes: { patron: chosen?.primeBoss ?? 0, copatron: chosen?.primeEmployee ?? 0 },
  };
}
export type WeekProfit = ReturnType<typeof weekProfit>;

/**
 * Marge avant la tranche suivante : le bénéfice qu'il reste avant d'y passer et son taux. Approché :
 * la tranche change aussi le salaire déductible de la direction. Null en dernière tranche.
 */
export function bracketMargin(profit: number) {
  const next = TAX_BRACKETS.find((row) => row.from > profit);
  return next ? { remaining: next.from - profit, rate: next.rate } : null;
}
