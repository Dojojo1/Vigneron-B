import 'server-only';
import { botLinkRequestSchema, type BotOkResponse } from '@heritage/contracts';

import { linkMessage } from '@/server/bot/service';
import { handleBotRequest } from '@/server/bot-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Le bot enregistre le message Discord qu'il vient de publier pour une fiche. */
export async function POST(request: Request) {
  return handleBotRequest(
    request,
    botLinkRequestSchema,
    async (data, prisma): Promise<BotOkResponse> => {
      // Une fiche supprimée entre-temps n'est pas une erreur : rien à relier.
      await linkMessage(prisma, data);
      return { status: 'ok' };
    },
  );
}
