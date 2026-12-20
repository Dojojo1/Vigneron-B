import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import {
  checkSession,
  endSession,
  signInWithCode,
  signInWithDiscord,
} from '../../apps/website/src/server/auth-store';
import { syncDiscordMembers } from '../../apps/website/src/server/discord-members';
import { syncDiscordRoles } from '../../apps/website/src/server/discord-roles';
import { hashAccessCode, tokenHash } from '../../apps/website/src/server/secrets';
import { createDatabase } from '@heritage/database';

// Base jetable uniquement (jamais une vraie base) : sans TEST_DATABASE_URL, ces tests sont sautés.
const url = process.env.TEST_DATABASE_URL;
const EMPLOYEE = '900000000000000001';
const OFFICER = '900000000000000002';
const OWNER = '900000000000000099';
const PLAYER = '900000000000000010';
const rules = { employeeRoleId: EMPLOYEE, ownerId: OWNER };
const DAY = 86_400_000;
const policy = { durationMs: 30 * DAY };
const now = new Date('2026-12-18T12:00:00Z');

const player = (roles: string[], userId = PLAYER) => ({
  userId,
  displayName: 'Joueur',
  avatar: '',
  roles,
});

describe.skipIf(!url)('sign-in and sessions against PostgreSQL', () => {
  const database = createDatabase(url ?? 'postgresql://unused@127.0.0.1/unused', {
    maxConnections: 1,
  });
  const { prisma } = database;
  let auditStart = 0n;

  // Le journal est permanent : on ne lit que les lignes écrites par le test en cours.
  const auditSince = () =>
    prisma.auditEntry.findMany({
      where: { id: { gt: auditStart } },
      orderBy: { id: 'asc' },
      select: { kind: true, actorId: true, detail: true },
    });

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.memberRole.deleteMany();
    await prisma.member.deleteMany();
    await prisma.discordRole.deleteMany();
    await syncDiscordRoles(prisma, [
      { id: EMPLOYEE, name: 'Employé', color: 0, position: 1 },
      { id: OFFICER, name: 'Officier', color: 0, position: 2 },
    ]);
    await prisma.discordRole.update({ where: { id: OFFICER }, data: { inDomain: true } });
    await prisma.pagePermission.create({ data: { roleId: OFFICER, page: 'sales', allowed: true } });
    auditStart = (await prisma.auditEntry.aggregate({ _max: { id: true } }))._max.id ?? 0n;
  });
  afterAll(() => database.close());

  it('signs in an employee, stores only the token fingerprint and journals the login', async () => {
    const result = await signInWithDiscord(prisma, player([EMPLOYEE, OFFICER]), rules, policy, {
      now,
    });
    if ('refused' in result) throw new Error(result.refused);
    expect(result.access.role?.id).toBe(OFFICER);

    const sessions = await prisma.session.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.tokenHash).toBe(tokenHash(result.token));
    expect(sessions[0]?.expiresAt.getTime()).toBe(now.getTime() + policy.durationMs);

    const check = await checkSession(prisma, result.token, rules, policy, now);
    expect(check.member?.username).toBe('Joueur');
    expect(check.member && [...check.access.pages].sort()).toEqual(['profile', 'sales']);
    expect((await auditSince()).map((entry) => entry.kind)).toEqual(['login']);
  });

  it('brings back to the council list a member taken off it who signs in again', async () => {
    await prisma.member.create({
      data: { id: PLAYER, username: 'Joueur', hiddenFromCouncil: true },
    });
    const result = await signInWithDiscord(prisma, player([EMPLOYEE]), rules, policy, { now });
    if ('refused' in result) throw new Error(result.refused);
    expect((await prisma.member.findUnique({ where: { id: PLAYER } }))?.hiddenFromCouncil).toBe(
      false,
    );
  });

  it('refuses without the employee role, writes nothing but the refusal', async () => {
    const result = await signInWithDiscord(prisma, player([OFFICER]), rules, policy, { now });
    expect(result).toEqual({ refused: 'employee_required' });
    expect(await prisma.member.count()).toBe(0);
    expect(await auditSince()).toMatchObject([
      { kind: 'login_failed', detail: { reason: 'employee_required' } },
    ]);
  });

  it('refuses a blocked member and rolls back the profile update', async () => {
    await prisma.member.create({
      data: { id: PLAYER, username: 'Ancien nom', block: { create: { blockedBy: OWNER } } },
    });
    const result = await signInWithDiscord(prisma, player([EMPLOYEE]), rules, policy, { now });
    expect(result).toEqual({ refused: 'site_access_revoked' });
    expect((await prisma.member.findUnique({ where: { id: PLAYER } }))?.username).toBe(
      'Ancien nom',
    );
    expect(await prisma.session.count()).toBe(0);
  });

  it('waits for the bot when the employee role is not known yet', async () => {
    await prisma.discordRole.delete({ where: { id: EMPLOYEE } });
    const result = await signInWithDiscord(prisma, player([EMPLOYEE]), rules, policy, { now });
    expect(result).toEqual({ refused: 'roles_pending' });
  });

  it('closes every session of a member who lost the employee role', async () => {
    const first = await signInWithDiscord(prisma, player([EMPLOYEE]), rules, policy, { now });
    if ('refused' in first) throw new Error(first.refused);
    await syncDiscordMembers(prisma, [{ userId: PLAYER, roles: [OFFICER] }], {
      ...rules,
      // Le bot coupe déjà les sessions ; on vérifie ici que la relecture le fait aussi.
      employeeRoleId: null,
    });
    const check = await checkSession(prisma, first.token, rules, policy, now);
    expect(check).toEqual({ member: null, reason: 'employee_required' });
    expect(await prisma.session.count()).toBe(0);
    expect((await auditSince()).map((entry) => entry.kind)).toEqual(['login', 'access_revoked']);
  });

  it('renews a session at most once a day and replaces the previous one at login', async () => {
    const first = await signInWithDiscord(prisma, player([EMPLOYEE]), rules, policy, { now });
    if ('refused' in first) throw new Error(first.refused);
    const later = new Date(now.getTime() + 2 * DAY);
    await checkSession(prisma, first.token, rules, policy, later);
    const renewed = await prisma.session.findUniqueOrThrow({
      where: { tokenHash: tokenHash(first.token) },
    });
    expect(renewed.expiresAt.getTime()).toBe(later.getTime() + policy.durationMs);

    const second = await signInWithDiscord(prisma, player([EMPLOYEE]), rules, policy, {
      now: later,
      previousToken: first.token,
    });
    if ('refused' in second) throw new Error(second.refused);
    expect(await prisma.session.count()).toBe(1);
    expect((await checkSession(prisma, first.token, rules, policy, later)).member).toBeNull();
  });

  it('signs in with an access code, capped by its end date, then signs out', async () => {
    const expiresAt = new Date(now.getTime() + 2 * DAY);
    await prisma.member.create({
      data: {
        id: 'guest-test',
        username: 'Invité',
        accessAccount: {
          create: {
            loginName: 'invite',
            codeHash: await hashAccessCode('HER-test-code'),
            pages: ['sales'],
            expiresAt,
            createdBy: OWNER,
          },
        },
      },
    });

    expect(await signInWithCode(prisma, 'invite', 'mauvais', rules, policy, { now })).toBeNull();
    const session = await signInWithCode(prisma, 'Invite', 'HER-test-code', rules, policy, {
      now,
    });
    expect(session?.access.kind).toBe('code');
    const stored = await prisma.session.findFirstOrThrow();
    expect(stored.expiresAt).toEqual(expiresAt);

    await endSession(prisma, session?.token);
    expect(await prisma.session.count()).toBe(0);
    expect((await auditSince()).map((entry) => entry.kind)).toEqual([
      'login_failed',
      'login',
      'logout',
    ]);
  });
});
