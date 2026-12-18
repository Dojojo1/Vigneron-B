import type { ReactNode } from 'react';

import { DomainShell } from '@/components/domain-shell';
import { canOpen } from '@/server/access';
import { discordAvatarUrl } from '@/server/discord-login';
import { PAGES } from '@/server/pages';
import { requireMember } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Espace connecté : cadre commun (menu, barre du haut) avec les pages ouvertes au membre. */
export default async function DomainLayout({ children }: { children: ReactNode }) {
  const { member, access } = await requireMember();
  const code = member.loginName !== null;
  const shellMember = {
    name: member.displayName || member.username,
    roleLabel:
      access.kind === 'owner' ? 'Administrateur Suprême' : (access.role?.name ?? 'Employé'),
    avatarUrl: code ? null : discordAvatarUrl(member.id, member.discordAvatar),
    providerNote: code
      ? 'Profil personnel · accès individuel'
      : 'Profil personnel · identité Discord vérifiée',
  };
  const pages = PAGES.filter((page) => canOpen(access, page.id)).map(({ id, label, icon }) => ({
    id,
    label,
    icon,
  }));
  return (
    <DomainShell member={shellMember} pages={pages}>
      {children}
    </DomainShell>
  );
}
