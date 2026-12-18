import type { Metadata } from 'next';

import { canOpen } from '@/server/access';
import { discordAvatarUrl } from '@/server/discord-login';
import { PAGES } from '@/server/pages';
import { requireMember } from '@/server/session';

import { signOut } from '../auth-actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'L’Héritage · Le domaine' };

// Espace connecté provisoire : montre qui est connecté et les pages ouvertes par son rôle. Les vraies
// pages arrivent avec la reprise de l'apparence puis en phases 4 et 5.
export default async function DomainPage({
  searchParams,
}: {
  searchParams: Promise<{ refus?: string }>;
}) {
  const { member, access } = await requireMember();
  const { refus } = await searchParams;
  const name = member.displayName || member.username;
  const avatar = member.loginName ? null : discordAvatarUrl(member.id, member.discordAvatar);
  return (
    <main>
      <h1>Le domaine</h1>
      {refus ? <p role="alert">Ton rôle prioritaire ne permet pas cet accès.</p> : null}
      <p>
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element -- image Discord, sans optimisation
          <img src={avatar} alt="" width={48} height={48} />
        ) : null}{' '}
        <strong>{name}</strong> ·{' '}
        {access.kind === 'owner' ? 'Administrateur Suprême' : (access.role?.name ?? 'Sans rôle')}
      </p>
      <h2>Pages ouvertes</h2>
      <ul>
        {PAGES.filter((page) => canOpen(access, page.id)).map((page) => (
          <li key={page.id}>{page.label}</li>
        ))}
      </ul>
      <form action={signOut}>
        <button type="submit">Se déconnecter</button>
      </form>
    </main>
  );
}
