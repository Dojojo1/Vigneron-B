'use client';

import { useEffect, useState } from 'react';

/**
 * Changements tapés mais pas encore enregistrés : le navigateur demande confirmation avant de
 * recharger ou de quitter la page, pour ne pas perdre la saisie sans le savoir.
 */
export function useUnsaved() {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return { dirty, touched: () => setDirty(true), saved: () => setDirty(false) };
}
