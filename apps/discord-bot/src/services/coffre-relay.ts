import type { BotConfig, CoffreLog } from '@heritage/contracts';
import type { Client, Message } from 'discord.js';

import type { ApiClient } from './api-client.js';

/** Journaux du coffre publiés par vinbot : seuls ses messages signés sont relayés. */
const FOOTER = 'vinbot:coffre:v1';
/** Premier mouvement suivi (dépôt des 10 M$), comme le bot actuel. */
const FIRST_EVENT = Date.parse('2026-11-16T20:11:33+01:00');

/** Lit un message de vinbot ; `null` s'il ne s'agit pas d'un journal du coffre. */
export function parseCoffreMessage(
  message: Pick<Message, 'id' | 'author' | 'embeds'>,
  authorId: string,
): CoffreLog | null {
  if (message.author.id !== authorId || !message.author.bot) return null;
  const embed = message.embeds[0];
  if (!embed?.footer?.text?.startsWith(FOOTER)) return null;
  const fields = Object.fromEntries(
    embed.fields.map((field) => [field.name, field.value.replace(/^`+|`+$/g, '').trim()]),
  );
  const required = [
    'sourceMessageId',
    'eventTime',
    'action',
    'itemId',
    'amount',
    'playerCharacter',
  ];
  if (required.some((key) => !fields[key])) throw new Error('Log du coffre incomplet.');
  const eventTime = fields.eventTime ?? '';
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(eventTime))
    throw new Error('Date du coffre sans fuseau horaire.');
  const when = Date.parse(eventTime);
  if (Number.isNaN(when) || when < FIRST_EVENT) return null;
  if (!embed.url) throw new Error('Log du coffre sans lien.');
  return {
    messageId: message.id,
    sourceId: fields.sourceMessageId ?? '',
    eventAt: new Date(when).toISOString(),
    action: fields.action ?? '',
    itemId: fields.itemId ?? '',
    amount: Number(fields.amount),
    playerName: fields.playerCharacter ?? '',
    playerDiscord: fields.playerDiscord || null,
    sourceUrl: embed.url,
  };
}

/** Relit le salon du coffre depuis le dernier message reçu par le site, 100 par 100. */
export async function relayCoffre(
  client: Client,
  api: ApiClient,
  config: BotConfig,
  cursor: string | null,
) {
  if (!config.coffreChannelId || !config.coffreAuthorId || !cursor) return 0;
  const channel = await client.channels.fetch(config.coffreChannelId).catch(() => null);
  if (!channel?.isTextBased() || !('messages' in channel)) return 0;
  let after = cursor;
  let sent = 0;
  for (let page = 0; page < 20; page++) {
    const batch = await channel.messages.fetch({ after, limit: 100 });
    if (!batch.size) break;
    const ordered = [...batch.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    const logs: CoffreLog[] = [];
    for (const message of ordered) {
      const log = parseCoffreMessage(message, config.coffreAuthorId);
      if (log) logs.push(log);
    }
    after = ordered.at(-1)?.id ?? after;
    await api.coffre({ logs, cursor: after });
    sent += logs.length;
    if (batch.size < 100) break;
  }
  return sent;
}
