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
import { announce } from '../live';
import { noticeRequest } from './game-sync';
import { readStaffRules } from './views';

/** Un départ plus ancien (historique rattrapé après coup) n'est pas signalé dans le ticket. */
const NOTICE_MAX_AGE_MS = 48 * 3_600_000;

interface Departure {
  name: string;
  discordId: string | null;
  gameId: string;
  gameGrade: string | null;
  hiredAt: Date | null;
  at: Date;
}
const PARSER_KEY = 'gameLogParser';
/** Grade d'une recrue dans le jeu, jusqu'à son premier changement de grade. */
const NEW_HIRE_GRADE = 'Employé';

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
  let noticed = 0;
  const stored = await prisma.$transaction(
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
      const departures: Departure[] = [];
      for (const { parsed, at } of fresh) await applyToEmployees(tx, parsed, at, true, departures);
      // Départ récent d'un employé en poste : vinbot le signale dans son ticket perso.
      const recent = departures.filter(
        (row) => now.getTime() - row.at.getTime() <= NOTICE_MAX_AGE_MS,
      );
      if (recent.length) {
        const rules = await readStaffRules(tx);
        await tx.botRequest.createMany({
          data: recent.map((row) => noticeRequest(rules, row, 'company', row.at)),
        });
        noticed = recent.length;
      }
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
  if (noticed) announce('grades');
  return stored;
}

/**
 * Relecture après un déploiement : appelée une fois au démarrage du site (instrumentation.ts), sans
 * attendre un nouveau log ni vinbot. Ne fait rien si la lecture n'a pas changé.
 */
export async function refreshStoredLogs(prisma: Database) {
  const row = await prisma.setting.findUnique({ where: { key: PARSER_KEY } });
  if (row?.value === GAME_LOG_PARSER_VERSION) return;
  await prisma.$transaction(
    async (tx) => {
      await reparseIfNeeded(tx);
      await linkByName(tx);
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
  for (const { parsed, at } of changed) await applyToEmployees(tx, parsed, at, false);
  await rebuildIdentityAndGrades(tx);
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

/**
 * Crée l'employé s'il manque et complète ce que le log apprend (nom, compte Discord, pseudo). Un log
 * plus ancien que le dernier pris en compte (`seenAt`) ne remplace pas ces informations.
 */
async function rememberPerson(
  tx: Transaction,
  who: GamePerson,
  at: Date,
  extra: Prisma.EmployeeUpdateInput = {},
  create = true,
) {
  if (!who.gameId || !who.name) return;
  const current = await tx.employee.findUnique({
    where: { gameId: who.gameId },
    select: { seenAt: true, discordLocked: true, discordId: true },
  });
  const newAccount = Boolean(
    who.discordId && current && !current.discordLocked && current.discordId !== who.discordId,
  );
  const identity = {
    name: who.name,
    ...(who.discordId && !current?.discordLocked ? { discordId: who.discordId } : {}),
    // Autre compte Discord dans les logs : rôles et présence sur le serveur à relire par vinbot.
    ...(newAccount ? { discordRoles: [], onServer: null } : {}),
    ...(who.playerName ? { playerName: who.playerName } : {}),
    seenAt: at,
  };
  if (!current) {
    // Relecture de l'historique : un employé supprimé du site ne revient que par un nouveau log.
    if (!create) return;
    await tx.employee.create({
      data: {
        ...(extra as Omit<Prisma.EmployeeCreateInput, 'gameId' | 'name'>),
        gameId: who.gameId,
        ...identity,
      },
    });
    return;
  }
  const fresh = !current.seenAt || at >= current.seenAt;
  await tx.employee.update({
    where: { gameId: who.gameId },
    data: { ...(fresh ? identity : {}), ...extra },
  });
}

/** Grade donné par ce log, s'il n'est pas plus ancien que le grade actuel (`gradeAt`). */
async function gradeUpdate(tx: Transaction, gameId: string | null, grade: string, at: Date) {
  if (!gameId) return {};
  const current = await tx.employee.findUnique({ where: { gameId }, select: { gradeAt: true } });
  return current?.gradeAt && current.gradeAt > at ? {} : { gameGrade: grade, gradeAt: at };
}

async function applyToEmployees(
  tx: Transaction,
  parsed: ParsedGameLog,
  at: Date,
  create = true,
  departures: Departure[] = [],
) {
  const remember = (who: GamePerson, when: Date, extra: Prisma.EmployeeUpdateInput = {}) =>
    rememberPerson(tx, who, when, extra, create);
  switch (parsed.kind) {
    case 'hire': {
      await remember(parsed.actor, at);
      const current = parsed.target.gameId
        ? await tx.employee.findUnique({ where: { gameId: parsed.target.gameId } })
        : null;
      // Une ancienne embauche relue après coup ne remplace pas une plus récente, ni un départ plus
      // récent (historique rattrapé après coup).
      if (current?.hiredAt && current.hiredAt > at) return;
      if (current?.leftAt && current.leftAt > at) return;
      await remember(parsed.target, at, {
        hiredAt: at,
        leftAt: null,
        active: true,
        ...(parsed.actor.gameId ? { recruitedById: parsed.actor.gameId } : {}),
        // Une recrue repart au grade « Employé » jusqu'au prochain changement de grade.
        ...(await gradeUpdate(tx, parsed.target.gameId, NEW_HIRE_GRADE, at)),
      });
      return;
    }
    case 'grade':
      await remember(parsed.actor, at);
      await remember(
        parsed.target,
        at,
        await gradeUpdate(tx, parsed.target.gameId, String(parsed.details.grade), at),
      );
      return;
    case 'fire': {
      await remember(parsed.actor, at);
      const current = parsed.target.gameId
        ? await tx.employee.findUnique({ where: { gameId: parsed.target.gameId } })
        : null;
      if (current?.hiredAt && current.hiredAt > at) return;
      if (current?.leftAt && current.leftAt > at) return;
      await remember(parsed.target, at, { active: false, leftAt: at });
      if (current?.active) {
        departures.push({
          name: current.name,
          discordId: current.discordId ?? parsed.target.discordId,
          gameId: current.gameId,
          gameGrade: current.gameGrade,
          hiredAt: current.hiredAt,
          at,
        });
      }
      return;
    }
    case 'service-start':
    case 'service-end':
    case 'invoice':
    case 'transfer':
      await remember(parsed.actor, at);
      return;
    default:
      return;
  }
}

/**
 * Recalcule nom, compte Discord et grade de chaque employé d'après ses logs les plus récents (après
 * un changement de lecture). Les présences (actif, départ) et les grades mis à la main sans log ne
 * sont pas touchés.
 */
async function rebuildIdentityAndGrades(tx: Transaction) {
  const logs = await tx.gameLog.findMany({
    where: {
      kind: {
        in: ['hire', 'grade', 'fire', 'service-start', 'service-end', 'invoice', 'transfer'],
      },
    },
    orderBy: [{ eventAt: 'asc' }, { sourceId: 'asc' }],
    select: {
      kind: true,
      eventAt: true,
      details: true,
      actorGameId: true,
      actorName: true,
      actorDiscord: true,
      targetGameId: true,
      targetName: true,
      targetDiscord: true,
    },
  });
  const identity = new Map<string, { name: string; discordId: string | null; at: Date }>();
  const grades = new Map<string, { grade: string; at: Date }>();
  const see = (gameId: string | null, name: string | null, discordId: string | null, at: Date) => {
    if (!gameId || !name) return;
    identity.set(gameId, {
      name,
      discordId: discordId ?? identity.get(gameId)?.discordId ?? null,
      at,
    });
  };
  for (const log of logs) {
    see(log.actorGameId, log.actorName, log.actorDiscord, log.eventAt);
    if (log.kind === 'hire' || log.kind === 'grade' || log.kind === 'fire') {
      see(log.targetGameId, log.targetName, log.targetDiscord, log.eventAt);
    }
    if (!log.targetGameId) continue;
    if (log.kind === 'hire')
      grades.set(log.targetGameId, { grade: NEW_HIRE_GRADE, at: log.eventAt });
    if (log.kind === 'grade') {
      const grade = (log.details as Record<string, unknown>).grade;
      if (typeof grade === 'string' && grade)
        grades.set(log.targetGameId, { grade, at: log.eventAt });
    }
  }
  const known = new Map(
    (await tx.employee.findMany({ select: { gameId: true, discordLocked: true } })).map((row) => [
      row.gameId,
      row.discordLocked,
    ]),
  );
  for (const gameId of new Set([...identity.keys(), ...grades.keys()])) {
    if (!known.has(gameId)) continue;
    const locked = known.get(gameId);
    const who = identity.get(gameId);
    const grade = grades.get(gameId);
    await tx.employee.update({
      where: { gameId },
      data: {
        ...(who
          ? {
              name: who.name,
              ...(who.discordId && !locked ? { discordId: who.discordId } : {}),
              seenAt: who.at,
            }
          : {}),
        ...(grade ? { gameGrade: grade.grade, gradeAt: grade.at } : {}),
      },
    });
  }
}
