'use server';

import type { Transaction } from '@heritage/database';

import { runBackup } from '@/server/backup-run';
import { readBackupConfig } from '@/server/backup-github';
import {
  createAccessAccount,
  deleteAccessAccount,
  hideDiscordMember,
  rotateAccountCode,
  saveAccessMatrix,
  setSiteAccess,
  updateAccountPages,
} from '@/server/council';
import { DomainError } from '@/server/domain/rules';
import { announce } from '@/server/live';
import { requireDatabase, requireMember } from '@/server/session';
import { readAccessRules } from '@/server/site-config';

export type CouncilResult =
  { ok: true; access?: { loginName: string; code: string } } | { ok: false; error: string };

/** Toute action du Conseil : propriétaire seulement, relu en base à chaque envoi. */
async function asOwner(
  work: (
    tx: Transaction,
    actorId: string,
    ownerId: string | null,
  ) => Promise<{ loginName: string; code: string } | void>,
): Promise<CouncilResult> {
  const { member, access } = await requireMember('council');
  if (!access.allowed || access.kind !== 'owner') {
    return { ok: false, error: 'Cet accès est réservé à l’administrateur suprême.' };
  }
  try {
    const result = await requireDatabase().$transaction((tx) =>
      work(tx, member.id, readAccessRules().ownerId),
    );
    announce('access', 'members');
    return result ? { ok: true, access: result } : { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, error: error.message };
    throw error;
  }
}

const accountId = (id: unknown) => {
  if (typeof id !== 'string' || id.length > 64) throw new DomainError('Compte introuvable.', 404);
  return id;
};

export async function saveCouncilAccess(
  selected: string[],
  permissions: Record<string, Record<string, boolean>>,
) {
  return asOwner((tx, actor) => saveAccessMatrix(tx, actor, selected, permissions));
}

export async function createCouncilAccount(input: {
  loginName: string;
  displayName: string;
  pages: string[];
}) {
  return asOwner((tx, actor) => createAccessAccount(tx, actor, input));
}

export async function updateCouncilAccount(id: string, pages: string[]) {
  return asOwner((tx, actor) => updateAccountPages(tx, actor, accountId(id), pages));
}

export async function rotateCouncilCode(id: string) {
  return asOwner((tx, actor) => rotateAccountCode(tx, actor, accountId(id)));
}

export async function deleteCouncilAccount(id: string) {
  return asOwner((tx, actor) => deleteAccessAccount(tx, actor, accountId(id)));
}

/** « Retirer de la liste » un compte Discord (son blocage éventuel reste). */
export async function hideCouncilMember(id: string) {
  return asOwner((tx, actor, owner) => hideDiscordMember(tx, actor, accountId(id), owner));
}

export async function setCouncilSiteAccess(id: string, blocked: boolean) {
  return asOwner((tx, actor, owner) =>
    setSiteAccess(tx, actor, accountId(id), blocked === true, owner),
  );
}

/** « Sauvegarder maintenant » : propriétaire seulement (ADR 0007). */
export async function backupCouncilNow(): Promise<CouncilResult> {
  const { access } = await requireMember('council');
  if (!access.allowed || access.kind !== 'owner') {
    return { ok: false, error: 'Cet accès est réservé à l’administrateur suprême.' };
  }
  const config = readBackupConfig(process.env);
  if (!config) return { ok: false, error: 'Sauvegarde non configurée dans Coolify.' };
  const error = await runBackup(requireDatabase(), config);
  return error ? { ok: false, error: `Sauvegarde échouée : ${error}.` } : { ok: true };
}
