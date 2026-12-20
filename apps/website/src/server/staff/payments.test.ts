import { describe, expect, it } from 'vitest';

import { matchPayments } from './payments';

const lines = [
  { key: '900201', gameId: '900201', name: 'Faux Vendeur' },
  { key: 'name:fausse recrue', gameId: null, name: 'Fausse Recrue' },
];

describe('payments from game logs', () => {
  it('adds the payments of a line, by game id or else by name', () => {
    const { paid, keyOf, unmatched } = matchPayments(lines, [
      { id: 'a', at: 10, to: 'Faux Vendeur', toGameId: '900201', amount: 40_000 },
      { id: 'b', at: 20, to: 'Autre Nom', toGameId: '900201', amount: 2_500 },
      { id: 'c', at: 15, to: 'fausse  recrue', toGameId: null, amount: 5_000 },
      { id: 'd', at: 30, to: 'Inconnu', toGameId: '900299', amount: 1_000 },
    ]);
    expect(paid).toEqual({
      '900201': { amount: 42_500, last: 20 },
      'name:fausse recrue': { amount: 5_000, last: 15 },
    });
    expect(unmatched.map((log) => log.id)).toEqual(['d']);
    expect(keyOf).toEqual({ a: '900201', b: '900201', c: 'name:fausse recrue' });
  });
});
