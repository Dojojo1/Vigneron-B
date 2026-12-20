import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '@heritage/database';

import type * as Council from '../../apps/website/src/server/council';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;

const OWNER = '900000000000000099';
const LEFT = '900000000000000201';
const REVOKED = '900000000000000202';

describe.skipIf(!url)('Access council against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 1,
  });
  const { prisma } = database;
  let council: typeof Council;
  const listed = async () =>
    (await council.councilData(prisma, OWNER)).accounts.map((account) => account.id);

  beforeAll(async () => {
    council = await import('../../apps/website/src/server/council');
  });
  beforeEach(async () => {
    await prisma.member.deleteMany({ where: { id: { in: [OWNER, LEFT, REVOKED] } } });
    await prisma.member.createMany({
      data: [OWNER, LEFT, REVOKED].map((id) => ({ id, username: `membre-${id.slice(-3)}` })),
    });
    await prisma.accessBlock.create({ data: { memberId: REVOKED, blockedBy: OWNER } });
  });
  afterAll(() => database.close());

  it('takes a Discord account off the list and keeps its block', async () => {
    await prisma.$transaction((tx) => council.hideDiscordMember(tx, OWNER, LEFT, OWNER));
    await prisma.$transaction((tx) => council.hideDiscordMember(tx, OWNER, REVOKED, OWNER));
    const ids = await listed();
    expect(ids).toContain(OWNER);
    expect(ids).not.toContain(LEFT);
    expect(ids).not.toContain(REVOKED);
    expect(await prisma.accessBlock.findUnique({ where: { memberId: REVOKED } })).not.toBeNull();
    const line = await prisma.auditEntry.findFirst({
      where: { kind: 'member_hidden' },
      orderBy: { id: 'desc' },
    });
    expect(line?.detail).toEqual({ record: REVOKED, blocked: true });
  });

  it('protects the owner account', async () => {
    await expect(
      prisma.$transaction((tx) => council.hideDiscordMember(tx, OWNER, OWNER, OWNER)),
    ).rejects.toThrow('protégé');
    expect(await listed()).toContain(OWNER);
  });
});
