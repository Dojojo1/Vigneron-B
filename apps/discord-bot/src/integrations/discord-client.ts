import { Client, GatewayIntentBits } from 'discord.js';

import type { DiscordMember } from '@heritage/contracts';

import type { GuildRoleLike } from '../services/role-sync.js';

/**
 * `Guilds` pour les rôles et les panneaux ; `GuildMembers` (privilégié, « Server Members Intent »)
 * pour suivre les rôles des membres et couper l'accès au site ; `GuildMessages` et
 * `MessageContent` (privilégié) pour lire les journaux du coffre de vinbot. Mêmes intents que le
 * bot actuel.
 */
export function createDiscordClient() {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });
}

/** Rôles actuels du serveur. */
export async function readGuildRoles(client: Client, guildId: string): Promise<GuildRoleLike[]> {
  const roles = await (await client.guilds.fetch(guildId)).roles.fetch();
  return roles.map((role) => ({
    id: role.id,
    name: role.name,
    color: role.colors.primaryColor,
    position: role.position,
    managed: role.managed,
  }));
}

/** Membres humains du serveur et leurs rôles (sans `@everyone`). */
export async function readGuildMembers(client: Client, guildId: string): Promise<DiscordMember[]> {
  const members = await (await client.guilds.fetch(guildId)).members.fetch();
  return [...members.values()]
    .filter((member) => !member.user.bot)
    .map((member) => ({
      userId: member.id,
      roles: member.roles.cache.filter((role) => role.id !== guildId).map((role) => role.id),
    }));
}
