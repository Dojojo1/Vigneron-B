/**
 * Reste sur le compte une fois la paie versée et l'impôt payé à la DOT (Récapitulatif de la
 * Comptabilité) : solde du compte tapé maintenant − salaires et primes pas encore versés − impôt
 * DOT. Les lignes cochées « Versé » sont déjà sorties du compte : elles ne sont pas retirées une
 * seconde fois. Fonction pure, utilisée dans le navigateur.
 */

export interface PayLine {
  key: string;
  /** Salaire versé cette semaine (plafonné, report compris). */
  salary: number;
  /** Prime versée cette semaine (plafonnée, report compris). */
  total: number;
}

export function accountAfterPay(input: {
  /** Solde du compte tapé ; null s'il manque. */
  balance: number | null;
  lines: readonly PayLine[];
  /** Lignes déjà versées (case « Versé »). */
  paid: ReadonlySet<string>;
  /** Impôt de la semaine dû à la DOT. */
  tax: number;
}) {
  const sum = (pick: (line: PayLine) => number, done: boolean) =>
    input.lines
      .filter((line) => input.paid.has(line.key) === done)
      .reduce((total, line) => total + pick(line), 0);
  const salaries = sum((line) => line.salary, false);
  const primes = sum((line) => line.total, false);
  const alreadyPaid = sum((line) => line.salary + line.total, true);
  const out = salaries + primes + input.tax;
  return {
    salaries,
    primes,
    tax: input.tax,
    alreadyPaid,
    out,
    remaining: input.balance === null ? null : input.balance - out,
  };
}

/** Montant tapé (« 1 000 000 », « -12 000 $ ») ; vide ou illisible : null. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[\s\u00a0\u202f$.]/g, '').replace(/[−–]/g, '-');
  return /^-?\d{1,12}$/.test(cleaned) ? Number(cleaned) : null;
}
