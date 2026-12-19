import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '@heritage/database';

import type * as BotService from '../../apps/website/src/server/bot/service';
import type * as SiteDatabase from '../../apps/website/src/server/database';
import type * as DomainRun from '../../apps/website/src/server/domain/run';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;
const EMPLOYEE = '900000000000000001';
const MANAGER = '900000000000000002';
const MEMBER = '900000000000000010';

describe.skipIf(!url)('Bot link against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 1,
  });
  const { prisma } = database;
  let service: typeof BotService;
  let run: typeof DomainRun;
  let site: typeof SiteDatabase;

  beforeAll(async () => {
    // runDomainAction utilise la connexion du site : la même base jetable.
    process.env.DATABASE_URL = url;
    process.env.DISCORD_EMPLOYEE_ROLE_ID = EMPLOYEE;
    delete process.env.SITE_OWNER_DISCORD_ID;
    service = await import('../../apps/website/src/server/bot/service');
    run = await import('../../apps/website/src/server/domain/run');
    site = await import('../../apps/website/src/server/database');
    site.shareTestDatabase(database);
  });

  beforeEach(async () => {
    await prisma.botRequest.deleteMany();
    await prisma.idempotencyKey.deleteMany();
    await prisma.coffreLog.deleteMany();
    await prisma.sale.deleteMany();
    await prisma.salesArchive.deleteMany();
    await prisma.machine.deleteMany();
    await prisma.setting.deleteMany();
    await prisma.domainEvent.deleteMany();
    await prisma.accessBlock.deleteMany();
    await prisma.memberRole.deleteMany();
    await prisma.member.deleteMany();
    await prisma.pagePermission.deleteMany();
    await prisma.discordRole.deleteMany();
    await prisma.discordRole.createMany({
      data: [
        { id: EMPLOYEE, name: 'Employé', position: 1, inDomain: true },
        { id: MANAGER, name: 'Responsable', position: 5, inDomain: true },
      ],
    });
    await prisma.pagePermission.createMany({
      data: [
        { roleId: MANAGER, page: 'sales', allowed: true },
        { roleId: MANAGER, page: 'machines', allowed: true },
      ],
    });
  });
  afterAll(async () => {
    site.shareTestDatabase(null);
    await database.close();
  });

  const actor = { id: MEMBER, name: 'Lily', roles: [EMPLOYEE, MANAGER] };

  it('checks Discord permissions with the roles read by the bot', async () => {
    expect(await service.discordActorCanUse(prisma, actor, 'sales')).toBe(true);
    expect(await service.discordActorCanUse(prisma, actor, 'tombola')).toBe(false);
    // Sans le rôle Employé, ou bloqué sur le site : refusé.
    expect(
      await service.discordActorCanUse(prisma, { id: MEMBER, roles: [MANAGER] }, 'sales'),
    ).toBe(false);
    await prisma.member.create({ data: { id: MEMBER, username: 'lily' } });
    await prisma.accessBlock.create({ data: { memberId: MEMBER, blockedBy: 'owner' } });
    expect(await service.discordActorCanUse(prisma, actor, 'sales')).toBe(false);
  });

  it('runs a Discord action once, then hands the change to the bot queue', async () => {
    const input = {
      page: 'sales' as const,
      action: 'add-sale' as const,
      id: null,
      values: { group: 'Rubi Oscuro', employee: 'Lily', amount: '', receivedDate: '' },
      actor: { id: MEMBER, name: 'Lily' },
      idempotencyKey: 'discord-123456789012345678',
      source: 'discord' as const,
      channelId: '900000000000000099',
    };
    const first = await run.runDomainAction(input);
    expect(first).toEqual({ ok: true, record: '042' });
    expect(await run.runDomainAction(input)).toMatchObject({ ok: true, duplicate: true });

    const sale = await prisma.sale.findFirstOrThrow();
    expect(sale).toMatchObject({ employee: 'Lily', giver: '315715', amount: 5_000_000n });

    const response = await service.poll(prisma, { done: [], failed: [] });
    expect(response.requests).toHaveLength(1);
    expect(response.requests[0]?.payload).toMatchObject({
      page: 'sales',
      action: 'add-sale',
      record: '042',
      actorName: 'Lily',
      channelId: '900000000000000099',
    });
    // Prise par le bot : plus reproposée tant qu'elle n'a pas expiré.
    expect((await service.poll(prisma, { done: [], failed: [] })).requests).toHaveLength(0);
    await service.poll(prisma, { done: [response.requests[0]!.id], failed: [] });
    expect(await prisma.botRequest.count({ where: { doneAt: null } })).toBe(0);
    expect(await prisma.setting.findUnique({ where: { key: 'botLastSeen' } })).not.toBeNull();
  });

  it('keeps one list of people and groups for the site and the bot', async () => {
    const act = (action: 'add-choice' | 'remove-choice', values: Record<string, string>) =>
      run.runDomainAction({
        page: 'sales',
        action,
        id: null,
        values,
        actor: { id: MEMBER, name: 'Lily' },
      });
    expect(await act('add-choice', { kind: 'group', name: 'Obscyde' })).toMatchObject({ ok: true });
    expect(await act('add-choice', { kind: 'group', name: 'obscyde' })).toEqual({
      ok: false,
      error: 'Ce groupe existe déjà.',
    });
    expect(
      await act('add-choice', { kind: 'employee', name: 'Nova', gameId: '123456' }),
    ).toMatchObject({
      ok: true,
    });
    expect(await act('remove-choice', { kind: 'employee', name: 'Lily' })).toMatchObject({
      ok: true,
    });
    const poll = await service.poll(prisma, { done: [], failed: [] });
    expect(poll.choices.groups).toContain('Obscyde');
    expect(poll.choices.employees.map((employee) => employee.label)).toContain('Nova 123456');
    expect(poll.choices.employees.map((employee) => employee.label)).not.toContain('Lily');
  });

  it('asks for the end-of-cycle notice, then a reminder every 15 minutes', async () => {
    const now = Date.now();
    await prisma.machine.create({
      data: {
        id: 30,
        amount: 1_000_000n,
        launchedBy: 'Lily',
        actorId: MEMBER,
        startedAt: new Date(now - 5 * 3_600_000),
      },
    });
    expect(await service.dueReminders(prisma, now)).toEqual([
      { machineId: 30, amount: 1_000_000, first: true },
    ]);
    await service.linkMessage(
      prisma,
      { kind: 'machine-notice', id: '30', messageId: '900000000000000500', first: true },
      new Date(now),
    );
    expect(await service.dueReminders(prisma, now + 60_000)).toEqual([]);
    expect(await service.dueReminders(prisma, now + 15 * 60_000)).toEqual([
      { machineId: 30, amount: 1_000_000, first: false },
    ]);
    const view = await service.botView(prisma, {
      kind: 'machine',
      messageId: '900000000000000500',
    });
    expect(view.machine?.id).toBe(30);
    // « Reset rappels » coupe les rappels sans toucher au lot.
    await run.runDomainAction({
      page: 'machines',
      action: 'mute-reminders',
      id: null,
      values: {},
      actor: { id: MEMBER, name: 'Lily' },
    });
    expect(await service.dueReminders(prisma, now + 30 * 60_000)).toEqual([]);
  });

  it('names each new lot after its week, like the current bot', async () => {
    const launch = () =>
      run.runDomainAction({
        page: 'machines',
        action: 'add-machine',
        id: null,
        values: { amount: '1000000' },
        actor: { id: MEMBER, name: 'Lily' },
      });
    expect(await launch()).toMatchObject({ ok: true });
    await prisma.machine.updateMany({ data: { recovered: true } });
    expect(await launch()).toMatchObject({ ok: true });
    const labels = (await prisma.machine.findMany({ orderBy: { id: 'asc' } })).map(
      (machine) => machine.lotLabel,
    );
    expect(labels[0]).toMatch(/^lot-s\d{2}-1$/);
    expect(labels[1]).toBe(labels[0]!.replace(/1$/, '2'));
  });

  it('never reminds an older lot whose recovery was undone', async () => {
    const now = Date.now();
    await prisma.machine.createMany({
      data: [
        {
          id: 41,
          amount: 1_000_000n,
          launchedBy: 'Lily',
          startedAt: new Date(now - 10 * 3_600_000),
        },
        {
          id: 42,
          amount: 1_000_000n,
          launchedBy: 'Lily',
          startedAt: new Date(now - 5 * 3_600_000),
          recovered: true,
        },
      ],
    });
    expect(await service.dueReminders(prisma, now)).toEqual([]);
  });

  it('archives the finished week on Monday, never on the first pass', async () => {
    await prisma.sale.create({
      data: {
        id: 50,
        group: 'Rubi Oscuro',
        giver: '1',
        amount: 5_000_000n,
        employee: 'Lily',
        createdAt: new Date('2026-12-09T12:00:00Z'),
      },
    });
    await service.weeklySalesReset(prisma, new Date('2026-12-10T12:00:00Z'));
    expect(await prisma.sale.count({ where: { archive: null } })).toBe(1);
    await service.weeklySalesReset(prisma, new Date('2026-12-14T00:05:00+01:00'));
    // Le nom vient de la semaine qui vient de finir (horloge réelle de l'action).
    const archive = await prisma.salesArchive.findFirstOrThrow();
    expect(archive.mode).toBe('auto');
    expect(archive.name).toMatch(/^\d{4}-s\d{2}$/);
    expect(await prisma.sale.count({ where: { archive: archive.name } })).toBe(1);
    // Une seule fois par semaine.
    await service.weeklySalesReset(prisma, new Date('2026-12-14T10:00:00+01:00'));
    expect(await prisma.salesArchive.count()).toBe(1);
  });

  it('stores relayed coffre logs once and only moves the cursor forward', async () => {
    const log = {
      messageId: '900000000000000600',
      sourceId: '900000000000000601',
      eventAt: '2026-12-01T20:00:00+01:00',
      action: 'deposit',
      itemId: 'saleMoney',
      amount: 1_000_000,
      playerName: 'Lily',
      playerDiscord: null,
      sourceUrl: 'https://discord.com/channels/1/2/3',
    };
    await service.storeCoffreLogs(prisma, { logs: [log], cursor: '900000000000000700' });
    await service.storeCoffreLogs(prisma, { logs: [log], cursor: '900000000000000650' });
    expect(await prisma.coffreLog.count()).toBe(1);
    expect((await service.poll(prisma, { done: [], failed: [] })).coffreCursor).toBe(
      '900000000000000700',
    );
  });
});
