import { describe, expect, it } from 'vitest';

import { captureDay, captureDays, matchCaptures, type CaptureLine } from './proof';

let top = 0;
const read = (text: string, capture = 0): CaptureLine => {
  top += 46;
  return { capture, text, top, bottom: top + 30 };
};

describe('statement captures', () => {
  it('reads the game date', () => {
    expect(captureDay('19/12/2026 #1 Contrats Test -50 800$')).toBe('2026-12-19');
    expect(captureDay('DATE MOTIF MONTANT')).toBeNull();
    // Barres lues comme des 1.
    expect(captureDay('1711212026   Achat Test   -5 500%')).toBe('2026-12-17');
    expect(captureDay('14l12l2026 Menu Test')).toBe('2026-12-14');
    expect(captureDay('Total 1 200 000 000$')).toBeNull();
    // Une barre perdue : seul le découpage plausible reste.
    expect(captureDays('171212026 Achat Test -5 500%')).toEqual(['2026-12-17']);
    expect(captureDays('17112/2026 Achat Test')).toContain('2026-12-17');
  });

  it('pairs each statement line with its line on the captures', () => {
    const lines = [
      read('DATE MOTIF MONTANT'),
      read('19/12/2026 #1 Contrats Garage Test -50 800$'),
      // « $ » lu comme un 5.
      read('171212026 Achat (Employé Test) -5 5005'),
      read('14/12/2026 Salaire/prime Employé Un -47 500%', 1),
      read('14/12/2026 Salaire/prime Employé Deux -47 500$', 1),
      read('14/12/2026 Ligne en trop -1 000$', 1),
    ];
    const { found, extra } = matchCaptures(
      [
        { id: 'a', day: '2026-12-19', label: '#1 Contrats Garage Test', amount: -50800 },
        {
          id: 'b',
          day: '2026-12-17',
          label: 'Achat caisse automatique (Employé Test)',
          amount: -5500,
        },
        { id: 'c', day: '2026-12-14', label: 'Salaire/prime Employé Deux', amount: -47500 },
        { id: 'd', day: '2026-12-14', label: 'Salaire/prime Employé Un', amount: -47500 },
        { id: 'e', day: '2026-12-14', label: 'Absente des captures', amount: -9000 },
      ],
      lines,
    );
    expect(found.get('a')).toBe(lines[1]);
    expect(found.get('b')).toBe(lines[2]);
    // Même jour, même montant : le nom départage.
    expect(found.get('c')).toBe(lines[4]);
    expect(found.get('d')).toBe(lines[3]);
    expect(found.has('e')).toBe(false);
    expect(extra).toEqual([lines[5]]);
  });

  it('never pairs a line with the wrong amount or day', () => {
    const lines = [read('16/12/2026 Location Test -100 000$')];
    const { found } = matchCaptures(
      [
        { id: 'a', day: '2026-12-16', label: 'Location Test', amount: -10000 },
        { id: 'b', day: '2026-12-15', label: 'Location Test', amount: -100000 },
      ],
      lines,
    );
    expect(found.size).toBe(0);
  });
});

describe('real capture misreadings', () => {
  it('accepts a $ read as a digit, a number in the label and a misspelled word', () => {
    const lines = [
      read('17/12/2026   + Achat caisse automatique (Employé Test)   -5 5008     | |'),
      read('16/12/2026   Raisin | Club 77   35008  |'),
      read('19/12/2026   #1 Conftrats Garage   -50 800%'),
      read('14/12/2026   Achat Alcool Test   136 5008'),
    ];
    const { found } = matchCaptures(
      [
        {
          id: 'a',
          day: '2026-12-17',
          label: 'Achat caisse automatique (Employé Test)',
          amount: -5500,
        },
        { id: 'b', day: '2026-12-16', label: 'Raisin | Club 77', amount: 3500 },
        { id: 'c', day: '2026-12-19', label: '#1 Contrats Garage', amount: -50800 },
        { id: 'd', day: '2026-12-14', label: 'Achat Alcool Test', amount: 136500 },
      ],
      lines,
    );
    expect([...found.keys()].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('does not take 5 500 for 500 or 55 000', () => {
    const lines = [read('17/12/2026   Achat Test   -5 500$')];
    const wrong = (amount: number) =>
      matchCaptures([{ id: 'x', day: '2026-12-17', label: 'Achat Test', amount }], lines).found
        .size;
    expect(wrong(-500)).toBe(0);
    expect(wrong(-55000)).toBe(0);
    expect(wrong(-5500)).toBe(1);
  });
});
