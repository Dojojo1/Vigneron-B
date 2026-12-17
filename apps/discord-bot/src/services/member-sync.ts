import type { DiscordMember, DiscordMembersSyncResponse } from '@heritage/contracts';

import type { ApiClient } from './api-client.js';
import { createSync } from './sync.js';

interface MemberSyncOptions {
  api: Pick<ApiClient, 'putDiscordMembers'>;
  /** Lit les membres actuels du serveur. */
  readMembers: () => Promise<DiscordMember[]>;
  onSynced: (summary: DiscordMembersSyncResponse) => void;
  onError: (error: unknown) => void;
  delayMs?: number;
}

/**
 * Envoie tous les membres et leurs rôles au site (ADR 0005), au plus une fois par rafale de
 * changements : le site en tire les grades et coupe l'accès de qui a perdu le rôle.
 */
export function createMemberSync({ api, readMembers, onSynced, ...options }: MemberSyncOptions) {
  return createSync({
    send: async () => api.putDiscordMembers(await readMembers()),
    onSynced,
    ...options,
  });
}
