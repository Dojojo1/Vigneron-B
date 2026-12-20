'use client';

import { useSyncExternalStore } from 'react';

const LIGHT_KEY = 'heritage-light-mode';

function useLightMode() {
  return useSyncExternalStore(
    (notify) => {
      document.addEventListener('heritage:light-mode', notify);
      return () => document.removeEventListener('heritage:light-mode', notify);
    },
    () => document.documentElement.classList.contains(LIGHT_KEY),
    () => false,
  );
}

function setLightMode(enabled: boolean) {
  document.documentElement.classList.toggle(LIGHT_KEY, enabled);
  try {
    localStorage.setItem(LIGHT_KEY, enabled ? '1' : '0');
  } catch {
    // Réglage limité à la session si le stockage est refusé.
  }
  document.dispatchEvent(new Event('heritage:light-mode'));
}

/**
 * « Mode léger » : pastille du bandeau, à côté de l'état du bot. Réduit les effets visuels sur cet
 * appareil (réglage gardé dans le navigateur, appliqué avant l'affichage par le layout).
 */
export function LightModeToggle() {
  const light = useLightMode();
  return (
    <button
      type="button"
      className="light-mode-pill"
      aria-pressed={light}
      title="Réduit les effets visuels sur cet appareil"
      onClick={() => setLightMode(!light)}
    >
      <span className="light-mode-label">Mode léger</span>
      <span className="light-mode-switch" aria-hidden="true" />
    </button>
  );
}
