import { discordSnowflakeSchema } from '@heritage/contracts';
import { z } from 'zod';

/**
 * Connexion par Discord : OAuth2 écrit à la main, scopes `identify` et `guilds.members.read`, comme
 * le site actuel. Le jeton Discord ne sert qu'à lire le membre du serveur : il n'est ni gardé ni
 * journalisé. Les rôles sont ensuite tenus à jour par le bot (ADR 0005).
 */

const DISCORD_API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 10_000;
/** Même adresse de retour que le site actuel : l'application Discord n'a pas à changer. */
export const DISCORD_CALLBACK_PATH = '/auth/callback';

const configSchema = z.object({
  DISCORD_CLIENT_ID: discordSnowflakeSchema,
  DISCORD_CLIENT_SECRET: z.string().min(1),
  DISCORD_GUILD_ID: discordSnowflakeSchema,
  SITE_URL: z.url().refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    );
  }),
});

export interface DiscordLoginConfig {
  clientId: string;
  clientSecret: string;
  guildId: string;
  redirectUri: string;
}

/** Configuration complète et valide, sinon `null` : la connexion Discord est indisponible. */
export function readDiscordLoginConfig(
  environment: Readonly<Record<string, string | undefined>>,
): DiscordLoginConfig | null {
  const parsed = configSchema.safeParse(environment);
  if (!parsed.success) return null;
  const env = parsed.data;
  return {
    clientId: env.DISCORD_CLIENT_ID,
    clientSecret: env.DISCORD_CLIENT_SECRET,
    guildId: env.DISCORD_GUILD_ID,
    redirectUri: new URL(DISCORD_CALLBACK_PATH, env.SITE_URL).toString(),
  };
}

export function authorizeUrl(config: DiscordLoginConfig, state: string) {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    scope: 'identify guilds.members.read',
    redirect_uri: config.redirectUri,
    state,
    prompt: 'consent',
  }).toString();
  return url.toString();
}

const tokenSchema = z.object({ access_token: z.string().min(1) });

const guildMemberSchema = z.object({
  user: z.object({
    id: discordSnowflakeSchema,
    username: z.string().min(1).max(64),
    global_name: z.string().max(64).nullish(),
    avatar: z
      .string()
      .regex(/^(a_)?[0-9a-f]{32}$/)
      .nullish(),
  }),
  nick: z.string().max(64).nullish(),
  roles: z.array(discordSnowflakeSchema).max(250),
});

export interface DiscordGuildMember {
  userId: string;
  /** Surnom sur le serveur, sinon nom affiché, sinon nom d'utilisateur. */
  displayName: string;
  /** Image de profil Discord (empreinte), vide si aucune. */
  avatar: string;
  roles: string[];
}

/** Lit la réponse `GET /users/@me/guilds/{id}/member`. */
export function parseGuildMember(body: unknown): DiscordGuildMember {
  const member = guildMemberSchema.parse(body);
  const name = [member.nick, member.user.global_name, member.user.username]
    .map((value) => value?.trim())
    .find(Boolean);
  return {
    userId: member.user.id,
    displayName: name ?? member.user.username,
    avatar: member.user.avatar ?? '',
    roles: [...new Set(member.roles)],
  };
}

export class DiscordLoginError extends Error {
  constructor(readonly reason: 'authorization_expired' | 'discord_unavailable') {
    super(`Discord sign-in failed: ${reason}`);
    this.name = 'DiscordLoginError';
  }
}

/**
 * Échange le code contre un jeton puis lit le membre du serveur. `null` si la personne n'est pas
 * sur le serveur. Les erreurs ne contiennent ni le code ni le jeton.
 */
export async function readGuildMember(
  config: DiscordLoginConfig,
  code: string,
): Promise<DiscordGuildMember | null> {
  const tokenResponse = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  // Code déjà utilisé ou expiré : la personne doit recommencer.
  if (tokenResponse.status === 400) throw new DiscordLoginError('authorization_expired');
  if (!tokenResponse.ok) throw new DiscordLoginError('discord_unavailable');
  const { access_token: accessToken } = tokenSchema.parse(await tokenResponse.json());

  const memberResponse = await fetch(`${DISCORD_API}/users/@me/guilds/${config.guildId}/member`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (memberResponse.status === 404) return null;
  if (!memberResponse.ok) throw new DiscordLoginError('discord_unavailable');
  return parseGuildMember(await memberResponse.json());
}

/** Image de profil Discord, ou l'image par défaut de Discord. */
export function discordAvatarUrl(userId: string, avatar: string) {
  if (avatar) return `https://cdn.discordapp.com/avatars/${userId}/${avatar}.png`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(userId) >> 22n) % 6n)}.png`;
}
