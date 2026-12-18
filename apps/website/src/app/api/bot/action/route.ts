import 'server-only';
import { botActionRequestSchema, type BotActionResponse } from '@heritage/contracts';

import { discordActorCanUse } from '@/server/bot/service';
import { handleBotRequest } from '@/server/bot-request';
import { isDomainAction, type DomainAction } from '@/server/domain/actions';
import { runDomainAction } from '@/server/domain/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Opération lancée depuis Discord : mêmes règles et mêmes droits que sur le site. Le droit est
 * vérifié avec les rôles Discord lus par le bot au moment du clic.
 */
export async function POST(request: Request) {
  return handleBotRequest(
    request,
    botActionRequestSchema,
    async (data, prisma): Promise<BotActionResponse> => {
      if (!isDomainAction(data.page, data.action)) {
        return { ok: false, error: 'Action interdite pour cet espace.' };
      }
      if (!(await discordActorCanUse(prisma, data.actor, data.page))) {
        return { ok: false, error: 'Tu n’as pas l’autorisation pour cette action.' };
      }
      return runDomainAction({
        page: data.page,
        action: data.action as DomainAction,
        id: data.id,
        values: data.values,
        actor: { id: data.actor.id, name: data.actor.name },
        idempotencyKey: data.key,
        source: 'discord',
        channelId: data.channelId,
      });
    },
  );
}
