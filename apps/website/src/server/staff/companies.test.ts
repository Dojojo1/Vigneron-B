import { describe, expect, it } from 'vitest';

import { COMPANIES, companyWords, findCompany } from './companies';

describe('companies', () => {
  it('has no duplicate name', () => {
    const names = COMPANIES.map((company) => companyWords(company.name));
    expect(new Set(names).size).toBe(names.length);
  });

  it('finds the most precise company in a label', () => {
    expect(findCompany('Achat LTD Sandy Shores')?.name).toBe('LTD Sandy Shores');
    expect(findCompany('cayo fish & chips menu')?.name).toBe('Cayo Fish & Chips');
    expect(findCompany('Ferme Paleto')?.name).toBe('Ferme Paleto');
    expect(findCompany('Location entrepôt')).toBeNull();
  });
});
