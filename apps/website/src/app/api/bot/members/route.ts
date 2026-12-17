import 'server-only';
import { discordMembersSyncRequestSchema } from '@heritage/contracts';

import { handleBotRequest } from '@/server/bot-request';
import { syncDiscordMembers } from '@/server/discord-members';
import { readAccessRules } from '@/server/site-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 5 000 membres avec leurs rôles : la liste dépasse les 64 Kio des autres routes du bot.
const MAX_MEMBERS_BODY_BYTES = 4 * 1024 * 1024;

/** Le bot envoie tous les membres du serveur et leurs rôles. */
export async function PUT(request: Request) {
  return handleBotRequest(
    request,
    discordMembersSyncRequestSchema,
    ({ members }, prisma) => syncDiscordMembers(prisma, members, readAccessRules()),
    MAX_MEMBERS_BODY_BYTES,
  );
}
