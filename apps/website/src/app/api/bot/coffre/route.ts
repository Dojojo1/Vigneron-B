import 'server-only';
import { coffreLogsRequestSchema, type BotOkResponse } from '@heritage/contracts';

import { storeCoffreLogs } from '@/server/bot/service';
import { handleBotRequest } from '@/server/bot-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Journaux du coffre lus par le bot dans le salon de vinbot. */
export async function POST(request: Request) {
  return handleBotRequest(
    request,
    coffreLogsRequestSchema,
    async (data, prisma): Promise<BotOkResponse> => {
      await storeCoffreLogs(prisma, data);
      return { status: 'ok' };
    },
    256 * 1024,
  );
}
