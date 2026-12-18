import 'server-only';
import type { GameLogEntry } from '@heritage/contracts';
import type { Database, Prisma } from '@heritage/database';

import { nameKey, parseGameLog, type GamePerson, type ParsedGameLog } from './parse';

type Transaction = Prisma.TransactionClient;

/**
 * Range les logs du jeu reçus de vinbot (ADR 0008) et tient la liste des employés à jour. Une ligne
 * déjà reçue est ignorée : vinbot peut renvoyer un lot après une coupure sans rien doubler.
 */
export async function storeGameLogs(
  prisma: Database,
  logs: readonly GameLogEntry[],
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const known = new Set(
      (
        await tx.gameLog.findMany({
          where: { sourceId: { in: logs.map((log) => log.sourceId) } },
          select: { sourceId: true },
        })
      ).map((row) => row.sourceId),
    );
    const fresh = [
      ...new Map(
        logs.filter((log) => !known.has(log.sourceId)).map((log) => [log.sourceId, log]),
      ).values(),
    ]
      .map((log) => ({ log, parsed: parseGameLog(log), at: new Date(log.eventAt) }))
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (!fresh.length) return 0;

    // Les employés d'abord : une vente de vin retrouve ainsi son vendeur, même recruté dans le lot.
    for (const { parsed, at } of fresh) await applyToEmployees(tx, parsed, at);
    const byName = await employeesByName(tx);

    await tx.gameLog.createMany({
      data: fresh.map(({ log, parsed, at }): Prisma.GameLogCreateManyInput => {
        const actorGameId =
          parsed.actor.gameId ??
          (parsed.actor.name ? (byName.get(nameKey(parsed.actor.name)) ?? null) : null);
        return {
          sourceId: log.sourceId,
          messageId: log.messageId,
          channel: log.channel,
          eventAt: at,
          kind: parsed.kind,
          title: log.title,
          description: log.description,
          fields: log.fields,
          actorGameId,
          actorName: parsed.actor.name,
          actorDiscord: parsed.actor.discordId,
          targetGameId: parsed.target.gameId,
          targetName: parsed.target.name,
          targetDiscord: parsed.target.discordId,
          amount: parsed.amount === null ? null : BigInt(parsed.amount),
          quantity: parsed.quantity,
          details: parsed.details,
          sourceUrl: log.sourceUrl,
          receivedAt: now,
        };
      }),
      skipDuplicates: true,
    });
    return fresh.length;
  });
}

/** Nom en jeu (comparable) → ID en jeu, pour les ventes de vin qui ne donnent que le nom. */
async function employeesByName(tx: Transaction) {
  const rows = await tx.employee.findMany({
    select: { gameId: true, name: true, active: true },
    orderBy: [{ active: 'desc' }, { updatedAt: 'desc' }],
  });
  const map = new Map<string, string>();
  for (const row of rows) if (!map.has(nameKey(row.name))) map.set(nameKey(row.name), row.gameId);
  return map;
}

/** Crée l'employé s'il manque et complète ce que le log apprend (nom, compte Discord, pseudo). */
async function remember(tx: Transaction, who: GamePerson, extra: Prisma.EmployeeUpdateInput = {}) {
  if (!who.gameId || !who.name) return;
  const known = {
    name: who.name,
    ...(who.discordId ? { discordId: who.discordId } : {}),
    ...(who.playerName ? { playerName: who.playerName } : {}),
  };
  await tx.employee.upsert({
    where: { gameId: who.gameId },
    create: {
      ...(extra as Omit<Prisma.EmployeeCreateInput, 'gameId' | 'name'>),
      gameId: who.gameId,
      ...known,
    },
    update: { ...known, ...extra },
  });
}

async function applyToEmployees(tx: Transaction, parsed: ParsedGameLog, at: Date) {
  switch (parsed.kind) {
    case 'hire': {
      await remember(tx, parsed.actor);
      const current = parsed.target.gameId
        ? await tx.employee.findUnique({ where: { gameId: parsed.target.gameId } })
        : null;
      // Une ancienne embauche relue après coup ne remplace pas une plus récente.
      if (current?.hiredAt && current.hiredAt > at) return;
      await remember(tx, parsed.target, {
        hiredAt: at,
        leftAt: null,
        active: true,
        ...(parsed.actor.gameId ? { recruitedById: parsed.actor.gameId } : {}),
      });
      return;
    }
    case 'grade':
      await remember(tx, parsed.actor);
      await remember(tx, parsed.target, { gameGrade: String(parsed.details.grade) });
      return;
    case 'fire': {
      await remember(tx, parsed.actor);
      const current = parsed.target.gameId
        ? await tx.employee.findUnique({ where: { gameId: parsed.target.gameId } })
        : null;
      if (current?.hiredAt && current.hiredAt > at) return;
      await remember(tx, parsed.target, { active: false, leftAt: at });
      return;
    }
    case 'service-start':
    case 'service-end':
    case 'invoice':
    case 'transfer':
      await remember(tx, parsed.actor);
      return;
    default:
      return;
  }
}
