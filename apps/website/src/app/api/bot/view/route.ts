import 'server-only';
import { botViewRequestSchema } from '@heritage/contracts';

import { botView } from '@/server/bot/service';
import { handleBotRequest } from '@/server/bot-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Fiche à afficher sur Discord, par numéro ou par message (anciens messages compris). */
export async function POST(request: Request) {
  return handleBotRequest(request, botViewRequestSchema, (data, prisma) => botView(prisma, data));
}
