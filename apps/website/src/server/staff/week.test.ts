import { staffRulesSchema } from '@heritage/contracts';
import { describe, expect, it } from 'vitest';

import { gradeRank, gradesFromLogs, staffWeek, type WeekEmployee, type WeekLog } from './week';

const SEASONAL = '900000000000000201';
const SELLER = '900000000000000202';
const CHIEF = '900000000000000203';
const start = new Date('2026-12-13T23:00:00Z'); // lundi 14/12 minuit à Bruxelles
const end = new Date('2026-12-20T23:00:00Z');
const now = new Date('2026-12-18T12:00:00Z');
const at = (iso: string) => new Date(iso);

const rules = staffRulesSchema.parse({
  grades: [
    {
      name: '🍇 Saisonnier',
      roleId: SEASONAL,
      minimum: 100,
      promoteAt: 300,
      next: 'Vendeur',
      bonus: 20000,
      perRecruit: 5000,
      perBottle: 10,
    },
    {
      name: 'Vendeur',
      roleId: SELLER,
      minimum: 200,
      promoteAt: 600,
      next: 'Chef de Culture',
      bonus: 20000,
      perRecruit: 5000,
      minHours: 4,
    },
    { name: 'Chef de Culture', roleId: CHIEF, minimum: 0, promoteAt: null, bonus: 20000 },
  ],
});
const GAME_GRADE: Record<string, string> = {
  [SEASONAL]: 'Saisonnier',
  [SELLER]: 'Vendeur',
  [CHIEF]: 'Chef de Culture',
};

const employee = (
  gameId: string,
  roles: string[],
  extra: Partial<WeekEmployee> = {},
): WeekEmployee => ({
  gameId,
  name: `Employé ${gameId}`,
  discordId: `9000000000000${gameId}`,
  gameGrade: roles.length ? (GAME_GRADE[roles.at(-1)!] ?? null) : null,
  active: true,
  hiredAt: null,
  leftAt: null,
  ...extra,
});
const log = (
  kind: string,
  actorGameId: string,
  iso: string,
  extra: Partial<WeekLog> = {},
): WeekLog => ({
  kind,
  eventAt: at(iso),
  actorGameId,
  targetGameId: null,
  amount: null,
  quantity: null,
  ...extra,
});

const week = (
  employees: WeekEmployee[],
  logs: WeekLog[],
  adjustments = new Map<string, number>(),
) =>
  Object.fromEntries(
    staffWeek({
      start,
      end,
      now,
      employees,
      logs,
      rules,
      adjustments,
    }).map((row) => [row.gameId, row]),
  );

describe('staff week', () => {
  it('counts a missing service as quota not done, even with sales', () => {
    const rows = week(
      [employee('1', [SEASONAL]), employee('2', [SEASONAL])],
      [log('wine-sale', '1', '2026-12-15T10:00:00Z', { quantity: 500 })],
    );
    expect(rows['1']!.status).toBe('no-service');
    expect(rows['1']!.promoteTo).toBeNull();
    // Absent des ventes et des services : il apparaît quand même, quota non fait.
    expect(rows['2']).toMatchObject({ bottles: 0, status: 'no-service' });
  });

  it('proposes the next grade at the threshold and computes the bonus', () => {
    const rows = week(
      [employee('1', [SEASONAL])],
      [
        log('service-start', '1', '2026-12-15T08:00:00Z'),
        log('service-end', '1', '2026-12-15T11:30:00Z'),
        log('wine-sale', '1', '2026-12-15T09:00:00Z', { quantity: 320, amount: 1600 }),
        log('hire', '1', '2026-12-15T09:30:00Z'),
        log('invoice', '1', '2026-12-15T10:00:00Z', { amount: 1000 }),
      ],
      new Map([['1', -2000]]),
    );
    expect(rows['1']).toMatchObject({
      status: 'done',
      bottles: 320,
      serviceMs: 3.5 * 3_600_000,
      recruits: 1,
      gradeIndex: 0,
      promoteTo: 1,
      // Le recrutement est un salaire, hors de la prime.
      bonus: { computed: 3200 + 20000, adjustment: -2000, total: 21200 },
      recruitPay: 5000,
    });
  });

  it('applies the minimum of the current grade and never promotes past the last grade', () => {
    const rows = week(
      [employee('1', [SELLER]), employee('2', [CHIEF])],
      [
        log('service-start', '1', '2026-12-15T08:00:00Z'),
        log('wine-sale', '1', '2026-12-15T09:00:00Z', { quantity: 150 }),
        log('service-start', '2', '2026-12-15T08:00:00Z'),
        log('wine-sale', '2', '2026-12-15T09:00:00Z', { quantity: 5000 }),
      ],
    );
    expect(rows['1']).toMatchObject({ minimum: 200, status: 'missed' });
    expect(rows['2']).toMatchObject({ status: 'done', promoteTo: null });
  });

  it('takes the grade from the game, matched by name to the grade rules', () => {
    const rows = Object.fromEntries(
      staffWeek({
        start,
        end,
        now,
        employees: [
          // « vendeur » en jeu : relié au grade « Vendeur ».
          employee('1', [], { gameGrade: 'vendeur' }),
          // Aucun log de grade : grade inconnu.
          employee('2', []),
          // Grade en jeu absent des règles : grade inconnu.
          employee('3', [], { gameGrade: 'RH' }),
          // Emoji et accents ignorés.
          employee('4', [], { gameGrade: 'Saisonnier' }),
        ],
        logs: [],
        rules,
        adjustments: new Map(),
      }).map((row) => [row.gameId, row.gradeIndex]),
    );
    expect(rows).toEqual({ '1': 1, '2': null, '3': null, '4': 0 });
  });

  it('caps an open service and ignores logs outside the week', () => {
    const rows = week(
      [employee('1', [SEASONAL])],
      [
        log('wine-sale', '1', '2026-12-10T09:00:00Z', { quantity: 999 }),
        log('service-start', '1', '2026-12-17T08:00:00Z'),
      ],
    );
    expect(rows['1']!.bottles).toBe(0);
    expect(rows['1']!.serviceMs).toBe(12 * 3_600_000);
  });

  it('leaves out people who left before the week or were hired after it', () => {
    const rows = week(
      [
        employee('1', [SEASONAL], { active: false, leftAt: at('2026-12-01T00:00:00Z') }),
        employee('2', [SEASONAL], { active: false, leftAt: at('2026-12-16T00:00:00Z') }),
        employee('3', [SEASONAL], { hiredAt: at('2026-12-22T00:00:00Z') }),
      ],
      [],
    );
    expect(Object.keys(rows)).toEqual(['2']);
  });

  it('marks a mid-week departure as a resignation at 0 %, kept in the week', () => {
    const rows = week(
      [employee('1', [SEASONAL], { active: false, leftAt: at('2026-12-16T00:00:00Z') })],
      [
        log('service-start', '1', '2026-12-14T10:00:00Z'),
        log('wine-sale', '1', '2026-12-14T11:00:00Z', { quantity: 400, amount: 4000 }),
      ],
    );
    expect(rows['1']).toMatchObject({
      status: 'left',
      bottles: 400,
      promoteTo: null,
      bonus: { computed: 0, total: 0 },
    });
  });

  it('does not require the quota from someone hired on Thursday or later, and pays the prime', () => {
    const service = (id: string) => log('service-start', id, '2026-12-18T10:00:00Z');
    const sale = (id: string) =>
      log('wine-sale', id, '2026-12-18T11:00:00Z', { quantity: 10, amount: 100 });
    const rows = week(
      [
        // Mercredi 23:59 à Bruxelles : le quota compte encore.
        employee('1', [SEASONAL], { hiredAt: at('2026-12-16T22:59:00Z') }),
        // Jeudi 00:00 à Bruxelles : quota non exigé, prime entière (20 000 + 10 × 10).
        employee('2', [SEASONAL], { hiredAt: at('2026-12-16T23:00:00Z') }),
        // Recruté samedi sans prise de service : pas d'averto, mais pas de prime (pas pu run).
        employee('3', [SEASONAL], { hiredAt: at('2026-12-19T15:00:00Z') }),
        // Recruté jeudi, quota fait : « Quota fait », comme tout le monde.
        employee('4', [SEASONAL], { hiredAt: at('2026-12-17T09:00:00Z') }),
      ],
      [
        service('1'),
        sale('1'),
        service('2'),
        sale('2'),
        service('4'),
        log('wine-sale', '4', '2026-12-18T11:00:00Z', { quantity: 150, amount: 1500 }),
      ],
    );
    expect(rows['1']).toMatchObject({ status: 'missed', bonus: { computed: 0 } });
    expect(rows['2']).toMatchObject({ status: 'new-hire', bonus: { computed: 20100 } });
    expect(rows['3']).toMatchObject({ status: 'new-hire', bonus: { computed: 0 } });
    expect(rows['4']).toMatchObject({ status: 'done', bonus: { computed: 21500 } });
  });

  it('pays each grade its own prime, and the recruitments as salary', () => {
    const rh = staffRulesSchema.parse({
      grades: [
        { name: 'Saisonnier', minimum: 100, promoteAt: null, bonus: 10000 },
        { name: 'RH', minimum: 0, promoteAt: null, bonus: 30000, perRecruit: 2500 },
      ],
    });
    const rows = Object.fromEntries(
      staffWeek({
        start,
        end,
        now,
        employees: [
          employee('1', [], { gameGrade: 'Saisonnier' }),
          employee('2', [], { gameGrade: 'RH' }),
          employee('3', [], { gameGrade: 'Saisonnier' }),
        ],
        logs: [
          log('service-start', '1', '2026-12-14T10:00:00Z'),
          log('wine-sale', '1', '2026-12-14T11:00:00Z', { quantity: 150 }),
          log('service-start', '2', '2026-12-14T10:00:00Z'),
          log('hire', '2', '2026-12-14T12:00:00Z'),
          log('hire', '2', '2026-12-15T12:00:00Z'),
          log('service-start', '3', '2026-12-14T10:00:00Z'),
          log('wine-sale', '3', '2026-12-14T11:00:00Z', { quantity: 50 }),
        ],
        rules: rh,
        adjustments: new Map(),
      }).map((row) => [row.gameId, [row.bonus.computed, row.recruitPay]]),
    );
    // Saisonnier quota fait : 10 000 ; RH : 30 000 de prime et 2 × 2 500 de salaire ; Saisonnier
    // sous le minimum : 0.
    expect(rows).toEqual({ '1': [10000, 0], '2': [30000, 5000], '3': [0, 0] });
  });

  it('pays half the prime from 85 % of the minimum, and sellers a share of the sheet invoices', () => {
    const shop = staffRulesSchema.parse({
      grades: [
        { name: 'Vendeur', minimum: 100, promoteAt: null, salesPercent: 30 },
        { name: 'Saisonnier', minimum: 100, promoteAt: null, perBottle: 10 },
      ],
    });
    const rows = Object.fromEntries(
      staffWeek({
        start,
        end,
        now,
        employees: [
          employee('1', [], { gameGrade: 'Vendeur' }),
          employee('2', [], { gameGrade: 'Saisonnier' }),
          employee('3', [], { gameGrade: 'Saisonnier' }),
        ],
        logs: [
          log('service-start', '1', '2026-12-14T10:00:00Z'),
          log('wine-sale', '1', '2026-12-14T11:00:00Z', { quantity: 100 }),
          log('service-start', '2', '2026-12-14T10:00:00Z'),
          log('wine-sale', '2', '2026-12-14T11:00:00Z', { quantity: 90 }),
          log('service-start', '3', '2026-12-14T10:00:00Z'),
          log('wine-sale', '3', '2026-12-14T11:00:00Z', { quantity: 84 }),
        ],
        rules: shop,
        sales: new Map([['1', 50000]]),
        adjustments: new Map(),
      }).map((row) => [row.gameId, [row.status, row.bonus.computed]]),
    );
    // Vendeur : 30 % de 50 000 ; 90 bouteilles sur 100 : moitié de 900 ; 84 sur 100 : rien.
    expect(rows).toEqual({
      '1': ['done', 15000],
      '2': ['partial', 450],
      '3': ['missed', 0],
    });
  });
});

describe('gradeRank', () => {
  it('puts the leaders first, then the grades of the rules, then the unknown ones', () => {
    // Réglages des grades : du plus haut au plus bas.
    const ordered = staffRulesSchema.parse({
      grades: [
        { name: 'Chef de Culture', minimum: 0, promoteAt: null },
        { name: '🍇 Saisonnier', minimum: 0, promoteAt: null },
      ],
    });
    const order = [
      'Inconnu',
      'Saisonnier',
      'RH',
      'Chef de Culture',
      'Co-Patron',
      '👑 Patron',
      null,
    ];
    const sorted = [...order].sort((a, b) => gradeRank(ordered, a) - gradeRank(ordered, b));
    expect(sorted.slice(0, 3)).toEqual(['👑 Patron', 'Co-Patron', 'RH']);
    expect(sorted.indexOf('Chef de Culture')).toBeLessThan(sorted.indexOf('Saisonnier'));
    expect(sorted.slice(-2)).toEqual(['Inconnu', null]);
  });
});

describe('gradesFromLogs', () => {
  it('keeps the newest grade per employee, a hire putting them back to Employé', () => {
    const grades = gradesFromLogs([
      {
        kind: 'grade',
        eventAt: at('2026-12-16T10:00:00Z'),
        targetGameId: '1',
        details: { grade: 'Vendeur' },
      },
      { kind: 'hire', eventAt: at('2026-12-15T10:00:00Z'), targetGameId: '1', details: {} },
      { kind: 'hire', eventAt: at('2026-12-17T10:00:00Z'), targetGameId: '2', details: {} },
      {
        kind: 'grade',
        eventAt: at('2026-12-14T10:00:00Z'),
        targetGameId: null,
        details: { grade: 'X' },
      },
    ]);
    expect([...grades]).toEqual([
      ['1', 'Vendeur'],
      ['2', 'Employé'],
    ]);
  });
});

describe('hours quota for the salary', () => {
  it('earns the salary only past the grade minimum of hours', () => {
    const rows = week(
      [employee('1', [SELLER]), employee('2', [SELLER]), employee('3', [SEASONAL])],
      [
        log('service-start', '1', '2026-12-15T08:00:00Z'),
        log('service-end', '1', '2026-12-15T11:00:00Z'),
        log('service-start', '2', '2026-12-15T08:00:00Z'),
        log('service-end', '2', '2026-12-15T12:00:00Z'),
        log('service-start', '3', '2026-12-15T08:00:00Z'),
        log('service-end', '3', '2026-12-15T08:30:00Z'),
      ],
    );
    expect(rows['1']).toMatchObject({ minHours: 4, salaryEarned: false });
    expect(rows['2']).toMatchObject({ minHours: 4, salaryEarned: true });
    // Grade sans minimum d'heures : salaire toujours dû.
    expect(rows['3']).toMatchObject({ minHours: 0, salaryEarned: true });
  });
});
