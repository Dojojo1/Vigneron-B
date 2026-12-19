import type { DiscordMember, DiscordMembersSyncResponse } from '@heritage/contracts';
import type { Database } from '@heritage/database';

import type { AccessRules } from './site-config';

/** Compte du site relié à Discord, tel qu'il est en base avant la synchronisation. */
export interface LinkedMember {
  id: string;
}

export interface MemberUpdate {
  id: string;
  inGuild: boolean;
  /** Rôles connus du site uniquement : un rôle pas encore synchronisé est ignoré. */
  roleIds: string[];
}

export interface MemberSyncPlan {
  updates: MemberUpdate[];
  /** Comptes à couper : absents du serveur ou sans le rôle Employé (sauf le propriétaire). */
  revoke: string[];
}

/**
 * Décide, pour chaque compte relié à Discord, de ses rôles et de son accès. Sans rôle Employé
 * configuré, personne n'est coupé : une configuration manquante ne doit pas fermer le site.
 */
export function planMemberSync(
  linked: readonly LinkedMember[],
  members: readonly DiscordMember[],
  knownRoleIds: ReadonlySet<string>,
  rules: AccessRules,
): MemberSyncPlan {
  const rolesById = new Map(members.map((member) => [member.userId, member.roles]));
  const updates: MemberUpdate[] = [];
  const revoke: string[] = [];
  for (const { id } of linked) {
    const roles = rolesById.get(id);
    const inGuild = roles !== undefined;
    updates.push({ id, inGuild, roleIds: (roles ?? []).filter((role) => knownRoleIds.has(role)) });
    if (id === rules.ownerId || !rules.employeeRoleId) continue;
    if (!inGuild || !roles.includes(rules.employeeRoleId)) revoke.push(id);
  }
  return { updates, revoke };
}

/**
 * Liste complète des membres du serveur, envoyée par le bot à chaque arrivée, départ ou
 * changement de rôles. Met à jour les rôles des comptes reliés à Discord et ferme les sessions de
 * ceux qui ont perdu l'accès, comme le site actuel.
 */
export async function syncDiscordMembers(
  prisma: Database,
  members: readonly DiscordMember[],
  rules: AccessRules,
): Promise<DiscordMembersSyncResponse> {
  const [linked, roles] = await Promise.all([
    // Les accès par code ne sont pas des comptes Discord.
    prisma.member.findMany({ where: { accessAccount: null }, select: { id: true } }),
    prisma.discordRole.findMany({ select: { id: true } }),
  ]);
  const plan = planMemberSync(linked, members, new Set(roles.map((role) => role.id)), rules);
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    for (const { id, inGuild, roleIds } of plan.updates) {
      await tx.member.update({ where: { id }, data: { inGuild, checkedAt: now } });
      await tx.memberRole.deleteMany({ where: { memberId: id } });
      if (roleIds.length > 0) {
        await tx.memberRole.createMany({
          data: roleIds.map((roleId) => ({ memberId: id, roleId })),
        });
      }
    }
    const signedIn = await tx.session.findMany({
      where: { memberId: { in: plan.revoke } },
      distinct: ['memberId'],
      select: { memberId: true },
    });
    await tx.session.deleteMany({ where: { memberId: { in: plan.revoke } } });
    // Employés connus par leur compte Discord : leurs rôles donnent le grade (ADR 0008).
    const employees = await tx.employee.findMany({
      where: { discordId: { not: null } },
      select: { gameId: true, discordId: true },
    });
    const rolesById = new Map(members.map((member) => [member.userId, member.roles]));
    for (const employee of employees) {
      const roles = rolesById.get(employee.discordId!);
      await tx.employee.update({
        where: { gameId: employee.gameId },
        data: { onServer: roles !== undefined, discordRoles: roles ?? [] },
      });
    }
    return { status: 'ok', linked: plan.updates.length, revoked: signedIn.length };
  });
}
