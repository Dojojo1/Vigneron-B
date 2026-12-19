import { promotionRequestSchema, type PromotionRequest } from '@heritage/contracts';
import type { Client } from 'discord.js';

/**
 * Montée de grade validée sur le site (ADR 0008) : le bot retire l'ancien rôle de grade, ajoute le
 * nouveau et l'annonce. Une erreur (membre parti, rôle au-dessus du bot) remonte au site, qui
 * l'affiche ; la demande n'est pas rejouée en boucle.
 */
export async function promote(client: Client, guildId: string, payload: unknown) {
  const request: PromotionRequest = promotionRequestSchema.parse(payload);
  const guild = await client.guilds.fetch(guildId);
  const member = await guild.members.fetch(request.discordId).catch(() => null);
  if (!member) throw new Error('Employé absent du serveur Discord.');
  const remove = request.removeRoleIds.filter(
    (id) => id !== request.addRoleId && member.roles.cache.has(id),
  );
  if (remove.length) await member.roles.remove(remove, 'Montée de grade validée sur le site');
  if (!member.roles.cache.has(request.addRoleId)) {
    await member.roles.add(request.addRoleId, 'Montée de grade validée sur le site');
  }
  if (!request.channelId) return;
  const channel = await client.channels.fetch(request.channelId).catch(() => null);
  if (!channel?.isSendable()) throw new Error('Salon d’annonce des grades introuvable.');
  await channel.send({
    content: promotionText(request, member.toString()),
    allowedMentions: { users: [request.discordId] },
  });
}

export function promotionText(request: PromotionRequest, mention: string) {
  const bottles = new Intl.NumberFormat('fr-FR').format(request.bottles);
  return (
    `🎉 **Montée de grade**\n` +
    `${mention} (**${request.employeeName}**) passe ${request.fromGrade ? `de **${request.fromGrade}** ` : ''}à **${request.toGrade}**.\n` +
    `🍷 ${bottles} bouteilles vendues cette semaine. Félicitations !`
  );
}
