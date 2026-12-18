'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect } from 'react';

import { bodyClassFor } from './body-class';

/** Garde les classes de <body> justes quand on change de page sans recharger. */
export function BodyState() {
  const path = usePathname();
  useLayoutEffect(() => {
    const wanted = bodyClassFor(path);
    for (const name of ['on-entry', 'dashboard-active']) {
      document.body.classList.toggle(name, name === wanted);
    }
    // L'accueil rejoue son entrée animée à chaque retour, comme le site actuel.
    document.dispatchEvent(new Event('heritage:domain-visibility'));
  }, [path]);
  return null;
}
