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
    const lines = mergeSheet(rows, [
      {
        gameId: '1',
        name: 'milo hart',
        grade: 'Saisonnier',
        status: 'done',
        bonus: { computed: 10000, adjustment: -500, total: 9500 },
      },
      {
        gameId: '2',
        name: 'Absent Fiche',
        grade: 'Saisonnier',
        status: 'no-service',
        bonus: { computed: 0, adjustment: 0, total: 0 },
      },
    ]);
    expect(lines.map((line) => [line.name, line.status, line.total, line.added])).toEqual([
      ['Nora Vale', null, 0, false],
      ['Milo Hart', 'done', 9500, false],
      ['Ancien Gars', 'left', 0, false],
      ['Absent Fiche', 'no-service', 0, true],
    ]);
    const text = sheetText(lines).split('\n');
    expect(text[0]).toBe(
      'Nom\tRang\tFactures\tRuns\tVentes\tTotal entreprise\tPart employé\tSalaires\tQuota\tPrime\tCorrection\tÀ verser',
    );
    expect(text[2]).toBe(
      'Milo Hart\tSaisonnier\t0\t82490\t0\t82490\t164980\t146\tQuota fait\t10000\t-500\t9500',
    );
    expect(text[4]).toBe('Absent Fiche\tSaisonnier\t0\t0\t0\t0\t0\t0\tPas de service\t0\t0\t0');
    expect(text.at(-1)).toBe(
      'TOTAL\t\t78960\t92615\t0\t171575\t219070\t53566\t\t10000\t-500\t9500',
    );
  });
});
