import { describe, expect, it } from 'vitest';

import {
  buildDeclaration,
  declarationText,
  guessCategory,
  parseStatement,
  tabOf,
  type StatementLog,
} from './statement';

// Format du relevé du compte entreprise copié dans le jeu, avec de faux libellés et montants.
const STATEMENT = [
  '19/12/2026\t#2 impot test\t\u2212300 000$',
  '17/12/2026\tAchat caisse (Nora Vale)\t\u22125 500$',
  '16/12/2026\t#1 Location entrepot\t\u2212100 000$',
  '16/12/2026\tRaisin | Club Test\t3 500$',
  '15/12/2026\tSubvention agricole\t50 000$',
  '14/12/2026\t#1 Bidons essences\t\u2212180 000$',
  '14/12/2026\t#1 Menu Test\t\u22126 240$',
  '14/12/2026\tSalaire/prime Milo Hart\t\u221218 970$',
  'Date\tLibellé\tMontant',
].join('\n');

const log = (extra: Partial<StatementLog> & Pick<StatementLog, 'id' | 'day' | 'amount'>) => ({
  kind: 'transfer',
  party: null,
  text: '',
  sourceUrl: null,
  ...extra,
});

describe('account statement', () => {
  it('reads each operation with its sign, and skips the header line', () => {
    const { rows, skipped } = parseStatement(STATEMENT);
    expect(skipped).toBe(1);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toEqual({ day: '2026-12-19', label: '#2 impot test', amount: -300000 });
    expect(rows[3]).toEqual({ day: '2026-12-16', label: 'Raisin | Club Test', amount: 3500 });
  });

  it('reads a copy without tabs, with a plain minus and spaced amounts', () => {
    expect(parseStatement('08/12/2026  #1 Contrats Test  -19 750 $').rows).toEqual([
      { day: '2026-12-08', label: '#1 Contrats Test', amount: -19750 },
    ]);
    expect(parseStatement('31/02/2026\tDate impossible\t-10$').rows).toEqual([]);
  });

  it('files #1 as deductible, #2 or nothing as withdrawal, money in as income', () => {
    const tabs = parseStatement(STATEMENT).rows.map(tabOf);
    expect(tabs).toEqual([
      'withdrawal',
      'withdrawal',
      'deductible',
      'income',
      'grant',
      'deductible',
      'deductible',
      'salary',
    ]);
  });

  it('guesses the category from the reason or the company paid, and remembers a choice', () => {
    expect(guessCategory('#1 Bidons essences', null, {})).toBe('Essence');
    expect(guessCategory('#1 Menu Test', null, {})).toBe('Paniers repas / menus employés (50 %)');
    expect(guessCategory('#1 Contrats LSC', null, {})).toBe('Contrats Garage');
    expect(guessCategory('#1 Facture', 'SafeGuard Assurance', {})).toBe("Police d'assurance");
    expect(guessCategory('#1 Location entrepot', null, {})).toBeNull();
    // Entreprises de la liste : le nom suffit, même sans mot-clé.
    expect(guessCategory('#1 Burger Shot Nord', null, {})).toBe(
      'Paniers repas / menus employés (50 %)',
    );
    expect(guessCategory('#1 Ltd sandy', null, {})).toBe('Essence');
    expect(guessCategory('#1 Facture', 'Harmony Repairs', {})).toBe('Contrats Garage');
    expect(guessCategory('#1 Loup Blanc', null, {})).toBe(
      'Achats produits Farm (dont frais de livraison)',
    );
    expect(guessCategory('#1 Horny’s', null, {})).toBe('Paniers repas / menus employés (50 %)');
    expect(guessCategory('#1 Bella Flora', null, {})).toBe(
      'Matière première spécifique validée (ex. fleurs WWI Bella Flora)',
    );
    expect(guessCategory('#1 Commande', 'Globe Oil', {})).toBe('Essence');
    // Une entreprise sans catégorie ne force rien.
    expect(guessCategory('#1 Weazel News', null, {})).toBeNull();
    // Un choix fait une fois pour une entreprise vaut pour ses prochains virements.
    expect(
      guessCategory('#1 Autre chose', 'Club Test', { 'to:club test': 'Événements publics' }),
    ).toBe('Événements publics');
    expect(
      guessCategory('#1 Location entrepot', null, { 'label:location entrepot': 'Contrats Garage' }),
    ).toBe('Contrats Garage');
  });

  it('checks each line against the bot logs, by amount and day, and lists logs missing from it', () => {
    const { rows } = parseStatement(STATEMENT);
    const { lines, missing } = buildDeclaration({
      rows,
      edits: {},
      memory: {},
      logs: [
        log({ id: 'a', day: '2026-12-19', amount: 300000, party: 'Department Of Taxes' }),
        // Même montant la veille : accepté (les jours ne sont pas coupés à la même heure).
        log({ id: 'b', day: '2026-12-13', amount: 180000, party: 'Globe Oil' }),
        log({ id: 'c', day: '2026-12-14', amount: 18970, kind: 'salary' }),
        log({ id: 'd', day: '2026-12-15', amount: 42000, party: 'Absent du relevé' }),
      ],
    });
    const byLabel = Object.fromEntries(lines.map((line) => [line.label, line.log?.id ?? null]));
    expect(byLabel['#2 impot test']).toBe('a');
    expect(byLabel['#1 Bidons essences']).toBe('b');
    expect(byLabel['Salaire/prime Milo Hart']).toBe('c');
    expect(byLabel['#1 Menu Test']).toBeNull();
    expect(missing.map((row) => row.id)).toEqual(['d']);
  });

  it('applies the owner’s corrections and copies each tab in the order of its table', () => {
    const { rows } = parseStatement(STATEMENT);
    const { lines } = buildDeclaration({
      rows,
      edits: {
        // Retrait déplacé en dépense déductible, avec sa catégorie choisie.
        '2026-12-17|-5500|achat caisse (nora vale)|1': {
          tab: 'deductible',
          category: 'Contrats Garage',
        },
        '2026-12-16|-100000|location entrepot|1': { deleted: true },
      },
      memory: {},
      logs: [],
    });
    expect(declarationText('deductible', lines).split('\n')).toEqual([
      '17/12/2026\tContrats Garage\tAchat caisse (Nora Vale)\t5500',
      '14/12/2026\tEssence\t#1 Bidons essences\t180000',
      '14/12/2026\tPaniers repas / menus employés (50 %)\t#1 Menu Test\t6240',
    ]);
    expect(declarationText('withdrawal', lines)).toBe('19/12/2026\t#2 impot test\t300000');
    expect(declarationText('income', lines)).toBe('16/12/2026\tRaisin | Club Test\tFACTURE\t3500');
    expect(declarationText('grant', lines)).toBe('15/12/2026\tSubvention agricole\t50000');
  });
});
