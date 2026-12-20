'use client';

import { useSyncExternalStore } from 'react';

import { useShell } from '@/components/shell-context';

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

/** Pastille à interrupteur du bandeau (même allure que l'état du bot). */
function HeroToggle({
  label,
  title,
  pressed,
  onToggle,
  className,
}: {
  label: string;
  title: string;
  pressed: boolean;
  onToggle(): void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={className ? `hero-toggle ${className}` : 'hero-toggle'}
      aria-pressed={pressed}
      title={title}
      onClick={onToggle}
    >
      <span className="hero-toggle-label">{label}</span>
      <span className="hero-toggle-switch" aria-hidden="true" />
    </button>
  );
}

/**
 * « Mode léger » : réduit les effets visuels sur cet appareil (réglage gardé dans le navigateur,
 * appliqué avant l'affichage par le layout).
 */
export function LightModeToggle() {
  const light = useLightMode();
  return (
    <HeroToggle
      label="Mode léger"
      title="Réduit les effets visuels sur cet appareil"
      pressed={light}
      onToggle={() => setLightMode(!light)}
    />
  );
}

/**
 * « Ordre du menu » (propriétaire seulement) : active le déplacement des rubriques dans le menu de
 * gauche ; chaque déplacement est enregistré tout de suite, visible par tout le domaine.
 */
export function NavigationEditToggle() {
  const { viewer, navigationEdit, setNavigationEdit } = useShell();
  if (!viewer.supreme) return null;
  return (
    <HeroToggle
      className="navigation-edit-toggle"
      label="Ordre du menu"
      title="Déplacer les rubriques du menu de gauche (glisser ou flèches)"
      pressed={navigationEdit}
      onToggle={() => setNavigationEdit(!navigationEdit)}
    />
  );
}
