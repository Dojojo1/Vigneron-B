'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type KeyboardEvent } from 'react';

/**
 * Onglets d'une page (Comptabilité, Déclaration) : une partie à la fois au lieu d'une longue page.
 * L'onglet ouvert reste dans l'adresse (?tab=…) sans recharger la page : rechargement, retour et
 * changement de semaine le gardent. Flèches gauche/droite, Début et Fin (motif ARIA des onglets).
 * Avec des groupes, chaque groupe est une rangée titrée ; les flèches restent dans la rangée.
 */

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  count?: number;
}

export interface TabGroup<Id extends string> {
  label: string;
  ids: readonly Id[];
}

export interface TabPanelProps {
  id: string;
  role: 'tabpanel';
  'aria-labelledby': string;
  tabIndex: number;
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

  const onKey = (row: readonly TabItem<Id>[]) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = row.findIndex((item) => item.id === tab);
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % row.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + row.length) % row.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? row.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    open(row[target]!.id);
    document.getElementById(`${prefix}-tab-${row[target]!.id}`)?.focus();
  };

  const panel = (id: Id): TabPanelProps => ({
    id: `${prefix}-panel-${id}`,
    role: 'tabpanel',
    'aria-labelledby': `${prefix}-tab-${id}`,
    tabIndex: 0,
  });

  const row = (label: string, items: readonly TabItem<Id>[]) => (
    <div className="staff-tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          id={`${prefix}-tab-${item.id}`}
          className="staff-tab"
          type="button"
          role="tab"
          aria-selected={tab === item.id}
          aria-controls={`${prefix}-panel-${item.id}`}
          tabIndex={
            tab === item.id || (item === items[0] && !items.some((other) => other.id === tab))
              ? 0
              : -1
          }
          onClick={() => open(item.id)}
          onKeyDown={onKey(items)}
        >
          {item.label}
          {item.count === undefined ? null : <span className="staff-tab-count">{item.count}</span>}
        </button>
      ))}
    </div>
  );

  /** Barre d'onglets ; avec `groups`, une rangée titrée par groupe (onglets absents ignorés). */
  const list = (label: string, groups?: readonly TabGroup<Id>[]) => {
    if (!groups) return row(label, tabs);
    return (
      <nav className="staff-tab-groups" aria-label={label}>
        {groups.map((group) => {
          const items = group.ids.flatMap((id) => tabs.filter((item) => item.id === id));
          if (!items.length) return null;
          return (
            <div key={group.label} className="staff-tab-group">
              <span className="staff-tab-group-label" aria-hidden="true">
                {group.label}
              </span>
              {row(group.label, items)}
            </div>
          );
        })}
      </nav>
    );
  };

  /** Onglet ouvert, à garder au changement de semaine ; undefined pour le premier. */
  const kept = tab === first ? undefined : tab;

  return { tab, panel, list, kept, open };
}
