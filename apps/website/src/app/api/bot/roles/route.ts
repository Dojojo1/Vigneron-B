import 'server-only';
import { discordRolesSyncRequestSchema, type DiscordRolesSyncResponse } from '@heritage/contracts';

import { handleBotRequest } from '@/server/bot-request';
import { syncDiscordRoles } from '@/server/discord-roles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Le bot envoie la liste complète des rôles du serveur Vigneron. */
export async function PUT(request: Request) {
  return handleBotRequest(
    request,
    discordRolesSyncRequestSchema,
    async ({ roles }, prisma): Promise<DiscordRolesSyncResponse> => {
      await syncDiscordRoles(prisma, roles);
      return { status: 'ok', roles: roles.length };
    },
  );
}
