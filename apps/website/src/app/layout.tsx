import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/dm-sans';
// Feuilles du site actuel, dans l'ordre de static/index.html (voir src/styles/heritage/SOURCE.md).
import '@/styles/heritage/styles.css';
import '@/styles/heritage/theme-estate.css';
import '@/styles/heritage/theme-midnight.css';
import '@/styles/heritage/theme-finish.css';
import '@/styles/heritage/theme-entry-glass.css';
import '@/styles/heritage/secure.css';
import '@/styles/heritage/theme-nuance.css';
import '@/styles/heritage/tombola.css';
import '@/styles/heritage/access-panels.css';
import '@/styles/heritage/statistics.css';
import '@/styles/heritage/theme-refinement.css';
import '@/styles/heritage/theme-eclipse.css';
import '@/styles/heritage/theme-heritage-reference.css';
import '@/styles/heritage/heritage-glass-hover.css';
import '@/styles/heritage/heritage-site-glass.css';
import '@/styles/heritage/heritage-button-motion.css';
import '@/styles/heritage/light-mode.css';
import '@/styles/heritage-motion.css';
import '@/styles/site.css';
import '@/styles/staff.css';
import '@/styles/legibility.css';

import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import { BodyState } from '@/components/body-state';
import { bodyClassFor } from '@/components/body-class';
import { ButtonMotion } from '@/components/button-motion';
import { GlassMotion } from '@/components/glass-motion';

export const metadata: Metadata = {
  title: 'L’Héritage — Le domaine',
  description: 'L’Héritage — Espace privé de gestion du domaine RP.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export const viewport: Viewport = { themeColor: '#12110f' };

/**
 * Avant le premier affichage, comme static/light-mode.js : mode léger choisi sur cet appareil,
 * animations complètes, et accueil caché le temps que son entrée animée démarre.
 */
const BEFORE_PAINT = `(()=>{const r=document.documentElement;try{r.classList.toggle('heritage-light-mode',localStorage.getItem('heritage-light-mode')==='1')}catch{}r.classList.add('heritage-full-motion');r.classList.add('heritage-entry-pending')})()`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Posé par proxy.ts : les classes de <body> sont justes dès le premier affichage.
  const path = (await headers()).get('x-heritage-path') ?? '';
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* Le navigateur masque le nonce posé par Next : écart attendu à l’hydratation. */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: BEFORE_PAINT }} />
      </head>
      <body className={bodyClassFor(path) || undefined} suppressHydrationWarning>
        {children}
        <BodyState />
        <ButtonMotion />
        <GlassMotion />
        {/* Filtre de réfraction de l'eau (static/heritage-glass-hover.js). */}
        <svg aria-hidden="true" className="heritage-water-filter">
          <filter id="heritage-water-refraction" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.025 0.038"
              numOctaves={2}
              seed={7}
              result="ripples"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="ripples"
              scale={12}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
      </body>
    </html>
  );
}
