import type { ReactNode } from 'react';

import { DomainShell } from '@/components/domain-shell';
import { canOpen } from '@/server/access';
import { memberAvatarUrl } from '@/server/avatars';
import { memberName } from '@/server/identity';
import { activeBatch } from '@/server/domain/views';
import { PAGES } from '@/server/pages';
import { requireDatabase, requireMember } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Espace connecté : cadre commun (menu, barre du haut) avec les pages ouvertes au membre. */
export default async function DomainLayout({ children }: { children: ReactNode }) {
  const { member, access } = await requireMember();
  const db = requireDatabase();
  const code = member.loginName !== null;
  const [saved, batch] = await Promise.all([
    db.setting.findUnique({ where: { key: 'navigationOrder' } }),
    canOpen(access, 'machines') ? activeBatch(db) : null,
  ]);
  // Ordre du menu choisi par le propriétaire ; une page absente de la liste va à la fin.
  const positions = new Map(
    (Array.isArray(saved?.value) ? (saved.value as string[]) : []).map((id, index) => [id, index]),
  );
  const pages = PAGES.filter((page) => canOpen(access, page.id))
    .map(({ id, label, icon }) => ({ id, label, icon }))
    .sort((a, b) => (positions.get(a.id) ?? 1000) - (positions.get(b.id) ?? 1000));
  const shellMember = {
    id: member.id,
    name: memberName(member),
    roleLabel:
      access.kind === 'owner' ? 'Administrateur Suprême' : (access.role?.name ?? 'Employé'),
    avatarUrl: memberAvatarUrl(member),
    supreme: access.kind === 'owner',
    pages: pages.map((page) => page.id),
    providerNote: code
      ? 'Profil personnel · accès individuel'
      : 'Profil personnel · identité Discord vérifiée',
  };
  return (
    <DomainShell
      member={shellMember}
      pages={pages}
      reminders={
        canOpen(access, 'machines')
          ? batch
            ? { id: batch.id, finishAt: batch.finishAt }
            : false
          : null
      }
    >
      {children}
    </DomainShell>
  );
}
