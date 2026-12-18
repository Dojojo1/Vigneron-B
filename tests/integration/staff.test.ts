import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { GameLogEntry } from '@heritage/contracts';
import { createDatabase } from '@heritage/database';

import type * as StaffStore from '../../apps/website/src/server/staff/store';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;

let next = 900000000000000000n;
const entry = (
  channel: GameLogEntry['channel'],
  description: string,
  fields: Record<string, string>,
  eventAt: string,
): GameLogEntry => {
  next += 1n;
  return {
    sourceId: `${next}:0`,
    messageId: String(next),
    channel,
    eventAt,
    title: '',
    description,
    fields,
    sourceUrl: null,
  };
};
const boss = {
  playerId: '900101',
  playerCharacter: 'Nora Vale',
  playerDiscord: '900000000000000101',
  playerName: 'nora',
  jobName: 'Vigneron',
};
const recruit = {
  targetPlayerId: '900102',
  targetPlayerCharacter: 'Milo Hart',
  targetPlayerDiscord: '900000000000000102',
  targetPlayerName: 'milo',
};

describe.skipIf(!url)('Game logs against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 2,
  });
  const { prisma } = database;
  let store: typeof StaffStore;

  beforeAll(async () => {
    store = await import('../../apps/website/src/server/staff/store');
  });
  beforeEach(async () => {
    await prisma.gameLog.deleteMany();
    await prisma.employee.deleteMany();
  });
  afterAll(() => database.close());

  it('builds the staff list from hires, grades and services, and links wine sales by name', async () => {
    const logs = [
      // Vente lue avant l'embauche dans le même lot : rangée par date, elle retrouve son vendeur.
      entry(
        'sales',
        'Vente de 20x Vin pour 200$ par milo HART. 100$ pour la société',
        {},
        '2026-12-19T10:00:00+01:00',
      ),
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2026-12-19T09:00:00+01:00',
      ),
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Saisonnier',
        { ...boss, ...recruit },
        '2026-12-19T09:01:00+01:00',
      ),
      entry('service', 'prise de service (Vigneron)', { ...boss }, '2026-12-19T09:30:00+01:00'),
    ];
    expect(await store.storeGameLogs(prisma, logs)).toBe(4);

    const milo = await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } });
    expect(milo).toMatchObject({
      name: 'Milo Hart',
      discordId: '900000000000000102',
      gameGrade: 'Saisonnier',
      recruitedById: '900101',
      active: true,
    });
    expect(await prisma.employee.count()).toBe(2);
    const sale = await prisma.gameLog.findFirstOrThrow({ where: { kind: 'wine-sale' } });
    expect(sale.actorGameId).toBe('900102');
    expect(sale.quantity).toBe(20);

    // Le même lot renvoyé après une coupure ne double rien.
    expect(await store.storeGameLogs(prisma, logs)).toBe(0);
    expect(await prisma.gameLog.count()).toBe(4);
  });

  it('marks a departure but lets a later rehire win', async () => {
    const hire = entry(
      'recruitment',
      "Recrutement de Milo Hart dans l'entreprise Vigneron",
      { ...boss, ...recruit },
      '2026-12-10T09:00:00+01:00',
    );
    const fire = entry(
      'recruitment',
      'Licenciement de Milo Hart',
      { ...boss, ...recruit },
      '2026-12-12T09:00:00+01:00',
    );
    const rehire = entry(
      'recruitment',
      "Recrutement de Milo Hart dans l'entreprise Vigneron",
      { ...boss, ...recruit },
      '2026-12-15T09:00:00+01:00',
    );
    await store.storeGameLogs(prisma, [hire, fire]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).toMatchObject({
      active: false,
    });
    await store.storeGameLogs(prisma, [rehire]);
    const milo = await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } });
    expect(milo).toMatchObject({ active: true, leftAt: null });
    expect(milo.hiredAt?.toISOString()).toBe('2026-12-15T08:00:00.000Z');
  });
});
