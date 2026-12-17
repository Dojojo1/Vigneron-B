import { isTemporaryApiError } from './api-client.js';

interface SyncOptions<T> {
  /** Lit Discord et envoie le tout au site. */
  send: () => Promise<T>;
  onSynced: (result: T) => void;
  onError: (error: unknown) => void;
  /** Regroupe une rafale de changements Discord en un seul envoi. */
  delayMs?: number;
  /** Délai avant un nouvel essai quand le site est en panne passagère. */
  retryMs?: number;
}

/**
 * Envoi d'une liste complète au site (rôles, salons) : tout de suite, ou une fois par rafale de
 * changements ; réessayé tant que le site est en panne passagère.
 */
export function createSync<T>({
  send,
  onSynced,
  onError,
  delayMs = 2_000,
  retryMs = 30_000,
}: SyncOptions<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function later(ms: number) {
    clearTimeout(timer);
    // Ne retient pas l'arrêt du bot.
    timer = setTimeout(() => void syncNow(), ms);
    timer.unref();
  }

  async function syncNow() {
    try {
      onSynced(await send());
    } catch (error) {
      onError(error);
      if (isTemporaryApiError(error)) later(retryMs);
    }
  }

  return {
    syncNow,
    schedule: () => later(delayMs),
    stop: () => clearTimeout(timer),
  };
}

export type Sync = ReturnType<typeof createSync>;
