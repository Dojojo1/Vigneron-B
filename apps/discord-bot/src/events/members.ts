import { Events, type Client } from 'discord.js';

import type { Sync } from '../services/sync.js';

/**
 * Envoie les membres à la connexion (changements manqués pendant l'arrêt), puis à chaque arrivée,
 * départ ou changement de rôles sur le serveur.
 */
export function registerMemberEvents(
  client: Client,
  guildId: string,
  sync: Pick<Sync, 'syncNow' | 'schedule'>,
) {
  client.once(Events.ClientReady, () => void sync.syncNow());
  const onChange = (member: { guild: { id: string } }) => {
    if (member.guild.id === guildId) sync.schedule();
  };
  client.on(Events.GuildMemberAdd, onChange);
  client.on(Events.GuildMemberRemove, onChange);
  client.on(Events.GuildMemberUpdate, (before, after) => {
    if (before.partial || !before.roles.cache.equals(after.roles.cache)) onChange(after);
  });
}
