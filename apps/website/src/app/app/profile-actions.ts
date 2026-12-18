'use server';

import { audit } from '@/server/audit';
import { customNameAllowed } from '@/server/identity';
import { MAX_AVATAR_BYTES, processAvatar } from '@/server/images';
import { announce } from '@/server/live';
import { requireDatabase, requireMember } from '@/server/session';

type Result = { ok: true } | { ok: false; error: string };

const snapshot = (member: { displayName: string | null; avatarHash: string | null }) => ({
  displayName: member.displayName,
  avatar: member.avatarHash,
});

/** « Enregistrer mon profil » : pseudo (accès par code seulement) et photo propre au site. */
export async function saveProfile(form: FormData): Promise<Result> {
  const { member } = await requireMember('profile');
  const db = requireDatabase();
  const rawName = form.get('displayName');
  let name: string | null | undefined;
  if (customNameAllowed(member) && typeof rawName === 'string') {
    name = rawName.trim();
    if (name.length < 1 || name.length > 60)
      return { ok: false, error: 'Choisis un pseudo de 1 à 60 caractères.' };
  }
  const file = form.get('photo');
  let avatar: Awaited<ReturnType<typeof processAvatar>> | undefined;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_AVATAR_BYTES)
      return { ok: false, error: 'Choisis une photo de 10 Mo maximum.' };
    avatar = await processAvatar(new Uint8Array(await file.arrayBuffer()));
    if (!avatar)
      return { ok: false, error: 'Photo invalide : utilise un véritable JPG, PNG ou WebP.' };
  }
  if (name === undefined && !avatar) return { ok: true };
  await db.$transaction(async (tx) => {
    const before = await tx.member.findUniqueOrThrow({
      where: { id: member.id },
      select: { displayName: true, avatarHash: true },
    });
    const after = await tx.member.update({
      where: { id: member.id },
      data: {
        ...(name !== undefined ? { displayName: name } : {}),
        ...(avatar
          ? { avatar: avatar.bytes, avatarType: avatar.type, avatarHash: avatar.hash }
          : {}),
      },
      select: { displayName: true, avatarHash: true },
    });
    await audit(tx, {
      actorId: member.id,
      kind: avatar ? 'avatar_changed' : 'profile_changed',
      page: 'profile',
      result: 'success',
      detail: { before: snapshot(before), after: snapshot(after) },
    });
  });
  announce('members');
  return { ok: true };
}

/** « Rétablir mon profil Discord » / « Rétablir le profil d’origine » : nom et photo d'origine. */
export async function resetProfile(): Promise<Result> {
  const { member } = await requireMember('profile');
  await requireDatabase().$transaction(async (tx) => {
    const before = await tx.member.findUniqueOrThrow({
      where: { id: member.id },
      select: { displayName: true, avatarHash: true },
    });
    await tx.member.update({
      where: { id: member.id },
      data: { displayName: null, avatar: null, avatarType: null, avatarHash: null },
    });
    await audit(tx, {
      actorId: member.id,
      kind: 'profile_changed',
      page: 'profile',
      result: 'success',
      detail: { before: snapshot(before), after: { displayName: null, avatar: null } },
    });
  });
  announce('members');
  return { ok: true };
}
