import type { PageId } from './pages';
import type { AccessRules } from './site-config';

/**
 * Règles d'accès du site actuel (`backend/security.py`), sans base ni réseau : elles sont testées
 * seules et appliquées à chaque requête sur des données relues en base.
 */

export interface RoleLike {
  id: string;
  name: string;
  position: number;
}

/**
 * Rôle prioritaire : le plus haut dans Discord ; à position égale, le plus petit identifiant
 * l'emporte (ordre de Discord). `null` sans rôle : la personne n'a que `@everyone`.
 */
export function highestRole<T extends RoleLike>(roles: readonly T[]): T | null {
  return roles.reduce<T | null>((best, role) => {
    if (!best) return role;
    if (role.position !== best.position) return role.position > best.position ? role : best;
    return BigInt(role.id) < BigInt(best.id) ? role : best;
  }, null);
}

export interface MemberRoleInput extends RoleLike {
  active: boolean;
  /** Rôle du domaine (Conseil des Accès) : lui seul peut ouvrir des pages. */
  inDomain: boolean;
  /** Pages permises à ce rôle. */
  pages: ReadonlySet<string>;
}

/** Ce qu'il faut savoir d'un membre pour décider de son accès. */
export interface MemberAccessInput {
  id: string;
  inGuild: boolean;
  blocked: boolean;
  /** Rôles Discord du membre ; un rôle disparu du serveur reste listé avec `active: false`. */
  roles: readonly MemberRoleInput[];
  /** Accès par code : pages choisies et date de fin. Absent pour un membre Discord. */
  accessAccount: { pages: readonly string[]; expiresAt: Date | null } | null;
}

export type AccessDenial =
  /** Bloqué par l'administration (Conseil des Accès). */
  | 'site_access_revoked'
  /** A quitté le serveur Discord. */
  | 'membership'
  /** N'a plus le rôle Employé. */
  | 'employee_required'
  /** Accès par code arrivé à sa date de fin. */
  | 'expired';

export type MemberAccess =
  | { allowed: false; reason: AccessDenial }
  | {
      allowed: true;
      kind: 'owner' | 'discord' | 'code';
      /** Rôle affiché et utilisé pour les droits ; « Accès individuel » pour un code. */
      role: RoleLike | null;
      /** Pages ouvertes à ce membre, `profile` compris. */
      pages: ReadonlySet<PageId | string>;
    };

/** Le rôle du code d'accès, comme dans le site actuel. */
export const CODE_ROLE: RoleLike = { id: 'access-code', name: 'Accès individuel', position: 0 };

/** Pages du seul propriétaire : jamais données par un rôle ou un accès individuel. */
const OWNER_PAGES = new Set(['council', 'grades']);

export function decideAccess(
  member: MemberAccessInput,
  rules: AccessRules,
  allPages: readonly { id: string }[],
  now: Date,
): MemberAccess {
  if (member.id === rules.ownerId) {
    return {
      allowed: true,
      kind: 'owner',
      role: highestRole(member.roles.filter((role) => role.active)),
      pages: new Set(allPages.map((page) => page.id)),
    };
  }
  if (member.blocked) return { allowed: false, reason: 'site_access_revoked' };

  const account = member.accessAccount;
  if (account) {
    if (account.expiresAt && account.expiresAt <= now) return { allowed: false, reason: 'expired' };
    const pages = new Set<string>(['profile']);
    for (const page of account.pages) if (!OWNER_PAGES.has(page)) pages.add(page);
    return { allowed: true, kind: 'code', role: CODE_ROLE, pages };
  }

  if (!member.inGuild) return { allowed: false, reason: 'membership' };
  // Comme le site actuel : sans rôle Employé configuré, personne n'entre (sauf le propriétaire).
  if (!rules.employeeRoleId || !member.roles.some((role) => role.id === rules.employeeRoleId)) {
    return { allowed: false, reason: 'employee_required' };
  }
  const role = highestRole(member.roles.filter((role) => role.active));
  const pages = new Set<string>(['profile']);
  // Seul le rôle prioritaire compte, et seulement s'il fait partie des rôles du domaine.
  if (role?.inDomain) for (const page of role.pages) if (!OWNER_PAGES.has(page)) pages.add(page);
  return { allowed: true, kind: 'discord', role, pages };
}

/** Une page est ouverte au membre ; « Classements » suit le droit de « Statistiques ». */
export function canOpen(access: MemberAccess, page: string): boolean {
  if (!access.allowed) return false;
  return access.pages.has(page === 'rankings' && access.kind !== 'owner' ? 'stats' : page);
}

/** Page d'arrivée après connexion : le tableau de bord si permis, sinon « Mon Registre ». */
export function landingPage(access: MemberAccess): 'overview' | 'profile' {
  return canOpen(access, 'overview') ? 'overview' : 'profile';
}
