import type { DiscordRole } from '@heritage/contracts';
import type { Database } from '@heritage/database';

/**
 * Liste complète des rôles du serveur, envoyée par le bot à chaque changement. Les rôles reçus sont
 * créés ou mis à jour ; ceux qui ont disparu sont marqués inactifs, jamais supprimés, pour garder
 * leurs droits et l'historique.
 */
export async function syncDiscordRoles(prisma: Database, roles: readonly DiscordRole[]) {
  await prisma.$transaction(async (tx) => {
    for (const { id, name, color, position } of roles) {
      await tx.discordRole.upsert({
        where: { id },
        create: { id, name, color, position, active: true },
        update: { name, color, position, active: true },
      });
    }
    await tx.discordRole.updateMany({
      where: { id: { notIn: roles.map((role) => role.id) }, active: true },
      data: { active: false },
    });
  });
}
