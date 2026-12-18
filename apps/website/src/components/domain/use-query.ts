'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Filtres d'une page gardés dans l'adresse (?scope=…&q=…) : la page serveur relit ses données, le
 * bouton retour fonctionne et un lien partagé ouvre la même vue.
 */
export function useQueryUpdate() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${path}?${query}` : path, { scroll: false });
    },
    [params, path, router],
  );
}

/** Champ de recherche : saisie immédiate à l'écran, adresse mise à jour après une courte pause. */
export function useSearchField(key = 'q') {
  const params = useSearchParams();
  const update = useQueryUpdate();
  const [value, setValue] = useState(params.get(key) ?? '');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (next: string) => {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update({ [key]: next.trim() || null, offset: null }), 250);
  };
  return [value, change] as const;
}
