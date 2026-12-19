import 'server-only';
import { gameLogsRequestSchema, type GameLogsResponse } from '@heritage/contracts';

import { handleBotRequest } from '@/server/bot-request';
import { storeGameLogs } from '@/server/staff/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Logs du jeu relayés par vinbot : ventes de vin, recrutements, services, factures, compte entreprise. */
export async function POST(request: Request) {
  return handleBotRequest(
    request,
    gameLogsRequestSchema,
    async (data, prisma): Promise<GameLogsResponse> => ({
      status: 'ok',
      stored: await storeGameLogs(prisma, data.logs),
    }),
    512 * 1024,
    // vinbot a sa propre clé, valable pour cette route seulement (ADR 0008).
    'GAME_LOGS_API_TOKEN',
  );
}
