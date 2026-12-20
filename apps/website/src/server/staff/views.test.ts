import { describe, expect, it } from 'vitest';

import { payBounds, weekBounds } from './views';

// Semaine du lundi 00:00 au lundi suivant 00:00, heure de Bruxelles : c'est elle qui décide quelles
// ventes, factures et services comptent pour le quota et la prime.
const now = new Date('2026-12-19T12:00:00Z'); // samedi 19/12

describe('week bounds', () => {
  it('takes the current week, from Monday midnight in Brussels', () => {
    expect(weekBounds(undefined, now)).toEqual({
      key: '2026-12-14',
      start: new Date('2026-12-13T23:00:00Z'),
      end: new Date('2026-12-20T23:00:00Z'),
      previous: '2026-12-07',
      next: null,
      number: 51,
    });
  });

  it('keeps Sunday 23:59 in the week and starts the next one at Monday 00:00', () => {
    expect(weekBounds(undefined, new Date('2026-12-20T22:59:00Z')).key).toBe('2026-12-14');
    expect(weekBounds(undefined, new Date('2026-12-20T23:00:00Z')).key).toBe('2026-12-21');
  });

  it('opens a past week from any of its days, with a link to the following one', () => {
    expect(weekBounds('2026-12-09', now)).toMatchObject({
      key: '2026-12-07',
      previous: '2026-11-30',
      next: '2026-12-14',
    });
  });

  it('falls back to the current week for a future or unreadable week', () => {
    expect(weekBounds('2026-12-28', now).key).toBe('2026-12-14');
    expect(weekBounds('pas une date', now).key).toBe('2026-12-14');
    expect(weekBounds('2026-02-31', now).key).toBe('2026-12-14');
  });

  it('follows the clock change: 167 hours in March, 169 in October', () => {
    const hours = (week: { start: Date; end: Date }) =>
      (week.end.getTime() - week.start.getTime()) / 3_600_000;
    const march = weekBounds('2026-03-23', now);
    expect(march.start).toEqual(new Date('2026-03-22T23:00:00Z'));
    expect(march.end).toEqual(new Date('2026-03-29T22:00:00Z'));
    expect(hours(march)).toBe(167);
    const october = weekBounds('2026-10-19', now);
    expect(october.start).toEqual(new Date('2026-10-18T22:00:00Z'));
    expect(october.end).toEqual(new Date('2026-10-25T23:00:00Z'));
    expect(hours(october)).toBe(169);
  });
});

describe('pay bounds', () => {
  it('takes the pay of a week from the following week, Monday to Monday in Brussels', () => {
    expect(payBounds(weekBounds('2026-12-07', now))).toEqual({
      start: new Date('2026-12-13T23:00:00Z'),
      end: new Date('2026-12-20T23:00:00Z'),
    });
  });

  it('follows the clock change in the paying week', () => {
    expect(payBounds(weekBounds('2026-10-12', now))).toEqual({
      start: new Date('2026-10-18T22:00:00Z'),
      end: new Date('2026-10-25T23:00:00Z'),
    });
  });
});
