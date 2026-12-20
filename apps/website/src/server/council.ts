import { randomBytes } from 'node:crypto';
import type { Database, Transaction } from '@heritage/database';

import { audit } from './audit';
import { backupStatus } from './backup-run';
import { DomainError } from './domain/rules';
import { memberName } from './identity';
import { PAGES } from './pages';
import { hashAccessCode, newAccessCode } from './secrets';

/**
 * Le Conseil des Accès (`static/access-council.js`, `access-accounts.js` et `backend/app.py`) :
 * rôles du domaine, droits par page, accès par code, blocages. Réservé au propriétaire ; chaque
 * changement est écrit au journal permanent avec ses valeurs avant/après.
 */

/** Pages réglables par rôle : les pages privées, sans Classements (qui suit Statistiques), et les droits. */
export const COUNCIL_PAGES = [
  ...PAGES.filter((page) => page.kind === 'private' && page.id !== 'rankings').map(
    ({ id, label }) => ({ id, label }),
  ),
  // Droit sans page : valider les montées de grade (page Quotas & grades).
  { id: 'promote', label: 'Valider les montées de grade' },
];
const COUNCIL_PAGE_IDS = new Set<string>(COUNCIL_PAGES.map((page) => page.id));

export const LOGIN_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,39}$/;

export async function councilData(db: Database, ownerId: string | null) {
  const [roles, members, backup] = await Promise.all([
    db.discordRole.findMany({
      where: { active: true },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      include: { permissions: true },
    }),
    db.member.findMany({
      where: { hiddenFromCouncil: false },
      orderBy: [{ lastLoginAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        username: true,
        displayName: true,
        inGuild: true,
        lastLoginAt: true,
        block: { select: { memberId: true } },
        accessAccount: { select: { loginName: true, pages: true, expiresAt: true } },
        roles: { select: { role: { select: { name: true, position: true } } } },
      },
    }),
    backupStatus(db),
  ]);
  return {
    backup,
    pages: COUNCIL_PAGES,
    roles: roles.map((role) => ({
      id: role.id,
      name: role.name,
      inDomain: role.inDomain,
      pages: role.permissions
        .filter((item) => item.allowed && COUNCIL_PAGE_IDS.has(item.page))
        .map((item) => item.page),
    })),
    accounts: members.map((member) => ({
      id: member.id,
      name: memberName({ ...member, loginName: member.accessAccount?.loginName ?? null }),
      code: member.accessAccount !== null,
      loginName: member.accessAccount?.loginName ?? null,
      pages: member.accessAccount?.pages ?? [],
      expiresAt: member.accessAccount?.expiresAt?.getTime() ?? null,
      roles: [...member.roles]
        .sort((a, b) => b.role.position - a.role.position)
        .map(({ role }) => role.name),
      lastLoginAt: member.lastLoginAt.getTime(),
      blocked: member.block !== null,
      inGuild: member.inGuild,
      protected: member.id === ownerId,
    })),
  };
}

export type CouncilData = Awaited<ReturnType<typeof councilData>>;

function cleanPages(pages: unknown) {
  if (!Array.isArray(pages) || pages.length > COUNCIL_PAGES.length * 2) {
    throw new DomainError('Catégories invalides.');
  }
  const result = [...new Set(pages.filter((page): page is string => typeof page === 'string'))];
  if (result.some((page) => !COUNCIL_PAGE_IDS.has(page)))
    throw new DomainError('Catégorie inconnue.');
  return COUNCIL_PAGES.map((page) => page.id).filter((id) => result.includes(id));
}

/** « Appliquer les rôles » et « Enregistrer les autorisations » : rôles retenus et leurs pages. */
export async function saveAccessMatrix(
  tx: Transaction,
  actorId: string,
  selected: unknown,
  permissions: unknown,
) {
  if (
    !Array.isArray(selected) ||
    selected.length > 500 ||
    selected.some((id) => typeof id !== 'string')
  ) {
    throw new DomainError('Sélection de rôles invalide.');
  }
  const matrix = (permissions ?? {}) as Record<string, unknown>;
  if (typeof matrix !== 'object' || Array.isArray(matrix))
    throw new DomainError('Autorisations invalides.');
  const roles = await tx.discordRole.findMany({
    where: { active: true },
    include: { permissions: true },
  });
  const known = new Map(roles.map((role) => [role.id, role]));
  const retained = new Set(selected as string[]);
  if ([...retained].some((id) => !known.has(id)))
    throw new DomainError('Rôle inconnu : recharge la page.', 409);
  const snapshot = (list: typeof roles) =>
    Object.fromEntries(
      list
        .filter((role) => role.inDomain)
        .map((role) => [
          role.id,
          role.permissions
            .filter((item) => item.allowed)
            .map((item) => item.page)
            .sort(),
        ]),
    );
  const before = snapshot(roles);
  for (const role of roles) {
    const keep = retained.has(role.id);
    const raw = matrix[role.id];
    const pages =
      keep && raw && typeof raw === 'object' && !Array.isArray(raw)
        ? COUNCIL_PAGES.map((page) => page.id).filter(
            (id) => (raw as Record<string, unknown>)[id] === true,
          )
        : [];
    await tx.discordRole.update({ where: { id: role.id }, data: { inDomain: keep } });
    await tx.pagePermission.deleteMany({ where: { roleId: role.id } });
    if (pages.length) {
      await tx.pagePermission.createMany({
        data: pages.map((page) => ({ roleId: role.id, page, allowed: true })),
      });
    }
  }
  const after = snapshot(
    await tx.discordRole.findMany({ where: { active: true }, include: { permissions: true } }),
  );
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    await audit(tx, {
      actorId,
      kind: 'access_matrix_changed',
      page: 'council',
      result: 'success',
      detail: { before, after },
    });
  }
}

/** Nouvel accès par pseudo et code ; le code n'est renvoyé qu'ici, jamais gardé en clair. */
export async function createAccessAccount(
  tx: Transaction,
  actorId: string,
  input: { loginName: unknown; displayName: unknown; pages: unknown },
) {
  const loginName = typeof input.loginName === 'string' ? input.loginName.trim() : '';
  if (!LOGIN_NAME.test(loginName)) {
    throw new DomainError(
      'Pseudo de connexion : 3 à 40 caractères (lettres, chiffres, point, tiret).',
    );
  }
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  if (displayName.length < 1 || displayName.length > 60) {
    throw new DomainError('Nom affiché : 1 à 60 caractères.');
  }
  const pages = cleanPages(input.pages);
  const lower = loginName.toLowerCase();
  if (await tx.accessAccount.findUnique({ where: { loginName: lower } })) {
    throw new DomainError('Ce pseudo de connexion est déjà utilisé.', 409);
  }
  const code = newAccessCode();
  const id = `guest-${randomBytes(12).toString('hex')}`;
  await tx.member.create({
    data: {
      id,
      username: loginName,
      displayName,
      inGuild: false,
      accessAccount: {
        create: {
          loginName: lower,
          codeHash: await hashAccessCode(code),
          pages,
          createdBy: actorId,
        },
      },
    },
  });
  await audit(tx, {
    actorId,
    kind: 'access_account_created',
    page: 'council',
    result: 'success',
    detail: { record: id, after: { loginName: lower, displayName, pages } },
  });
  return { loginName: lower, code };
}

async function codeAccount(tx: Transaction, id: string) {
  const account = await tx.accessAccount.findUnique({ where: { memberId: id } });
  if (!account) throw new DomainError('Accès individuel introuvable.', 404);
  return account;
}

export async function updateAccountPages(
  tx: Transaction,
  actorId: string,
  id: string,
  pages: unknown,
) {
  const account = await codeAccount(tx, id);
  const next = cleanPages(pages);
  if (JSON.stringify(next) === JSON.stringify(account.pages)) return;
  await tx.accessAccount.update({
    where: { memberId: id },
    data: { pages: next, createdBy: actorId },
  });
  await audit(tx, {
    actorId,
    kind: 'access_account_permissions_changed',
    page: 'council',
    result: 'success',
    detail: { record: id, before: { pages: account.pages }, after: { pages: next } },
  });
}

/** Nouveau code : l'ancien et toutes les sessions de la personne cessent de fonctionner. */
export async function rotateAccountCode(tx: Transaction, actorId: string, id: string) {
  const account = await codeAccount(tx, id);
  const code = newAccessCode();
  await tx.accessAccount.update({
    where: { memberId: id },
    data: { codeHash: await hashAccessCode(code), createdBy: actorId },
  });
  await tx.session.deleteMany({ where: { memberId: id } });
  await audit(tx, {
    actorId,
    kind: 'access_account_code_rotated',
    page: 'council',
    result: 'success',
    detail: { record: id },
  });
  return { loginName: account.loginName, code };
}

export async function deleteAccessAccount(tx: Transaction, actorId: string, id: string) {
  const account = await codeAccount(tx, id);
  // Le membre (et ses sessions) disparaît ; le journal garde son identifiant.
  await tx.member.delete({ where: { id } });
  await audit(tx, {
    actorId,
    kind: 'access_account_deleted',
    page: 'council',
    result: 'success',
    detail: { record: id, before: { loginName: account.loginName, pages: account.pages } },
  });
}

/**
 * « Retirer de la liste » un compte Discord : il quitte la liste du Conseil et ses sessions sont
 * coupées. Un blocage reste en place ; sans blocage, il revient à sa prochaine connexion.
 */
export async function hideDiscordMember(
  tx: Transaction,
  actorId: string,
  id: string,
  ownerId: string | null,
) {
  if (id === ownerId) throw new DomainError('Le compte du propriétaire est protégé.', 403);
  const member = await tx.member.findUnique({
    where: { id },
    select: {
      accessAccount: { select: { memberId: true } },
      block: { select: { memberId: true } },
    },
  });
  if (!member) throw new DomainError('Compte introuvable.', 404);
  if (member.accessAccount) throw new DomainError('Un accès par code se supprime avec son bouton.');
  await tx.member.update({ where: { id }, data: { hiddenFromCouncil: true } });
  await tx.session.deleteMany({ where: { memberId: id } });
  await audit(tx, {
    actorId,
    kind: 'member_hidden',
    page: 'council',
    result: 'success',
    detail: { record: id, blocked: member.block !== null },
  });
}

/** Révoquer (sessions coupées, connexions refusées) ou réactiver l'accès au site. */
export async function setSiteAccess(
  tx: Transaction,
  actorId: string,
  id: string,
  blocked: boolean,
  ownerId: string | null,
) {
  if (id === ownerId) throw new DomainError('Le compte du propriétaire est protégé.', 403);
  const member = await tx.member.findUnique({ where: { id }, select: { block: true } });
  if (!member) throw new DomainError('Compte introuvable.', 404);
  if ((member.block !== null) === blocked) return;
  if (blocked) {
    await tx.accessBlock.create({ data: { memberId: id, blockedBy: actorId } });
    await tx.session.deleteMany({ where: { memberId: id } });
  } else {
    await tx.accessBlock.delete({ where: { memberId: id } });
  }
  await audit(tx, {
    actorId,
    kind: blocked ? 'site_access_revoked' : 'site_access_restored',
    page: 'council',
    result: 'success',
    detail: { record: id, before: { blocked: !blocked }, after: { blocked } },
  });
}
