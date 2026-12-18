import { redirect } from 'next/navigation';

import { authorizeUrl, readDiscordLoginConfig } from '@/server/discord-login';
import { issueOAuthState } from '@/server/oauth-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** « Se connecter avec Discord » : part vers Discord avec un état à usage unique. */
export async function GET() {
  const config = readDiscordLoginConfig(process.env);
  if (!config) redirect('/?login_error=configuration');
  redirect(authorizeUrl(config, await issueOAuthState()));
}
