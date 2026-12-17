import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { readBotEnvironment } from './config/environment.js';
import { registerMemberEvents } from './events/members.js';
import { registerRoleEvents } from './events/roles.js';
import {
  createDiscordClient,
  readGuildMembers,
  readGuildRoles,
} from './integrations/discord-client.js';
import { ApiClientError, createApiClient } from './services/api-client.js';
import { createMemberSync } from './services/member-sync.js';
import { createRoleSync } from './services/role-sync.js';
import type { Sync } from './services/sync.js';
import { createLogger } from './utils/logger.js';

if (existsSync('.env')) loadEnvFile('.env');

const logger = createLogger('info').child({ service: 'discord-bot' });

try {
  const environment = readBotEnvironment();
  const client = createDiscordClient();
  // Seul accès du bot aux données : l'API du site, jamais la base (ADR 0005).
  const api = createApiClient({
    baseUrl: environment.API_BASE_URL,
    timeoutMs: environment.API_TIMEOUT_MS,
    serviceCredential: environment.API_SERVICE_CREDENTIAL,
  });

  const { DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guildId } = environment;
  /** Journal d'un échec : code et statut HTTP de l'API s'il y en a, sinon `fallback` ; jamais le détail. */
  const warn = (fallback: string, message: string) => (error: unknown) =>
    logger.warn(
      error instanceof ApiClientError
        ? { code: error.code, status: error.status }
        : { code: fallback },
      message,
    );
  let syncs: Sync[] = [];
  if (token && guildId) {
    // Rôles du serveur Vigneron → grades et droits du site.
    const roleSync = createRoleSync({
      api,
      guildId,
      readRoles: () => readGuildRoles(client, guildId),
      onSynced: (roles) => logger.info({ roles }, 'Discord roles sent to the website.'),
      onError: warn('ROLE_SYNC_FAILED', 'Discord roles could not be sent to the website.'),
    });
    // Membres et rôles → accès du site : qui quitte le serveur ou perd le rôle d'accès est coupé.
    const memberSync = createMemberSync({
      api,
      readMembers: () => readGuildMembers(client, guildId),
      onSynced: ({ linked, revoked }) =>
        logger.info({ linked, revoked }, 'Discord members sent to the website.'),
      onError: warn('MEMBER_SYNC_FAILED', 'Discord members could not be sent to the website.'),
    });
    syncs = [roleSync, memberSync];
    registerRoleEvents(client, guildId, roleSync);
    registerMemberEvents(client, guildId, memberSync);
    await client.login(token);
    logger.info({ mode: 'online' }, 'Discord bot connected.');
  } else {
    logger.info({ mode: 'offline' }, 'Discord bot initialized without connection.');
  }

  // Le processus reste disponible même sans connexion Discord.
  const heartbeat = setInterval(() => {
    logger.debug('Discord bot heartbeat.');
  }, 60_000);

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(heartbeat);
    for (const sync of syncs) sync.stop();
    void client.destroy();
    logger.info('Discord bot stopped.');
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch {
  logger.error({ code: 'BOT_STARTUP_FAILED' }, 'Discord bot startup failed.');
  process.exitCode = 1;
}
