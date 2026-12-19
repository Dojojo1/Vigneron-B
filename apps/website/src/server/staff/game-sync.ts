import 'server-only';
import {
  promotionRequestSchema,
  type GameStaffRequest,
  type GameStaffResponse,
} from '@heritage/contracts';
import type { Database } from '@heritage/database';

/** Une montée réservée mais non confirmée est rendue à vinbot après ce délai. */
const CLAIM_TIMEOUT_MS = 2 * 60_000;
/** Au-delà, la montée reste en erreur sur le site au lieu d'être retentée sans fin. */
const MAX_ATTEMPTS = 5;

/**
 * Passage de vinbot (ADR 0008). Les employés et leurs grades sont sur le serveur Discord de
 * l'entreprise, où seul vinbot se trouve : il en envoie les rôles et les membres, et c'est lui qui
 * fait les montées de grade validées sur le site.
 */
export async function gameStaffSync(
  prisma: Database,
  data: GameStaffRequest,
  now = new Date(),
): Promise<GameStaffResponse> {
  await prisma.$transaction(
    async (tx) => {
      const done = data.done.map(BigInt);
      if (done.length) {
        await tx.botRequest.updateMany({
          where: { id: { in: done }, kind: 'promote', doneAt: null },
          data: { doneAt: now, error: null },
        });
      }
      for (const failure of data.failed) {
        await tx.botRequest.updateMany({
          where: { id: BigInt(failure.id), kind: 'promote', doneAt: null },
          data: { claimedAt: null, error: failure.error },
        });
      }
      if (data.roles) {
        const ids = data.roles.map((role) => role.id);
        await tx.gameRole.deleteMany({ where: { id: { notIn: ids } } });
        for (const role of data.roles) {
          const { id, ...rest } = role;
          await tx.gameRole.upsert({ where: { id }, create: role, update: rest });
        }
      }
      for (const member of data.members ?? []) {
        await tx.employee.updateMany({
          where: { discordId: member.discordId },
          data: { onServer: member.onServer, discordRoles: member.onServer ? member.roles : [] },
        });
      }
    },
    { timeout: 30_000 },
  );

  const [employees, pending] = await Promise.all([
    prisma.employee.findMany({
      // Le grade vient des logs du jeu : seuls les employés sans grade connu sont lus sur Discord.
      where: { discordId: { not: null }, active: true, gameGrade: null },
      select: { discordId: true },
      distinct: ['discordId'],
    }),
    prisma.botRequest.findMany({
      where: {
        kind: 'promote',
        doneAt: null,
        error: null,
        attempts: { lt: MAX_ATTEMPTS },
        OR: [
          { claimedAt: null },
          { claimedAt: { lt: new Date(now.getTime() - CLAIM_TIMEOUT_MS) } },
        ],
      },
      orderBy: { id: 'asc' },
      take: 10,
    }),
  ]);
  const promotions = pending.flatMap((row) => {
    const request = promotionRequestSchema.safeParse(row.payload);
    return request.success ? [{ id: String(row.id), request: request.data }] : [];
  });
  if (pending.length) {
    await prisma.botRequest.updateMany({
      where: { id: { in: pending.map((row) => row.id) } },
      data: { claimedAt: now, attempts: { increment: 1 } },
    });
  }
  return {
    status: 'ok',
    checkIds: employees.map((row) => row.discordId!),
    promotions,
  };
}
