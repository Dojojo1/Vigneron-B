import type { BotPollResponse } from '@heritage/contracts';

import type { ApiClient } from './api-client.js';

interface PollerOptions {
  api: ApiClient;
  /** Une demande du site (mettre Discord à jour) ; une erreur la fait reproposer plus tard. */
  handle: (request: BotPollResponse['requests'][number]) => Promise<void>;
  /** Nouveaux réglages, rappels dus et curseur du coffre, à chaque passage. */
  onPoll: (response: BotPollResponse) => Promise<void>;
  onError: (error: unknown) => void;
  intervalMs?: number;
}

/**
 * File du site : le bot passe toutes les quelques secondes (et tout de suite après un clic),
 * traite les demandes une par une, puis les confirme au passage suivant. Le passage sert aussi de
 * signe de vie (« État du bot » sur le site).
 */
export function createPoller({ api, handle, onPoll, onError, intervalMs = 3_000 }: PollerOptions) {
  let done: string[] = [];
  let failed: { id: string; error: string }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  let stopped = false;

  async function pass() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    clearTimeout(timer);
    try {
      do {
        again = false;
        const response = await api.poll({ done, failed });
        done = [];
        failed = [];
        await onPoll(response);
        for (const request of response.requests) {
          try {
            await handle(request);
            done.push(request.id);
          } catch (error) {
            failed.push({ id: request.id, error: String(error).slice(0, 200) });
            onError(error);
          }
        }
        // Confirmer tout de suite ce qui vient d'être fait.
        if (done.length || failed.length) again = true;
      } while (again && !stopped);
    } catch (error) {
      onError(error);
    } finally {
      running = false;
      if (!stopped) {
        timer = setTimeout(() => void pass(), intervalMs);
        timer.unref();
      }
    }
  }

  return {
    start: () => void pass(),
    /** Relit la file sans attendre (après un clic). */
    wake: () => void pass(),
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
