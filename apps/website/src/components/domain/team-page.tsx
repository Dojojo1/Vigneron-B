'use client';

import { useState } from 'react';

import type { Pagination } from '@/server/domain/views';

import { ListPagination } from './pagination';

export interface TeamMember {
  id: string;
  displayName: string;
  discordName: string;
  avatarUrl: string | null;
}

/** Photo, ou les initiales si l'image ne se charge pas (static/app.js, `teamPage`). */
function MemberAvatar({ member }: { member: TeamMember }) {
  const [failed, setFailed] = useState(false);
  const avatar = failed ? null : member.avatarUrl;
  return (
    <span className="avatar member-avatar">
      <span aria-hidden={avatar ? true : undefined}>{member.displayName.slice(0, 2)}</span>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo de profil (Discord ou base)
        <img
          src={avatar}
          alt={`Photo de profil de ${member.displayName}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : null}
    </span>
  );
}

/** Équipe : les comptes qui ont accès au site. */
export function TeamPage({
  members,
  pagination,
}: {
  members: TeamMember[];
  pagination: Pagination;
}) {
  return (
    <>
      <div className="team-grid">
        {members.length ? (
          members.map((member) => (
            <article className="panel member" key={member.id}>
              <MemberAvatar member={member} />
              <h3>{member.displayName}</h3>
              <p>{member.discordName}</p>
            </article>
          ))
        ) : (
          <p className="empty">Aucun compte à afficher.</p>
        )}
      </div>
      <ListPagination page={pagination} />
    </>
  );
}
