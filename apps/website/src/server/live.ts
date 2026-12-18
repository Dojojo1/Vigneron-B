import 'server-only';
import { EventEmitter } from 'node:events';

/**
 * Mises à jour en direct (ADR 0003) : chaque changement est annoncé aux onglets ouverts par
 * Server-Sent Events (`/api/live`), qui relisent alors leur page. Le canal vit sur `globalThis` :
 * le serveur peut charger ce module plusieurs fois (une copie par route).
 */
export type LiveTopic = 'domain' | 'access' | 'members' | 'bot' | 'logs' | 'journal';

const shared = globalThis as typeof globalThis & { heritageLive?: EventEmitter };
const channel = (shared.heritageLive ??= new EventEmitter().setMaxListeners(0));

export function announce(...topics: LiveTopic[]) {
  channel.emit('change', topics);
}

export function listen(listener: (topics: LiveTopic[]) => void) {
  channel.on('change', listener);
  return () => channel.off('change', listener);
}
