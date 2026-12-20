import { describe, expect, it } from 'vitest';

import { companyGain } from './views';

describe('company gain', () => {
  it('is 15 % of what the lots launder: 150 000 $ for a lot of 1 000 000 $', () => {
    expect(companyGain([{ amount: 1_000_000 }])).toBe(150_000);
    // Dix millions blanchis dans la semaine : 1,5 million pour l'entreprise.
    expect(companyGain(Array.from({ length: 10 }, () => ({ amount: 1_000_000 })))).toBe(1_500_000);
    expect(companyGain([{ amount: 200_000 }])).toBe(30_000);
    expect(companyGain([])).toBe(0);
  });
});
