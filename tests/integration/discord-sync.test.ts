import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { syncDiscordMembers } from '../../apps/website/src/server/discord-members';
import { syncDiscordRoles } from '../../apps/website/src/server/discord-roles';
import { createDatabase } from '@heritage/database';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;
const EMPLOYEE = '900000000000000001';
const OFFICER = '900000000000000002';
const rules = { employeeRoleId: EMPLOYEE, ownerId: null };

describe.skipIf(!url)('Discord sync against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 1,
  });
  const { prisma } = database;

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.memberRole.deleteMany();
    await prisma.member.deleteMany();
    await prisma.discordRole.deleteMany();
  });
  afterAll(() => database.close());

  it('creates roles, then marks a vanished role inactive without deleting it', async () => {
    await syncDiscordRoles(prisma, [
      { id: EMPLOYEE, name: 'Employé', color: 0, position: 1 },
      { id: OFFICER, name: 'Officier', color: 0, position: 2 },
    ]);
    await syncDiscordRoles(prisma, [{ id: EMPLOYEE, name: 'Employé', color: 0, position: 1 }]);
    const roles = await prisma.discordRole.findMany({ orderBy: { id: 'asc' } });
    expect(roles.map(({ id, active }) => ({ id, active }))).toEqual([
      { id: EMPLOYEE, active: true },
      { id: OFFICER, active: false },
    ]);
  });

  it('updates roles and closes the sessions of whoever lost access', async () => {
    await syncDiscordRoles(prisma, [
      { id: EMPLOYEE, name: 'Employé', color: 0, position: 1 },
      { id: OFFICER, name: 'Officier', color: 0, position: 2 },
    ]);
    const expiresAt = new Date(Date.now() + 86_400_000);
    for (const id of ['900000000000000010', '900000000000000011']) {
      await prisma.member.create({ data: { id, username: id } });
      await prisma.session.create({ data: { tokenHash: `hash-${id}`, memberId: id, expiresAt } });
    }

    const result = await syncDiscordMembers(
      prisma,
      [
        { userId: '900000000000000010', roles: [EMPLOYEE, OFFICER] },
        { userId: '900000000000000011', roles: [OFFICER] },
      ],
      rules,
    );

    expect(result).toEqual({ status: 'ok', linked: 2, revoked: 1 });
    expect(await prisma.session.count({ where: { memberId: '900000000000000011' } })).toBe(0);
    expect(await prisma.session.count({ where: { memberId: '900000000000000010' } })).toBe(1);
    const roles = await prisma.memberRole.findMany({ where: { memberId: '900000000000000010' } });
    expect(roles.map((role) => role.roleId).sort()).toEqual([EMPLOYEE, OFFICER]);
  });

  it('refuses any change to the permanent journal', async () => {
    const entry = await prisma.auditEntry.create({ data: { kind: 'test', detail: {} } });
    await expect(
      prisma.auditEntry.update({ where: { id: entry.id }, data: { kind: 'changed' } }),
    ).rejects.toThrow();
    await expect(prisma.auditEntry.delete({ where: { id: entry.id } })).rejects.toThrow();
  });
});
