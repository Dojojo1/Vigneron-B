import 'server-only';
import type { GameLogEntry } from '@heritage/contracts';
import type { Database, Prisma } from '@heritage/database';

import {
  GAME_LOG_PARSER_VERSION,
  nameKey,
  parseGameLog,
  type GamePerson,
  type ParsedGameLog,
} from './parse';

const PARSER_KEY = 'gameLogParser';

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
  return prisma.$transaction(
    async (tx) => {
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
      // Les employés d'abord : une vente de vin retrouve ainsi son vendeur, même recruté dans le lot.
      for (const { parsed, at } of fresh) await applyToEmployees(tx, parsed, at);
      const byName = await employeesByName(tx);

      if (fresh.length)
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
      await reparseIfNeeded(tx);
      await linkByName(tx);
      return fresh.length;
    },
    { timeout: 60_000 },
  );
}

/**
 * Relit les logs déjà rangés quand la lecture a changé (GAME_LOG_PARSER_VERSION) : un format ajouté
 * après coup s'applique aussi à l'historique, sans rien demander à vinbot.
 */
async function reparseIfNeeded(tx: Transaction) {
  const row = await tx.setting.findUnique({ where: { key: PARSER_KEY } });
  if (row?.value === GAME_LOG_PARSER_VERSION) return;
  const logs = await tx.gameLog.findMany({
    select: {
      sourceId: true,
      channel: true,
      description: true,
      fields: true,
      kind: true,
      amount: true,
      quantity: true,
      details: true,
      actorGameId: true,
      targetGameId: true,
      eventAt: true,
    },
  });
  const changed: { parsed: ParsedGameLog; at: Date }[] = [];
  for (const log of logs) {
    const parsed = parseGameLog({
      channel: log.channel as GameLogEntry['channel'],
      description: log.description,
      fields: log.fields as Record<string, string>,
    });
    const amount = parsed.amount === null ? null : BigInt(parsed.amount);
    const same =
      parsed.kind === log.kind &&
      amount === log.amount &&
      parsed.quantity === log.quantity &&
      (parsed.actor.gameId ?? log.actorGameId) === log.actorGameId &&
      (parsed.target.gameId ?? log.targetGameId) === log.targetGameId &&
      JSON.stringify(parsed.details) === JSON.stringify(log.details);
    if (same) continue;
    changed.push({ parsed, at: log.eventAt });
    await tx.gameLog.update({
      where: { sourceId: log.sourceId },
      data: {
        kind: parsed.kind,
        amount,
        quantity: parsed.quantity,
        details: parsed.details,
        actorGameId: parsed.actor.gameId ?? log.actorGameId,
        actorName: parsed.actor.name,
        actorDiscord: parsed.actor.discordId,
        targetGameId: parsed.target.gameId ?? log.targetGameId,
        targetName: parsed.target.name,
        targetDiscord: parsed.target.discordId,
      },
    });
  }
  // Les employés profitent aussi de la nouvelle lecture (un départ mal lu, par exemple).
  changed.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const { parsed, at } of changed) await applyToEmployees(tx, parsed, at);
  await tx.setting.upsert({
    where: { key: PARSER_KEY },
    create: { key: PARSER_KEY, value: GAME_LOG_PARSER_VERSION },
    update: { value: GAME_LOG_PARSER_VERSION },
  });
}

/**
 * Ventes de vin et paies ne donnent que des noms : on les rattache à l'employé dès qu'il est connu,
 * même si la vente est arrivée avant la prise de service qui l'a fait connaître.
 */
async function linkByName(tx: Transaction) {
  const kinds = ['wine-sale', 'salary'];
  const [actors, targets] = await Promise.all([
    tx.gameLog.groupBy({
      by: ['actorName'],
      where: { kind: { in: kinds }, actorGameId: null, actorName: { not: null } },
    }),
    tx.gameLog.groupBy({
      by: ['targetName'],
      where: { kind: 'salary', targetGameId: null, targetName: { not: null } },
    }),
  ]);
  if (!actors.length && !targets.length) return;
  const byName = await employeesByName(tx);
  for (const { actorName } of actors) {
    const gameId = actorName ? byName.get(nameKey(actorName)) : undefined;
    if (!gameId) continue;
    await tx.gameLog.updateMany({
      where: { kind: { in: kinds }, actorGameId: null, actorName },
      data: { actorGameId: gameId },
    });
  }
  for (const { targetName } of targets) {
    const gameId = targetName ? byName.get(nameKey(targetName)) : undefined;
    if (!gameId) continue;
    await tx.gameLog.updateMany({
      where: { kind: 'salary', targetGameId: null, targetName },
      data: { targetGameId: gameId },
    });
  }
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
      // Une ancienne embauche relue après coup ne remplace pas une plus récente, ni un départ plus
      // récent (historique rattrapé après coup).
      if (current?.hiredAt && current.hiredAt > at) return;
      if (current?.leftAt && current.leftAt > at) return;
      await remember(tx, parsed.target, {
        hiredAt: at,
        leftAt: null,
        active: true,
        ...(parsed.actor.gameId ? { recruitedById: parsed.actor.gameId } : {}),
      });
      return;
    }
    case 'grade': {
      await remember(tx, parsed.actor);
      // Un ancien changement de grade relu après coup ne remplace pas un plus récent.
      const newer = parsed.target.gameId
        ? await tx.gameLog.findFirst({
            where: { kind: 'grade', targetGameId: parsed.target.gameId, eventAt: { gt: at } },
            select: { sourceId: true },
          })
        : null;
      if (newer) {
        await remember(tx, parsed.target);
        return;
      }
      await remember(tx, parsed.target, { gameGrade: String(parsed.details.grade) });
      return;
    }
    case 'fire': {
      await remember(tx, parsed.actor);
      const current = parsed.target.gameId
        ? await tx.employee.findUnique({ where: { gameId: parsed.target.gameId } })
        : null;
      if (current?.hiredAt && current.hiredAt > at) return;
      if (current?.leftAt && current.leftAt > at) return;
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
