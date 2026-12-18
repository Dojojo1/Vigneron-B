import 'server-only';
import { botPollRequestSchema, type BotPollResponse } from '@heritage/contracts';

import { poll } from '@/server/bot/service';
import { handleBotRequest } from '@/server/bot-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Passage régulier du bot : confirme les demandes faites, reçoit les nouvelles et les rappels. */
export async function POST(request: Request) {
  return handleBotRequest(request, botPollRequestSchema, (data, prisma): Promise<BotPollResponse> =>
    poll(prisma, data),
  );
}
