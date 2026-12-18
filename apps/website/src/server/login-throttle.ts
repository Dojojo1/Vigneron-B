/**
 * Limite des essais de code d'accès (mémoire du processus) : 5 échecs par nom en 15 minutes, et
 * 60 essais par minute pour tout le site, comme le plafond du site actuel.
 */
const NAME_WINDOW_MS = 15 * 60 * 1000;
const NAME_MAX_FAILURES = 5;
const GLOBAL_WINDOW_MS = 60 * 1000;
const GLOBAL_MAX_ATTEMPTS = 60;

export function createLoginThrottle() {
  const failures = new Map<string, { count: number; resetAt: number }>();
  let global = { count: 0, resetAt: 0 };

  return {
    /** Vrai si l'essai doit être refusé sans même vérifier le code. */
    blocked(name: string, now = Date.now()) {
      const entry = failures.get(name.toLowerCase());
      if (entry && entry.resetAt > now && entry.count >= NAME_MAX_FAILURES) return true;
      if (global.resetAt <= now) global = { count: 0, resetAt: now + GLOBAL_WINDOW_MS };
      global.count += 1;
      return global.count > GLOBAL_MAX_ATTEMPTS;
    },
    failed(name: string, now = Date.now()) {
      const key = name.toLowerCase();
      const entry = failures.get(key);
      if (!entry || entry.resetAt <= now)
        failures.set(key, { count: 1, resetAt: now + NAME_WINDOW_MS });
      else entry.count += 1;
      // Pas de croissance sans fin si quelqu'un essaie des milliers de noms.
      if (failures.size > 10_000) {
        for (const [name, value] of failures) if (value.resetAt <= now) failures.delete(name);
      }
    },
    succeeded(name: string) {
      failures.delete(name.toLowerCase());
    },
  };
}

export const loginThrottle = createLoginThrottle();
