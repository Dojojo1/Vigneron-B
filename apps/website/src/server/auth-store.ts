import type { Database, Transaction } from '@heritage/database';

import {
  decideAccess,
  type AccessDenial,
  type MemberAccess,
  type MemberAccessInput,
} from './access';
import { audit } from './audit';
import type { DiscordGuildMember } from './discord-login';
import { PAGES } from './pages';
import { DAY_MS, type SessionPolicy } from './session-policy';
import { DECOY_CODE_HASH, newToken, sameText, tokenHash, verifyAccessCode } from './secrets';
import type { AccessRules } from './site-config';

/**
 * Connexions et sessions en base, sans cookie ni Next.js : testées contre PostgreSQL.
 * Seule l'empreinte du jeton de session est gardée (comme le site actuel).
 */

const MEMBER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  discordAvatar: true,
  avatarType: true,
  avatarHash: true,
  inGuild: true,
  createdAt: true,
  lastLoginAt: true,
  block: { select: { memberId: true } },
  accessAccount: { select: { loginName: true, pages: true, expiresAt: true } },
  roles: {
    select: {
      role: {
        select: {
          id: true,
          name: true,
          position: true,
          active: true,
          inDomain: true,
          permissions: { where: { allowed: true }, select: { page: true } },
        },
      },
    },
  },
} as const;

type LoadedMember = NonNullable<Awaited<ReturnType<typeof loadMember>>>;

function loadMember(db: Database | Transaction, id: string) {
  return db.member.findUnique({ where: { id }, select: MEMBER_SELECT });
}

function accessInput(member: LoadedMember): MemberAccessInput {
  return {
    id: member.id,
    inGuild: member.inGuild,
    blocked: member.block !== null,
    accessAccount: member.accessAccount,
    roles: member.roles.map(({ role }) => ({
      id: role.id,
      name: role.name,
      position: role.position,
      active: role.active,
      inDomain: role.inDomain,
      pages: new Set(role.permissions.map((permission) => permission.page)),
    })),
  };
}

export interface SignedInMember {
  id: string;
  username: string;
  displayName: string | null;
  discordAvatar: string;
  hasCustomAvatar: boolean;
  /** Empreinte de la photo choisie, `null` sans photo. */
  avatarHash: string | null;
  loginName: string | null;
  createdAt: Date;
  lastLoginAt: Date;
}

function publicMember(member: LoadedMember): SignedInMember {
  return {
    id: member.id,
    username: member.username,
    displayName: member.displayName,
    discordAvatar: member.discordAvatar,
    hasCustomAvatar: member.avatarType !== null,
    avatarHash: member.avatarType !== null ? member.avatarHash : null,
    loginName: member.accessAccount?.loginName ?? null,
    createdAt: member.createdAt,
    lastLoginAt: member.lastLoginAt,
  };
}

/** Ce qu'une connexion réussie renvoie : le jeton à poser en cookie et la page d'arrivée. */
export interface OpenedSession {
  token: string;
  memberId: string;
  access: Extract<MemberAccess, { allowed: true }>;
}

async function openSession(
  tx: Transaction,
  memberId: string,
  expiresAt: Date,
  now: Date,
  previousToken: string | undefined,
) {
  const token = newToken();
  await tx.session.deleteMany({ where: { expiresAt: { lte: now } } });
  // L'ancienne session du navigateur est fermée : une connexion remplace la précédente.
  if (previousToken)
    await tx.session.deleteMany({ where: { tokenHash: tokenHash(previousToken) } });
  await tx.session.create({
    data: { tokenHash: tokenHash(token), memberId, expiresAt, createdAt: now },
  });
  return token;
}

function snapshot(member: LoadedMember | null) {
  if (!member) return null;
  return {
    username: member.username,
    inGuild: member.inGuild,
    roles: member.roles.map(({ role }) => role.id).sort(),
  };
}

class SignInRefused extends Error {
  constructor(readonly reason: AccessDenial) {
    super(`Sign-in refused: ${reason}`);
  }
}

export type DiscordSignIn = OpenedSession | { refused: AccessDenial | 'roles_pending' };

/**
 * Connexion Discord. Refusée sans le rôle Employé (sauf pour le propriétaire) ou si le compte est
 * bloqué. Le membre est créé ou mis à jour avec ses rôles du moment ; le bot les tient ensuite à
 * jour.
 */
export async function signInWithDiscord(
  prisma: Database,
  player: DiscordGuildMember,
  rules: AccessRules,
  policy: SessionPolicy,
  { now = new Date(), previousToken }: { now?: Date; previousToken?: string | undefined } = {},
): Promise<DiscordSignIn> {
  const refuse = async (reason: AccessDenial | 'roles_pending') => {
    await prisma.$transaction((tx) =>
      audit(tx, {
        actorId: player.userId,
        kind: 'login_failed',
        result: 'refused',
        detail: { provider: 'discord', reason },
      }),
    );
    return { refused: reason } as const;
  };

  const isOwner = player.userId === rules.ownerId;
  if (!isOwner && (!rules.employeeRoleId || !player.roles.includes(rules.employeeRoleId))) {
    return refuse('employee_required');
  }
  const known = await prisma.discordRole.findMany({
    where: { id: { in: player.roles } },
    select: { id: true },
  });
  const knownIds = known.map((role) => role.id);
  // Le bot n'a pas encore envoyé ce rôle : sans lui, la session serait aussitôt refusée.
  if (!isOwner && !knownIds.includes(rules.employeeRoleId ?? '')) return refuse('roles_pending');

  try {
    return await prisma.$transaction(async (tx) => {
      const before = await loadMember(tx, player.userId);
      const profile = { username: player.displayName, discordAvatar: player.avatar, inGuild: true };
      await tx.member.upsert({
        where: { id: player.userId },
        create: { id: player.userId, ...profile, createdAt: now, lastLoginAt: now, checkedAt: now },
        // Retiré de la liste du Conseil : il y revient dès qu'il se reconnecte.
        update: { ...profile, lastLoginAt: now, checkedAt: now, hiddenFromCouncil: false },
      });
      await tx.memberRole.deleteMany({ where: { memberId: player.userId } });
      if (knownIds.length > 0) {
        await tx.memberRole.createMany({
          data: knownIds.map((roleId) => ({ memberId: player.userId, roleId })),
        });
      }
      const after = await loadMember(tx, player.userId);
      if (!after) throw new Error('Member missing after sign-in');
      const access = decideAccess(accessInput(after), rules, PAGES, now);
      // Refus (compte bloqué…) : on annule tout ce qui vient d'être écrit.
      if (!access.allowed) throw new SignInRefused(access.reason);
      const token = await openSession(
        tx,
        player.userId,
        new Date(now.getTime() + policy.durationMs),
        now,
        previousToken,
      );
      await audit(tx, {
        actorId: player.userId,
        kind: 'login',
        result: 'ok',
        detail: { provider: 'discord', before: snapshot(before), after: snapshot(after) },
      });
      return { token, memberId: player.userId, access };
    });
  } catch (error) {
    if (error instanceof SignInRefused) return refuse(error.reason);
    throw error;
  }
}

const LOGIN_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,39}$/;

/**
 * Connexion par code d'accès (personne extérieure). Toujours la même réponse en cas d'échec, que
 * le nom existe ou non, et le même temps de calcul.
 */
export async function signInWithCode(
  prisma: Database,
  loginName: string,
  code: string,
  rules: AccessRules,
  policy: SessionPolicy,
  { now = new Date(), previousToken }: { now?: Date; previousToken?: string | undefined } = {},
): Promise<OpenedSession | null> {
  const validInput = LOGIN_NAME.test(loginName) && code.length > 0 && code.length <= 128;
  const account = validInput
    ? await prisma.accessAccount.findUnique({
        where: { loginName: loginName.toLowerCase() },
        select: { memberId: true, codeHash: true },
      })
    : null;
  const encoded = account?.codeHash ?? DECOY_CODE_HASH;
  const verified = (await verifyAccessCode(validInput ? code : '', encoded)) && validInput;

  return prisma.$transaction(async (tx) => {
    const member = account ? await loadMember(tx, account.memberId) : null;
    const current = member?.accessAccount
      ? await tx.accessAccount.findUnique({
          where: { memberId: member.id },
          select: { codeHash: true },
        })
      : null;
    const access = member ? decideAccess(accessInput(member), rules, PAGES, now) : null;
    // Le code a pu changer pendant la vérification : on exige encore la même empreinte.
    const unchanged = current !== null && sameText(current.codeHash, encoded);
    if (!verified || !member || !unchanged || !access?.allowed || access.kind !== 'code') {
      await audit(tx, {
        actorId: member?.id ?? null,
        kind: 'login_failed',
        result: 'refused',
        detail: { provider: 'access_code', reason: 'credentials' },
      });
      return null;
    }
    const sessionEnd = now.getTime() + policy.durationMs;
    const accountEnd = member.accessAccount?.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
    const token = await openSession(
      tx,
      member.id,
      new Date(Math.min(sessionEnd, accountEnd)),
      now,
      previousToken,
    );
    await tx.member.update({ where: { id: member.id }, data: { lastLoginAt: now } });
    await audit(tx, {
      actorId: member.id,
      kind: 'login',
      result: 'ok',
      detail: { provider: 'access_code' },
    });
    return { token, memberId: member.id, access };
  });
}

export type SessionCheck =
  | { member: SignedInMember; access: Extract<MemberAccess, { allowed: true }> }
  | { member: null; reason: 'session' | AccessDenial };

/**
 * Relit la session et le membre à chaque requête : un changement de rôle ou un blocage s'applique
 * aussitôt. Sans le rôle Employé, toutes ses sessions sont fermées (comme le site actuel). La
 * session est prolongée au plus une fois par jour.
 */
export async function checkSession(
  prisma: Database,
  token: string | undefined,
  rules: AccessRules,
  policy: SessionPolicy,
  now = new Date(),
): Promise<SessionCheck> {
  if (!token || token.length > 128) return { member: null, reason: 'session' };
  const hash = tokenHash(token);
  const session = await prisma.session.findFirst({
    where: { tokenHash: hash, expiresAt: { gt: now } },
    select: { memberId: true, expiresAt: true },
  });
  if (!session) return { member: null, reason: 'session' };
  const member = await loadMember(prisma, session.memberId);
  if (!member) return { member: null, reason: 'session' };
  const access = decideAccess(accessInput(member), rules, PAGES, now);

  if (!access.allowed) {
    if (access.reason === 'employee_required' || access.reason === 'membership') {
      await prisma.$transaction(async (tx) => {
        const closed = await tx.session.deleteMany({ where: { memberId: member.id } });
        if (closed.count > 0) {
          await audit(tx, {
            actorId: member.id,
            kind: 'access_revoked',
            result: 'revoked',
            detail: {
              reason: access.reason === 'membership' ? 'membership' : 'employee_role_required',
              before: { connected: true },
              after: { connected: false },
            },
          });
        }
      });
    }
    return { member: null, reason: access.reason };
  }

  const renewEvery = Math.min(DAY_MS, policy.durationMs / 4);
  if (session.expiresAt.getTime() - now.getTime() <= policy.durationMs - renewEvery) {
    const accountEnd = member.accessAccount?.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
    const expiresAt = new Date(Math.min(now.getTime() + policy.durationMs, accountEnd));
    await prisma.session.updateMany({
      where: { tokenHash: hash, expiresAt: { gt: now } },
      data: { expiresAt },
    });
  }
  return { member: publicMember(member), access };
}

/** Déconnexion : la session est supprimée et l'événement journalisé. */
export async function endSession(prisma: Database, token: string | undefined) {
  if (!token || token.length > 128) return;
  await prisma.$transaction(async (tx) => {
    const session = await tx.session.findUnique({
      where: { tokenHash: tokenHash(token) },
      select: { memberId: true },
    });
    if (!session) return;
    await tx.session.delete({ where: { tokenHash: tokenHash(token) } });
    await audit(tx, {
      actorId: session.memberId,
      kind: 'logout',
      result: 'ok',
      detail: { before: { connected: true }, after: { connected: false } },
    });
  });
}

/** Membres qui peuvent ouvrir le site aujourd'hui (page « Équipe »), dans l'ordre d'arrivée. */
export async function listSiteMembers(prisma: Database, rules: AccessRules, now = new Date()) {
  const members = await prisma.member.findMany({
    select: MEMBER_SELECT,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return members
    .map((member) => ({
      member: publicMember(member),
      access: decideAccess(accessInput(member), rules, PAGES, now),
    }))
    .filter((entry) => entry.access.allowed);
}
