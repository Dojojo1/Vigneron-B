import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';

import { landingPage } from '@/server/access';
import { signInWithDiscord } from '@/server/auth-store';
import { readSessionPolicy } from '@/server/session-policy';
import { DiscordLoginError, readDiscordLoginConfig, readGuildMember } from '@/server/discord-login';
import { consumeOAuthState } from '@/server/oauth-state';
import { readSessionToken, requireDatabase, setSessionCookie } from '@/server/session';
import { readAccessRules } from '@/server/site-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Retour de Discord : vérifie l'état, lit le membre du serveur, ouvre la session. En cas d'échec,
 * retour à l'accueil avec la raison (mêmes codes que le site actuel).
 */
async function signIn(request: NextRequest): Promise<string> {
  const config = readDiscordLoginConfig(process.env);
  if (!config) return '/?login_error=configuration';
  const params = request.nextUrl.searchParams;
  if (!(await consumeOAuthState(params.get('state')))) {
    return '/?login_error=authorization_expired';
  }
  // La personne a fermé ou refusé la fenêtre Discord.
  if (params.get('error')) return '/?login_error=cancelled';
  if ((params.get('iss') ?? 'https://discord.com') !== 'https://discord.com') {
    return '/?login_error=authorization_expired';
  }
  const code = params.get('code');
  if (!code || code.length > 2048) return '/?login_error=authorization_expired';

  try {
    const player = await readGuildMember(config, code);
    if (!player) return '/?login_error=membership';
    const result = await signInWithDiscord(
      requireDatabase(),
      player,
      readAccessRules(),
      readSessionPolicy(),
      { previousToken: await readSessionToken() },
    );
    if ('refused' in result) return `/?login_error=${result.refused}`;
    await setSessionCookie(result);
    return `/app#${landingPage(result.access)}`;
  } catch (error) {
    if (error instanceof DiscordLoginError) return `/?login_error=${error.reason}`;
    // Ni jeton, ni code, ni réponse de Discord dans les journaux.
    console.error('Discord sign-in failed.');
    return '/?login_error=discord_unavailable';
  }
}

export async function GET(request: NextRequest) {
  redirect(await signIn(request));
}
