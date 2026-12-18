'use client';

import { useSyncExternalStore } from 'react';

/**
 * Petites valeurs lues dans le navigateur, sans effet ni second rendu inutile. Côté serveur, la
 * valeur de repli est utilisée.
 */

const subscribeClock = (notify: () => void) => {
  const timer = setInterval(() => !document.hidden && notify(), 1000);
  return () => clearInterval(timer);
};

/** Seconde courante (horodatage), ou `null` pendant le rendu serveur. */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribeClock,
    () => Math.floor(Date.now() / 1000) * 1000,
    () => null,
  );
}

/** Vrai si l'appareil a un pointeur précis qui survole (souris), comme le site actuel. */
export function useFinePointer(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = matchMedia('(hover: hover) and (pointer: fine)');
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => matchMedia('(hover: hover) and (pointer: fine)').matches,
    () => false,
  );
}
