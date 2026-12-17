import type { DiscordRole } from '@heritage/contracts';

import type { ApiClient } from './api-client.js';
import { createSync } from './sync.js';

/** Ce que le bot lit d'un rôle Discord (sous-ensemble de `Role` de discord.js). */
export interface GuildRoleLike {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
}

/**
 * Rôles à envoyer au site : tous, sauf `@everyone` (même identifiant que le serveur)
 * et ceux gérés par une intégration (rôles des bots), jamais des grades.
 */
export function toDiscordRoles(roles: Iterable<GuildRoleLike>, guildId: string): DiscordRole[] {
  return [...roles]
    .filter((role) => role.id !== guildId && !role.managed)
    .sort((a, b) => b.position - a.position)
    .map(({ id, name, color, position }) => ({
      id,
      name: name.trim().slice(0, 100) || 'Sans nom',
      color,
      position,
    }));
}

interface RoleSyncOptions {
  api: Pick<ApiClient, 'putDiscordRoles'>;
  guildId: string;
  /** Lit les rôles actuels du serveur. */
  readRoles: () => Promise<Iterable<GuildRoleLike>>;
  onSynced: (count: number) => void;
  onError: (error: unknown) => void;
  delayMs?: number;
}

/** Envoie la liste des rôles au site (ADR 0005), au plus une fois par rafale de changements. */
export function createRoleSync({ api, guildId, readRoles, onSynced, ...options }: RoleSyncOptions) {
  return createSync({
    send: async () => (await api.putDiscordRoles(toDiscordRoles(await readRoles(), guildId))).roles,
    onSynced,
    ...options,
  });
}
