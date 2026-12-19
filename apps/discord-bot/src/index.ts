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
import { Events, MessageType } from 'discord.js';

import { emptySettings, type PanelContext } from './panels/context.js';
import { createRenderer } from './panels/renderer.js';
import { PANEL_COMMANDS, routeInteraction } from './panels/router.js';
import { ApiClientError, createApiClient } from './services/api-client.js';
import { relayCoffre } from './services/coffre-relay.js';
import { createPoller } from './services/poller.js';
import { createMemberSync } from './services/member-sync.js';
import { createRoleSync } from './services/role-sync.js';
import type { Sync } from './services/sync.js';
import { createLogger } from './utils/logger.js';
import { promote } from './services/promotion.js';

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
  const stoppers: (() => void)[] = [];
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

    // Panneaux Sales, Machines, Tombola : le site décide, le bot affiche (ADR 0005).
    const settings = emptySettings();
    let coffreCursor: string | null = null;
    // Les panneaux transforment une lecture ratée en « introuvable » : la cause va au journal.
    const panelApi: typeof api = {
      ...api,
      view: (request) =>
        api.view(request).catch((error: unknown) => {
          warn('VIEW_FAILED', 'Website view failed.')(error);
          throw error;
        }),
    };
    const base = {
      client,
      api: panelApi,
      guildId,
      settings,
      wake: () => poller.wake(),
      warn: (message: string, detail: Record<string, unknown> = {}) => logger.warn(detail, message),
    };
    const renderer = createRenderer(base);
    const ctx: PanelContext = {
      ...base,
      refresh: renderer.refresh,
      newRanking: () => renderer.syncRanking(true),
    };
    let lastRankingCheck = 0;
    const poller = createPoller({
      api,
      handle: async (request) => {
        if (request.kind === 'domain-change') await renderer.apply(request.payload);
        else if (request.kind === 'promote') await promote(client, guildId, request.payload);
      },
      onPoll: async (response) => {
        settings.config = response.config;
        settings.choices = response.choices;
        coffreCursor = response.coffreCursor;
        if (!client.isReady()) return;
        for (const due of response.reminders) {
          await renderer
            .remind(due)
            .catch(warn('MACHINE_REMINDER_FAILED', 'Machine reminder failed.'));
        }
        // Une fois par minute : nouveau classement le lundi.
        if (Date.now() - lastRankingCheck > 60_000) {
          lastRankingCheck = Date.now();
          await renderer
            .syncRanking(false)
            .catch(warn('RANKING_FAILED', 'Machine ranking failed.'));
        }
      },
      onError: warn('BOT_QUEUE_FAILED', 'Website queue could not be processed.'),
    });

    client.on(Events.InteractionCreate, (interaction) => void routeInteraction(ctx, interaction));
    // Le fil d'un dossier laisse un message système dans le salon Sales : le bot actuel l'effaçait.
    client.on(Events.MessageCreate, (message) => {
      if (
        message.type === MessageType.ThreadCreated &&
        message.author.id === client.user?.id &&
        settings.config.salesChannelIds.includes(message.channelId)
      ) {
        void message.delete().catch(() => undefined);
      }
    });
    // Alerte si une carte publique Machines suivie est supprimée.
    client.on(Events.MessageDelete, (message) => {
      if (message.channelId !== settings.config.machineReminderChannelId) return;
      void api
        .view({ kind: 'machine', messageId: message.id })
        .then(async ({ machine }) => {
          const logs = settings.config.machineLogsChannelId;
          const channel = machine && logs ? await client.channels.fetch(logs) : null;
          if (machine && channel?.isSendable()) {
            await channel.send(
              `⚠️ **Message public Machines réellement supprimé**\n🆔 Message : \`${message.id}\`\n⚙️ Machine : \`${machine.id}\`\nℹ️ Le bouton Récupérée de ce bot ne supprime pas les messages. Vérifie qu'une autre instance ou un autre bot ne les efface pas.`,
            );
          }
        })
        .catch(() => undefined);
    });
    client.once(Events.ClientReady, async (ready) => {
      if (environment.SYNC_DISCORD_COMMANDS) {
        await ready.application.commands
          .set(PANEL_COMMANDS, guildId)
          .then((commands) =>
            logger.info({ commands: commands.size }, 'Discord commands registered.'),
          )
          .catch(warn('COMMANDS_FAILED', 'Discord commands could not be registered.'));
      }
      poller.start();
    });
    // Journaux du coffre : relus chaque minute depuis le dernier reçu par le site.
    const coffre = setInterval(() => {
      if (!client.isReady()) return;
      void relayCoffre(client, api, settings.config, coffreCursor).catch(
        warn('COFFRE_RELAY_FAILED', 'Coffre logs could not be relayed.'),
      );
    }, 60_000);
    coffre.unref();
    stoppers.push(
      () => poller.stop(),
      () => clearInterval(coffre),
    );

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
    for (const stop of stoppers) stop();
    void client.destroy();
    logger.info('Discord bot stopped.');
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch {
  logger.error({ code: 'BOT_STARTUP_FAILED' }, 'Discord bot startup failed.');
  process.exitCode = 1;
}
