import { discordAvatarUrl } from './discord-login';

/** Image d'un accès par code sans photo : la lettre H du domaine (comme le site actuel). */
export const GUEST_AVATAR = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#14232c"/><text x="50" y="70" text-anchor="middle" font-family="Georgia,serif" font-size="62" fill="#c9ac7f">H</text></svg>',
).toString('base64')}`;

const snowflake = /^\d{17,20}$/;

/** Photo affichée d'un membre : la photo choisie, sinon celle de Discord, sinon le H du domaine. */
export function memberAvatarUrl(member: {
  id: string;
  discordAvatar: string;
  avatarHash: string | null;
}) {
  if (member.avatarHash)
    return `/api/avatars/${encodeURIComponent(member.id)}?v=${member.avatarHash}`;
  return snowflake.test(member.id)
    ? discordAvatarUrl(member.id, member.discordAvatar)
    : GUEST_AVATAR;
}
