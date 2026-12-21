import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { GameLogEntry } from '@heritage/contracts';
import { createDatabase } from '@heritage/database';

import type * as GameSync from '../../apps/website/src/server/staff/game-sync';
import type * as Promotions from '../../apps/website/src/server/staff/promotion-store';
import type * as StaffStore from '../../apps/website/src/server/staff/store';
import type * as StaffViews from '../../apps/website/src/server/staff/views';
import type * as TicketArchive from '../../apps/website/src/server/staff/ticket-archive';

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
    maxConnections: 1,
  });
  const { prisma } = database;
  let store: typeof StaffStore;
  let sync: typeof GameSync;
  let views: typeof StaffViews;
  let promotions: typeof Promotions;
  let archive: typeof TicketArchive;

  beforeAll(async () => {
    store = await import('../../apps/website/src/server/staff/store');
    sync = await import('../../apps/website/src/server/staff/game-sync');
    views = await import('../../apps/website/src/server/staff/views');
    promotions = await import('../../apps/website/src/server/staff/promotion-store');
    archive = await import('../../apps/website/src/server/staff/ticket-archive');
  });
  beforeEach(async () => {
    await prisma.gameLog.deleteMany();
    await prisma.employee.deleteMany();
    await prisma.setting.deleteMany({ where: { key: 'gameLogParser' } });
    await prisma.botRequest.deleteMany({
      where: { kind: { in: ['promote', 'staff-notice', 'announce', 'ticket-sweep'] } },
    });
    await prisma.setting.deleteMany({ where: { key: 'promotionMessage' } });
    await prisma.setting.deleteMany({ where: { key: { in: ['staffRules', 'gameCategories'] } } });
    await prisma.gameRole.deleteMany();
    await prisma.setting.deleteMany({ where: { key: { startsWith: 'accountingSheet:' } } });
    await prisma.setting.deleteMany({ where: { key: { startsWith: 'declaration:' } } });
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

  it('keeps a Discord account chosen on the site when a newer log carries another one', async () => {
    await prisma.employee.create({
      data: {
        gameId: '900102',
        name: 'Milo Hart',
        discordId: '900000000000000199',
        discordLocked: true,
      },
    });
    await store.storeGameLogs(prisma, [
      entry(
        'service',
        'prise de service (Vigneron)',
        {
          playerId: '900102',
          playerCharacter: 'Milo Hart',
          playerDiscord: '900000000000000102',
          jobName: 'Vigneron',
        },
        '2026-12-19T10:00:00+01:00',
      ),
    ]);
    const milo = await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } });
    expect(milo.discordId).toBe('900000000000000199');
    expect(milo.seenAt).not.toBeNull();
  });

  it('links sales that arrived before the seller was known', async () => {
    await store.storeGameLogs(prisma, [
      entry(
        'sales',
        'Vente de 5x Vin pour 50$ par Milo Hart. 25$ pour la société',
        {},
        '2026-12-18T10:00:00+01:00',
      ),
    ]);
    expect((await prisma.gameLog.findFirstOrThrow()).actorGameId).toBeNull();

    await store.storeGameLogs(prisma, [
      entry(
        'service',
        'prise de service (Vigneron)',
        {
          playerId: '900102',
          playerCharacter: 'Milo Hart',
          playerDiscord: '900000000000000102',
          jobName: 'Vigneron',
        },
        '2026-12-19T10:00:00+01:00',
      ),
    ]);
    const sale = await prisma.gameLog.findFirstOrThrow({ where: { kind: 'wine-sale' } });
    expect(sale.actorGameId).toBe('900102');
  });

  it('rereads stored logs when the parser learns a new format', async () => {
    const salary = entry(
      'company',
      'Nora Vale a versé un salaire/prime de 25000$ à Milo Hart',
      boss,
      '2026-12-19T10:00:00+01:00',
    );
    await store.storeGameLogs(prisma, [salary]);
    // Simule une ligne rangée par une ancienne version de la lecture.
    await prisma.gameLog.update({
      where: { sourceId: salary.sourceId },
      data: { kind: 'other-company', details: {}, targetName: null },
    });
    await prisma.setting.update({ where: { key: 'gameLogParser' }, data: { value: 1 } });

    await store.storeGameLogs(prisma, []);
    const row = await prisma.gameLog.findUniqueOrThrow({ where: { sourceId: salary.sourceId } });
    expect(row).toMatchObject({ kind: 'salary', amount: 25000n, targetName: 'Milo Hart' });
  });

  it('applies a reread departure to the staff list', async () => {
    const quit = entry(
      'recruitment',
      "Milo Hart a quitté l'entreprise Vigneron",
      { playerId: '900102', playerCharacter: 'Milo Hart', jobName: 'Vigneron' },
      '2026-12-12T09:00:00+01:00',
    );
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2026-12-10T09:00:00+01:00',
      ),
      quit,
    ]);
    // Comme rangé par l'ancienne lecture : départ sans cible, employé resté actif.
    await prisma.gameLog.update({
      where: { sourceId: quit.sourceId },
      data: { targetGameId: null },
    });
    await prisma.employee.update({
      where: { gameId: '900102' },
      data: { active: true, leftAt: null },
    });
    await prisma.setting.update({ where: { key: 'gameLogParser' }, data: { value: 2 } });

    await store.storeGameLogs(prisma, []);
    expect(await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).toMatchObject({
      active: false,
    });
  });

  it('takes the roles from vinbot and hands it the promotions', async () => {
    await prisma.employee.create({
      data: { gameId: '900102', name: 'Milo Hart', discordId: '900000000000000102' },
    });
    const request = await prisma.botRequest.create({
      data: {
        kind: 'promote',
        payload: {
          discordId: '900000000000000102',
          removeRoleIds: ['900000000000000301'],
          addRoleId: '900000000000000302',
          channelId: null,
          employeeName: 'Milo Hart',
          fromGrade: 'Saisonnier',
          toGrade: 'Ouvrier',
          bottles: 1200,
        },
      },
    });

    const first = await sync.gameStaffSync(prisma, {
      roles: [{ id: '900000000000000301', name: 'Saisonnier', position: 3, color: 0 }],
      left: [],
      joined: [],
      done: [],
      failed: [],
      wait: false,
    });
    expect(first.promotions.map((item) => item.id)).toEqual([String(request.id)]);
    expect(await prisma.gameRole.count()).toBe(1);

    // Réservée : pas renvoyée au passage suivant, puis confirmée.
    const second = await sync.gameStaffSync(prisma, {
      left: [],
      joined: [],
      done: [],
      failed: [],
      wait: false,
    });
    expect(second.promotions).toEqual([]);
    await sync.gameStaffSync(prisma, {
      left: [],
      joined: [],
      done: [String(request.id)],
      failed: [],
      wait: false,
    });
    expect(
      (await prisma.botRequest.findUniqueOrThrow({ where: { id: request.id } })).doneAt,
    ).not.toBeNull();
  });

  /** Milo Hart, Saisonnier, a atteint le palier de Chef de Culture cette semaine. */
  const promotionWeek = async () => {
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Saisonnier',
        { ...boss, ...recruit },
        '2026-12-15T09:01:00+01:00',
      ),
      entry(
        'service',
        'prise de service (Vigneron)',
        {
          playerId: '900102',
          playerCharacter: 'Milo Hart',
          playerDiscord: '900000000000000102',
          jobName: 'Vigneron',
        },
        '2026-12-15T09:30:00+01:00',
      ),
      entry(
        'sales',
        'Vente de 20x Vin pour 200$ par milo HART. 100$ pour la société',
        {},
        '2026-12-15T10:00:00+01:00',
      ),
    ]);
    await prisma.setting.createMany({
      data: [
        {
          key: 'staffRules',
          value: {
            grades: [
              {
                name: 'Chef de Culture',
                roleId: '900000000000000302',
                minimum: 0,
                promoteAt: null,
                ticketCategoryIds: ['900000000000000060'],
              },
              {
                name: 'Saisonnier',
                roleId: '900000000000000301',
                minimum: 0,
                promoteAt: 10,
                next: 'Chef de Culture',
              },
              // Même rôle Discord que Chef de Culture : jamais retiré quand on le donne.
              { name: 'Chef confirmé', roleId: '900000000000000302', minimum: 0, promoteAt: null },
            ],
            promotionChannelId: '900000000000000050',
          },
        },
        {
          key: 'gameCategories',
          value: [{ id: '900000000000000060', name: '🍷| Chef de Culture', position: 2 }],
        },
      ],
    });
    return views.quotasPage(prisma, '2026-12-14', now);
  };
  const now = new Date('2026-12-19T12:00:00Z');
  const ACTOR = '900000000000000099';
  const miloOf = (page: Awaited<ReturnType<typeof views.quotasPage>>) =>
    page.rows.find((row) => row.gameId === '900102')!;
  const vinbotPass = () =>
    sync.gameStaffSync(prisma, { left: [], joined: [], done: [], failed: [], wait: false });

  it('promotes the checked people at once, then hands vinbot the roles, tickets and one announcement', async () => {
    const page = await promotionWeek();
    expect(miloOf(page).promotion).toEqual({
      order: 0,
      target: {
        name: 'Chef de Culture',
        roleId: '900000000000000302',
        ticketCategoryIds: ['900000000000000060'],
        emoji: '🍷',
      },
      current: {
        name: 'Saisonnier',
        roleId: '900000000000000301',
        ticketCategoryIds: [],
        emoji: null,
      },
      problem: null,
      sent: null,
    });
    expect(
      await promotions.queuePromotions(prisma, page, [miloOf(page)], 'Bravo\n{promotions}', ACTOR),
    ).toEqual({ ok: true });
    // Même clic depuis la page restée ouverte : refusé dans la transaction, rien en double.
    expect(
      await promotions.queuePromotions(prisma, page, [miloOf(page)], 'Bravo\n{promotions}', ACTOR),
    ).toEqual({ ok: false, error: 'Milo Hart : montée déjà envoyée cette semaine.' });
    const sent = await views.quotasPage(prisma, '2026-12-14', now);
    expect(miloOf(sent).promotion?.sent?.status).toBe('pending');

    const work = await vinbotPass();
    expect(work.promotions.map((item) => item.request)).toEqual([
      expect.objectContaining({
        addRoleId: '900000000000000302',
        removeRoleIds: ['900000000000000301'],
        channelId: null,
        toGrade: 'Chef de Culture',
        ticketCategoryIds: ['900000000000000060'],
        ticketEmoji: '🍷',
      }),
    ]);
    expect(work.announcements.map((item) => item.announcement)).toEqual([
      {
        channelId: '900000000000000050',
        content: 'Bravo\n🍷・Chef de Culture\n<@900000000000000102>',
        mentionIds: ['900000000000000102'],
      },
    ]);
    expect(
      (await prisma.setting.findUniqueOrThrow({ where: { key: 'promotionMessage' } })).value,
    ).toBe('Bravo\n{promotions}');

    // Déjà prise par vinbot : l'annulation lui demande de remettre l'ancien grade, sans annonce.
    expect(await promotions.cancelPromotion(prisma, sent, miloOf(sent), ACTOR)).toEqual({
      ok: true,
    });
    const back = await vinbotPass();
    expect(back.promotions.map((item) => item.request)).toEqual([
      expect.objectContaining({
        addRoleId: '900000000000000301',
        removeRoleIds: ['900000000000000302'],
        channelId: null,
        fromGrade: 'Chef de Culture',
        toGrade: 'Saisonnier',
        ticketCategoryIds: [],
        ticketEmoji: null,
      }),
    ]);
    const again = await views.quotasPage(prisma, '2026-12-14', now);
    expect(miloOf(again).promotion?.sent).toBeNull();
  });

  it('withdraws a promotion vinbot has not taken yet, without asking it anything', async () => {
    const page = await promotionWeek();
    expect(await promotions.queuePromotion(prisma, page, miloOf(page), ACTOR)).toEqual({
      ok: true,
    });
    const sent = await views.quotasPage(prisma, '2026-12-14', now);
    expect(await promotions.cancelPromotion(prisma, sent, miloOf(sent), ACTOR)).toEqual({
      ok: true,
    });
    expect(await vinbotPass()).toMatchObject({ promotions: [], announcements: [] });
    const again = await views.quotasPage(prisma, '2026-12-14', now);
    expect(miloOf(again).promotion?.sent).toBeNull();
    // Annulée deux fois (page restée ouverte) : refusé, rien n'est envoyé à vinbot.
    expect(await promotions.cancelPromotion(prisma, sent, miloOf(sent), ACTOR)).toEqual({
      ok: false,
      error: 'Aucune montée envoyée à annuler pour cette personne.',
    });
  });

  it('answers a waiting vinbot as soon as a promotion is validated', async () => {
    const { announce } = await import('../../apps/website/src/server/live');
    const started = Date.now();
    const waiting = sync.gameStaffSync(
      prisma,
      { left: [], joined: [], done: [], failed: [], wait: true },
      undefined,
      10_000,
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    await prisma.botRequest.create({
      data: {
        kind: 'promote',
        payload: {
          discordId: '900000000000000102',
          removeRoleIds: [],
          addRoleId: '900000000000000302',
          channelId: null,
          employeeName: 'Milo Hart',
          fromGrade: '',
          toGrade: 'Ouvrier',
          bottles: 0,
        },
      },
    });
    announce('grades');
    const answer = await waiting;
    expect(answer.promotions).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('keeps a failed promotion visible instead of retrying it', async () => {
    const request = await prisma.botRequest.create({
      data: {
        kind: 'promote',
        payload: {
          discordId: '900000000000000102',
          removeRoleIds: [],
          addRoleId: '900000000000000302',
          channelId: null,
          employeeName: 'Milo Hart',
          fromGrade: '',
          toGrade: 'Ouvrier',
          bottles: 0,
        },
      },
    });
    await sync.gameStaffSync(prisma, { left: [], joined: [], done: [], failed: [], wait: false });
    await sync.gameStaffSync(prisma, {
      left: [],
      joined: [],
      done: [],
      failed: [{ id: String(request.id), error: 'Employé absent du serveur Discord.' }],
      wait: false,
    });
    const row = await prisma.botRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(row.error).toBe('Employé absent du serveur Discord.');
    expect(
      (
        await sync.gameStaffSync(prisma, {
          left: [],
          joined: [],
          done: [],
          failed: [],
          wait: false,
        })
      ).promotions,
    ).toEqual([]);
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

  it('never lets older history caught up later undo newer facts', async () => {
    const quit = { playerId: '900102', playerCharacter: 'Milo Hart', jobName: 'Vigneron' };
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Vendeur',
        { ...boss, ...recruit },
        '2026-12-10T09:00:00+01:00',
      ),
      entry(
        'recruitment',
        "Milo Hart a quitté l'entreprise Vigneron",
        quit,
        '2026-12-12T09:00:00+01:00',
      ),
    ]);
    // Historique plus ancien relu ensuite (salon rattrapé depuis le début).
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2025-03-01T09:00:00+01:00',
      ),
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Saisonnier',
        { ...boss, ...recruit },
        '2025-03-01T09:01:00+01:00',
      ),
    ]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).toMatchObject({
      active: false,
      gameGrade: 'Vendeur',
    });
  });

  it('puts a rehire back to Employé until the next grade change, and keeps the newest name', async () => {
    const renamed = { ...recruit, targetPlayerCharacter: 'Milo Neuf' };
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Responsable runner',
        { ...boss, ...recruit },
        '2026-06-10T19:49:00+02:00',
      ),
      entry(
        'recruitment',
        "Recrutement de Milo Neuf dans l'entreprise Vigneron",
        { ...boss, ...renamed },
        '2026-12-17T07:12:00+01:00',
      ),
    ]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).toMatchObject({
      name: 'Milo Neuf',
      gameGrade: 'Employé',
    });
    // Un ancien log relu après coup ne rend ni l'ancien nom ni l'ancien grade.
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Chef de Culture',
        { ...boss, ...recruit },
        '2026-05-25T22:31:00+02:00',
      ),
    ]);
    expect(await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).toMatchObject({
      name: 'Milo Neuf',
      gameGrade: 'Employé',
    });
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        'Modification du grade de Milo Neuf: Vendeur',
        { ...boss, ...renamed },
        '2026-12-19T01:57:00+01:00',
      ),
    ]);
    expect(
      (await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).gameGrade,
    ).toBe('Vendeur');
  });

  it('rebuilds names and grades from the newest logs when the reading changes', async () => {
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Vendeur',
        { ...boss, ...recruit },
        '2026-12-10T09:00:00+01:00',
      ),
    ]);
    // Comme laissé par l'ancienne lecture : ancien nom et ancien grade.
    await prisma.employee.update({
      where: { gameId: '900102' },
      data: { name: 'Ancien Nom', gameGrade: 'Saisonnier', gradeAt: null, seenAt: null },
    });
    await prisma.setting.update({ where: { key: 'gameLogParser' }, data: { value: 3 } });
    // Au démarrage du site, sans nouveau log ni vinbot.
    await store.refreshStoredLogs(prisma);
    expect(await prisma.employee.findUniqueOrThrow({ where: { gameId: '900102' } })).toMatchObject({
      name: 'Milo Hart',
      gameGrade: 'Vendeur',
    });
  });

  it('never brings back a deleted employee from old logs, only from a new one', async () => {
    const grade = entry(
      'recruitment',
      'Modification du grade de Milo Hart: Vendeur',
      { ...boss, ...recruit },
      '2026-12-10T09:00:00+01:00',
    );
    await store.storeGameLogs(prisma, [grade]);
    await prisma.employee.delete({ where: { gameId: '900102' } });
    // Ancien log renvoyé, puis relecture de l'historique : il ne revient pas.
    await store.storeGameLogs(prisma, [grade]);
    await prisma.gameLog.update({ where: { sourceId: grade.sourceId }, data: { details: {} } });
    await prisma.setting.update({ where: { key: 'gameLogParser' }, data: { value: 3 } });
    await store.refreshStoredLogs(prisma);
    expect(await prisma.employee.findUnique({ where: { gameId: '900102' } })).toBeNull();
    // Un nouveau log le recrée.
    await store.storeGameLogs(prisma, [
      entry(
        'service',
        'prise de service (Vigneron)',
        { playerId: '900102', playerCharacter: 'Milo Hart', jobName: 'Vigneron' },
        '2026-12-19T10:00:00+01:00',
      ),
    ]);
    expect(await prisma.employee.findUnique({ where: { gameId: '900102' } })).not.toBeNull();
  });

  it('merges the pasted game sheet with the week and adds the employees missing from it', async () => {
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2026-12-15T09:00:00+01:00',
      ),
    ]);
    const sheet = [
      'Nom\tRang\tFactures\tRuns\tVentes\tTotal entreprise\tPart employé\tSalaires\tHeures de service',
      'Ancien Gars\t-\t0\t1000\t0\t1000\t2000\t50\t1h',
    ].join('\n');
    const { parseAccountingSheet } = await import('../../apps/website/src/server/staff/sheet');
    await prisma.setting.create({
      data: {
        key: views.sheetKey('2026-12-14'),
        value: { rows: parseAccountingSheet(sheet).rows },
      },
    });
    const page = await views.accountingPage(
      prisma,
      '2026-12-14',
      new Date('2026-12-19T12:00:00+01:00'),
    );
    expect(page.sheet.lines.map((line) => [line.name, line.status, line.added])).toEqual([
      ['Ancien Gars', 'left', false],
      ['Milo Hart', 'no-service', true],
      ['Nora Vale', 'no-service', true],
    ]);
    // Salaire = salaire fixe du grade, jamais la part employé (2000) ; parti (rang vide) : 0.
    expect(page.sheet.text.split('\n')[0]).toBe('Ancien Gars\t-\t0\t1000\t0\t50\t\t0\t0\t');
  });

  it('counts a week with the grade held at its end, not a promotion made after it', async () => {
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2026-12-15T09:00:00+01:00',
      ),
      // Montée faite la semaine suivante.
      entry(
        'recruitment',
        'Modification du grade de Milo Hart: Saisonnier',
        { ...boss, ...recruit },
        '2026-12-22T10:00:00+01:00',
      ),
    ]);
    const now = new Date('2026-12-23T12:00:00+01:00');
    const gradeOfMilo = async (week: string) =>
      (await views.quotasPage(prisma, week, now)).rows.find((row) => row.gameId === '900102')
        ?.grade;
    expect(await gradeOfMilo('2026-12-14')).toBe('Employé');
    expect(await gradeOfMilo('2026-12-21')).toBe('Saisonnier');
  });

  it('gives the Patron and the Co-Patron the DOT prime of the week profit', async () => {
    await prisma.employee.createMany({
      data: [
        { gameId: '900301', name: 'Nora Vale', gameGrade: 'Patron', active: true },
        { gameId: '900302', name: 'Milo Hart', gameGrade: 'Co-Patron', active: true },
        { gameId: '900303', name: 'Léo Test', gameGrade: 'Saisonnier', active: true },
      ],
    });
    await prisma.setting.create({
      data: {
        key: 'staffRules',
        value: {
          grades: [{ name: 'Saisonnier', minimum: 0, promoteAt: null, salary: 30000, bonus: 1000 }],
        },
      },
    });
    const sheet = [
      'Nom\tRang\tFactures\tRuns\tVentes\tTotal entreprise\tPart employé\tSalaires\tHeures',
      'Nora Vale\tPatron\t0\t0\t0\t200000\t0\t0\t1h',
      'Léo Test\tSaisonnier\t0\t0\t0\t100000\t0\t0\t1h',
    ].join('\n');
    const { parseAccountingSheet } = await import('../../apps/website/src/server/staff/sheet');
    await prisma.setting.createMany({
      data: [
        { key: views.sheetKey('2026-12-14'), value: { rows: parseAccountingSheet(sheet).rows } },
        {
          key: 'declaration:2026-12-14',
          value: {
            rows: [
              { day: '2026-12-15', label: 'Raisin | Club Test', amount: 50000 },
              { day: '2026-12-15', label: '#1 Bidons essence', amount: -20000 },
              // Paniers repas : déductibles à 50 %.
              { day: '2026-12-16', label: '#1 Menu Umami', amount: -40000 },
              // Hors semaine : ignorée.
              { day: '2026-12-22', label: 'Raisin | Plus tard', amount: 999999 },
            ],
            edits: {},
          },
        },
      ],
    });
    const page = await views.accountingPage(
      prisma,
      '2026-12-14',
      new Date('2026-12-19T12:00:00+01:00'),
    );
    // CA brut 300 000 + 50 000. Déductible : 20 000 + 20 000 (paniers à 50 %) + 30 000 de salaire,
    // + le salaire du barème du Patron et du Co-Patron. À 24 % (70 000 + 65 000) le bénéfice
    // tomberait à 145 000 : on retient 20 % (60 000 + 55 000), bénéfice 165 000.
    expect(page.profit).toMatchObject({
      revenue: 350000,
      expenses: 40000,
      salaries: 145000,
      profit: 165000,
      bracket: { rate: 20 },
      primes: { patron: 30000, copatron: 27500 },
    });
    const prime = (gameId: string) => page.bonuses.find((row) => row.gameId === gameId)?.total;
    expect(prime('900301')).toBe(30000);
    expect(prime('900302')).toBe(27500);
    expect(prime('900303')).toBe(0);
    const pay = (name: string) => page.sheet.lines.find((line) => line.name === name);
    expect(pay('Nora Vale')).toMatchObject({ salary: 60000, pay: 90000 });
    expect(pay('Milo Hart')).toMatchObject({ salary: 55000, pay: 82500 });
    expect(pay('Léo Test')).toMatchObject({ salary: 30000 });
  });

  it('asks vinbot to flag a recent departure in the ticket, never an old one', async () => {
    await prisma.setting.create({
      data: {
        key: 'staffRules',
        value: {
          grades: [],
          departures: {
            roleIds: ['900000000000000301'],
            deleteTicket: true,
            transcriptChannelId: '900000000000000403',
          },
        },
      },
    });
    const now = new Date('2026-12-19T12:00:00+01:00');
    const hire = (iso: string) =>
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        iso,
      );
    const quit = (iso: string) =>
      entry(
        'recruitment',
        "Milo Hart a quitté l'entreprise",
        {
          playerId: '900102',
          playerCharacter: 'Milo Hart',
          playerDiscord: '900000000000000102',
          jobName: 'Vigneron',
        },
        iso,
      );
    // Départ rattrapé après coup (plus de 48 h) : pas de signalement.
    await store.storeGameLogs(
      prisma,
      [hire('2026-12-01T09:00:00+01:00'), quit('2026-12-02T09:00:00+01:00')],
      now,
    );
    expect(await prisma.botRequest.count({ where: { kind: 'staff-notice' } })).toBe(0);
    // Réembauché puis parti ce matin : signalé une fois.
    await store.storeGameLogs(
      prisma,
      [hire('2026-12-18T09:00:00+01:00'), quit('2026-12-19T10:00:00+01:00')],
      now,
    );
    const response = await sync.gameStaffSync(prisma, {
      left: [],
      joined: [],
      done: [],
      failed: [],
      wait: false,
    });
    expect(response.notices).toHaveLength(1);
    expect(response.notices[0]!.notice).toMatchObject({
      employeeName: 'Milo Hart',
      discordId: '900000000000000102',
      reason: 'company',
      roleIds: ['900000000000000301'],
      // Départ de l'entreprise avec un salon des transcripts : transcript puis ticket supprimé.
      deleteTicket: true,
      transcriptChannelId: '900000000000000403',
    });
  });

  it('queues a transcript and ticket deletion by hand for a former employee only', async () => {
    await prisma.employee.create({
      data: { gameId: '900102', name: 'Milo Hart', discordId: '900000000000000102', active: true },
    });
    const ask = () => archive.queueTicketArchive(prisma, '900102', ACTOR);
    expect(await ask()).toMatchObject({ ok: false, error: expect.stringMatching(/en poste/) });
    await prisma.employee.update({
      where: { gameId: '900102' },
      data: { active: false, leftAt: new Date('2026-11-02T10:00:00+01:00') },
    });
    // Sans salon des transcripts : refusé, rien n'est demandé.
    expect(await ask()).toMatchObject({ ok: false, error: expect.stringMatching(/transcripts/) });
    await prisma.setting.create({
      data: {
        key: 'staffRules',
        value: {
          departures: {
            recapChannelId: '900000000000000402',
            transcriptChannelId: '900000000000000403',
          },
        },
      },
    });
    expect(await ask()).toEqual({ ok: true });
    expect(await ask()).toMatchObject({ ok: false, error: expect.stringMatching(/Déjà demandé/) });
    const [row] = await prisma.botRequest.findMany({ where: { kind: 'staff-notice' } });
    // Case non cochée : la demande faite à la main supprime quand même le ticket.
    expect(row!.payload).toMatchObject({
      employeeName: 'Milo Hart',
      reason: 'company',
      deleteTicket: true,
      transcriptChannelId: '900000000000000403',
      recapChannelId: '900000000000000402',
    });
  });

  it('queues a whole ticket category for vinbot, never a grade’s ticket category', async () => {
    await prisma.setting.create({
      data: {
        key: 'gameCategories',
        value: [
          { id: '900000000000000501', name: 'Départs', position: 1 },
          { id: '900000000000000502', name: 'Runners', position: 2 },
        ],
      },
    });
    const ask = (id: string) => archive.queueTicketSweep(prisma, id, ACTOR);
    expect(await ask('900000000000000501')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/transcripts/),
    });
    await prisma.setting.create({
      data: {
        key: 'staffRules',
        value: {
          grades: [
            {
              name: 'Runner',
              minimum: 0,
              promoteAt: null,
              ticketCategoryIds: ['900000000000000502'],
            },
          ],
          departures: {
            recapChannelId: '900000000000000402',
            transcriptChannelId: '900000000000000403',
          },
        },
      },
    });
    expect(await ask('900000000000000999')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/inconnue/),
    });
    expect(await ask('900000000000000502')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/grade/),
    });
    expect(await ask('900000000000000501')).toEqual({ ok: true, name: 'Départs' });
    expect(await ask('900000000000000501')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/en cours/),
    });
    const response = await sync.gameStaffSync(prisma, {
      left: [],
      joined: [],
      done: [],
      failed: [],
      wait: false,
    });
    expect(response.sweeps).toEqual([
      {
        id: expect.any(String),
        sweep: {
          categoryId: '900000000000000501',
          transcriptChannelId: '900000000000000403',
          recapChannelId: '900000000000000402',
          keepChannelIds: ['900000000000000402', '900000000000000403'],
        },
      },
    ]);
  });

  it('flags an employee leaving the Discord server once, and tracks who is on it', async () => {
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2026-12-15T09:00:00+01:00',
      ),
    ]);
    const base = { left: [], joined: [], done: [], failed: [], wait: false };
    // Démarrage de vinbot : il envoie ses rôles, le site lui demande qui est sur le serveur.
    const start = await sync.gameStaffSync(prisma, { ...base, roles: [] });
    expect(start.watch?.sort()).toEqual(['900000000000000101', '900000000000000102']);
    const checked = await sync.gameStaffSync(prisma, {
      ...base,
      members: { present: ['900000000000000102'], absent: ['900000000000000101'] },
    });
    expect(checked.notices.map((row) => row.notice.reason)).toEqual(['account']);
    expect(
      (await prisma.employee.findMany({ orderBy: { gameId: 'asc' } })).map((row) => row.onServer),
    ).toEqual([false, true]);
    // Nora, jamais vérifiée et absente : problème de compte signalé une fois.
    const notices = () => prisma.botRequest.count({ where: { kind: 'staff-notice' } });
    expect(await notices()).toBe(1);
    // Milo quitte le serveur : signalé ; un second départ annoncé ne double rien.
    const first = await sync.gameStaffSync(prisma, { ...base, left: ['900000000000000102'] });
    expect(first.notices.map((row) => row.notice.reason)).toEqual(['discord']);
    await sync.gameStaffSync(prisma, { ...base, left: ['900000000000000102'] });
    expect(await notices()).toBe(2);
    // Nora, déjà absente, ne déclenche rien de plus, même vérifiée à nouveau.
    await sync.gameStaffSync(prisma, { ...base, left: ['900000000000000101'] });
    await sync.gameStaffSync(prisma, {
      ...base,
      members: { present: [], absent: ['900000000000000101'] },
    });
    expect(await notices()).toBe(2);
  });

  it('checks a new hire’s Discord account and flags it to the chosen roles when absent', async () => {
    await prisma.setting.create({
      data: {
        key: 'staffRules',
        value: {
          departures: {
            roleIds: ['900000000000000301'],
            alertRoleIds: ['900000000000000302'],
            archiveCategoryId: '900000000000000401',
            recapChannelId: '900000000000000402',
            stripRoles: true,
            deleteTicket: true,
            transcriptChannelId: '900000000000000403',
          },
        },
      },
    });
    const base = { left: [], joined: [], done: [], failed: [], wait: false };
    // Rien à vérifier tant que personne n'est arrivé.
    expect((await sync.gameStaffSync(prisma, base)).watch).toBeUndefined();
    await store.storeGameLogs(prisma, [
      entry(
        'recruitment',
        "Recrutement de Milo Hart dans l'entreprise Vigneron",
        { ...boss, ...recruit },
        '2026-12-19T09:00:00+01:00',
      ),
    ]);
    // Recrue jamais vérifiée : demandée à vinbot au passage suivant, sans attendre son redémarrage.
    const ask = await sync.gameStaffSync(prisma, base);
    expect(ask.watch?.sort()).toEqual(['900000000000000101', '900000000000000102']);
    const told = await sync.gameStaffSync(prisma, {
      ...base,
      members: { present: ['900000000000000101'], absent: ['900000000000000102'] },
    });
    expect(told.watch).toBeUndefined();
    expect(told.notices).toHaveLength(1);
    // Simple message aux rôles prévenus : ni fiche, ni rôles retirés, ni ticket déplacé.
    expect(told.notices[0]!.notice).toMatchObject({
      employeeName: 'Milo Hart',
      reason: 'account',
      playerName: 'milo',
      roleIds: ['900000000000000302'],
      archiveCategoryId: null,
      recapChannelId: null,
      stripRoles: false,
      deleteTicket: false,
      transcriptChannelId: null,
    });
    // Relié à la main au bon compte : revérifié, présent, plus d'alerte.
    await prisma.employee.update({
      where: { gameId: '900102' },
      data: { discordId: '900000000000000199', discordLocked: true, onServer: null },
    });
    expect((await sync.gameStaffSync(prisma, base)).watch).toEqual(['900000000000000199']);
    await sync.gameStaffSync(prisma, {
      ...base,
      members: { present: ['900000000000000199'], absent: [] },
    });
    expect(await prisma.botRequest.count({ where: { kind: 'staff-notice' } })).toBe(1);
  });
});
