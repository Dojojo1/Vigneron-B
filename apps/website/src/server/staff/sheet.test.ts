import { describe, expect, it } from 'vitest';

import { mergeSheet, parseAccountingSheet, sheetText } from './sheet';

// Même forme que la tablette du jeu, avec de faux noms.
const SHEET = [
  'Nom\tRang\tFactures\tRuns\tVentes\tTotal entreprise\tPart employé\tSalaires\tHeures de service',
  'Nora Vale\tPatron\t78890\t500\t0\t79390\t34810\t52500\t8h34min',
  'Milo Hart\tSaisonnier\t0\t82490\t0\t82490\t164980\t146\t30h26min',
  'Ancien Gars\t-\t70\t9625\t0\t9695\t19280\t920\t4h16min',
  'TOTAL\t\t78960\t92615\t0\t171575\t219070\t53566',
].join('\n');

describe('accounting sheet', () => {
  it('reads each employee, ignores hours and the total line', () => {
    const { rows, skipped } = parseAccountingSheet(SHEET);
    expect(skipped).toBe(0);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      name: 'Nora Vale',
      rank: 'Patron',
      invoices: 78890,
      runs: 500,
      sales: 0,
      company: 79390,
      share: 34810,
      salaries: 52500,
    });
    expect(rows[2]).toMatchObject({ name: 'Ancien Gars', rank: '' });
  });

  it('reads columns by their header, in any order, with spaced amounts', () => {
    const { rows } = parseAccountingSheet(
      'Rang\tNom\tSalaires\tFactures\nVendeur\tMilo Hart\t1 200 $\t23 100',
    );
    expect(rows[0]).toMatchObject({
      name: 'Milo Hart',
      rank: 'Vendeur',
      salaries: 1200,
      invoices: 23100,
    });
  });

  it('works without a header, in the game order', () => {
    const { rows } = parseAccountingSheet('Milo Hart\tVendeur\t23100\t0\t0\t23100\t9900\t4850');
    expect(rows[0]).toMatchObject({ invoices: 23100, share: 9900, salaries: 4850 });
  });

  it('adds the quota and prime, and the employees missing from the sheet', () => {
    const { rows } = parseAccountingSheet(SHEET);
    const lines = mergeSheet(
      rows,
      [
        {
          gameId: '1',
          name: 'milo hart',
          grade: 'Saisonnier',
          status: 'done',
          bonus: { computed: 10000, adjustment: -500, total: 9500 },
        },
        {
          // Encore connu du site, mais sans rang sur la fiche : démission à 0 %.
          gameId: '3',
          name: 'Ancien Gars',
          grade: 'Saisonnier',
          status: 'done',
          bonus: { computed: 8000, adjustment: 0, total: 8000 },
        },
        {
          gameId: '2',
          name: 'Absent Fiche',
          grade: 'Saisonnier',
          status: 'no-service',
          bonus: { computed: 0, adjustment: 0, total: 0 },
        },
      ],
      undefined,
      (grade) => (grade === 'Saisonnier' ? 25000 : 0),
    );
    expect(lines.map((line) => [line.name, line.status, line.total, line.added])).toEqual([
      ['Nora Vale', null, 0, false],
      ['Milo Hart', 'done', 9500, false],
      ['Ancien Gars', 'left', 0, false],
      ['Absent Fiche', 'no-service', 0, true],
    ]);
    const text = sheetText(lines).split('\n');
    expect(text).toHaveLength(4);
    // Salarié, Grade, Facture, Run, Vente, Salaires ¼ h, CA total (vide), Salaire du grade (pas la
    // part employé du jeu), Prime, Total (vide).
    expect(text[1]).toBe('Milo Hart\tSaisonnier\t0\t82490\t0\t146\t\t25000\t9500\t');
    expect(text[3]).toBe('Absent Fiche\tSaisonnier\t0\t0\t0\t0\t\t25000\t0\t');
    // Parti pendant la semaine (rang vide) : pas de salaire.
    expect(lines[2]!.salary).toBe(0);
    // À verser = salaire fixe + prime (correction comprise) ; repère : ID en jeu, sinon le nom.
    expect(lines.map((line) => [line.pay, line.key])).toEqual([
      [0, 'name:nora vale'],
      [34500, '1'],
      [0, '3'],
      [25000, '2'],
    ]);
  });
});

describe('mergeSheet ranking', () => {
  it('sorts the lines by grade and keeps the sheet order within a grade', () => {
    const row = (name: string, rank: string) => ({
      name,
      rank,
      invoices: 0,
      runs: 0,
      sales: 0,
      company: 0,
      share: 0,
      salaries: 0,
    });
    const order: Record<string, number> = { patron: 0, 'co-patron': 1, rh: 2 };
    const lines = mergeSheet(
      [row('RH Un', 'RH'), row('Chef', 'Patron'), row('RH Deux', 'RH'), row('Second', 'Co-Patron')],
      [],
      (grade) => order[grade?.toLowerCase() ?? ''] ?? 99,
    );
    expect(lines.map((line) => line.name)).toEqual(['Chef', 'Second', 'RH Un', 'RH Deux']);
  });
});

describe('mergeSheet hours quota', () => {
  it('drops the grade salary but keeps the recruit pay when the hours are missed', () => {
    const { rows } = parseAccountingSheet('Milo Hart\tVendeur\t0\t0\t0\t0\t0\t0');
    const [line] = mergeSheet(
      rows,
      [
        {
          gameId: '1',
          name: 'Milo Hart',
          grade: 'Vendeur',
          status: 'done',
          bonus: { computed: 0, adjustment: 0, total: 0 },
          recruitPay: 5000,
          salaryEarned: false,
        },
      ],
      undefined,
      () => 30000,
    );
    expect(line).toMatchObject({ salary: 5000, hoursMissed: true });
  });
});
