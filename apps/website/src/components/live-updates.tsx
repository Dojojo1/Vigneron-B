'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Relit la page quand le serveur annonce un changement (ADR 0003). Après une coupure, la page est
 * relue à la reconnexion : rien n'est manqué. Pause quand l'onglet est caché, relecture au retour.
 */
export function LiveUpdates() {
  const router = useRouter();
  useEffect(() => {
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let missed = false;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 120);
    };
    const open = () => {
      if (source) return;
      let failed = false;
      source = new EventSource('/api/live');
      source.onmessage = refresh;
      source.onerror = () => {
        failed = true;
      };
      source.onopen = () => {
        if (failed || missed) refresh();
        failed = false;
        missed = false;
      };
    };
    const close = () => {
      source?.close();
      source = null;
    };
    const visibility = () => {
      if (document.hidden) {
        close();
        missed = true;
      } else open();
    };
    open();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      clearTimeout(timer);
      close();
    };
  }, [router]);
  return null;
}
