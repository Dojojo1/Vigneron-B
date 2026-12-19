import 'server-only';
import { gameStaffRequestSchema, type GameStaffResponse } from '@heritage/contracts';

import { handleBotRequest } from '@/server/bot-request';
import { gameStaffSync } from '@/server/staff/game-sync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Passage de vinbot : rôles et employés du serveur de l'entreprise, montées de grade à faire. */
export async function POST(request: Request) {
  return handleBotRequest(
    request,
    gameStaffRequestSchema,
    (data, prisma): Promise<GameStaffResponse> => gameStaffSync(prisma, data),
    512 * 1024,
    // vinbot a sa propre clé, valable pour ses routes seulement (ADR 0008).
    'GAME_LOGS_API_TOKEN',
  );
}
