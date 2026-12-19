'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type KeyboardEvent } from 'react';

/**
 * Onglets d'une page (Comptabilité, Déclaration) : une partie à la fois au lieu d'une longue page.
 * L'onglet ouvert reste dans l'adresse (?tab=…) sans recharger la page : rechargement, retour et
 * changement de semaine le gardent. Flèches gauche/droite, Début et Fin (motif ARIA des onglets).
 */

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  count?: number;
}

export function useTabs<Id extends string>(prefix: string, tabs: readonly TabItem<Id>[]) {
  const params = useSearchParams();
  const first = tabs[0]!.id;
  const asked = params.get('tab');
  const [chosen, setChosen] = useState<Id>(tabs.find((item) => item.id === asked)?.id ?? first);
  // Un onglet peut disparaître pendant une mise à jour en direct : retour au premier.
  const tab = tabs.some((item) => item.id === chosen) ? chosen : first;

  const open = (next: Id) => {
    setChosen(next);
    const query = new URLSearchParams(window.location.search);
    if (next === first) query.delete('tab');
    else query.set('tab', next);
    const text = query.toString();
    window.history.replaceState(null, '', text ? `?${text}` : window.location.pathname);
  };

  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.findIndex((item) => item.id === tab);
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    open(tabs[target]!.id);
    document.getElementById(`${prefix}-tab-${tabs[target]!.id}`)?.focus();
  };

  const panel = (id: Id) => ({
    id: `${prefix}-panel-${id}`,
    role: 'tabpanel',
    'aria-labelledby': `${prefix}-tab-${id}`,
    tabIndex: 0,
  });

  const list = (label: string) => (
    <div className="staff-tabs" role="tablist" aria-label={label}>
      {tabs.map((item) => (
        <button
          key={item.id}
          id={`${prefix}-tab-${item.id}`}
          className="staff-tab"
          type="button"
          role="tab"
          aria-selected={tab === item.id}
          aria-controls={`${prefix}-panel-${item.id}`}
          tabIndex={tab === item.id ? 0 : -1}
          onClick={() => open(item.id)}
          onKeyDown={onKey}
        >
          {item.label}
          {item.count === undefined ? null : <span className="staff-tab-count">{item.count}</span>}
        </button>
      ))}
    </div>
  );

  /** Onglet ouvert, à garder au changement de semaine ; undefined pour le premier. */
  const kept = tab === first ? undefined : tab;

  return { tab, panel, list, kept };
}
