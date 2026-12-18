'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useRef, useState } from 'react';

import { CodeLoginForm } from '@/app/code-login-form';

import { useFinePointer } from './browser-state';
import { Crest, Grapes } from './heritage-icons';

gsap.registerPlugin(useGSAP);

/** Gouttes qui glissent sur le verre de l'accueil : position horizontale (%) de chacune. */
const DROPS = [13, 87, 18, 82];

const lightMode = () => document.documentElement.classList.contains('heritage-light-mode');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Accueil du site actuel (static/index.html, #entry-screen), avec ses animations :
 * entrée en fondu (heritage-motion.js), gouttes sur le verre et reflet d'eau au survol
 * (heritage-glass-hover.js).
 */
export function EntryScreen({
  message,
  enterLabel,
}: {
  message: string | null;
  /** Texte du bouton quand la personne est déjà connectée ; `null` sinon. */
  enterLabel: string | null;
}) {
  const root = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const canHover = useFinePointer();

  useGSAP(
    () => {
      const html = document.documentElement;
      const pending = html.classList.contains('heritage-entry-pending');
      html.classList.remove('heritage-entry-pending');
      // Mouvement réduit demandé par l'appareil : ni entrée animée ni gouttes (amélioration).
      if (reducedMotion()) return;
      gsap.ticker.fps(60);
      if (pending) {
        gsap.fromTo(
          '.entry-brand, .entry-panel-shell, .entry-signature',
          { y: 12, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.72,
            stagger: 0.12,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
        );
      }
      const loops = gsap.utils.toArray<HTMLElement>('.entry-moving-drop').map((drop, index) =>
        gsap.fromTo(
          drop,
          { y: -8, opacity: 0 },
          {
            y: 120 + index * 20,
            opacity: 0.7,
            duration: 4 + index * 0.55,
            ease: 'none',
            repeat: -1,
            repeatDelay: 1.8,
            delay: index * 0.8,
            paused: true,
          },
        ),
      );
      // Les gouttes s'arrêtent quand l'onglet est caché ou en mode léger.
      const sync = () =>
        loops.forEach((tween) => (document.hidden || lightMode() ? tween.pause() : tween.resume()));
      document.addEventListener('visibilitychange', sync);
      document.addEventListener('heritage:light-mode', sync);
      sync();
      return () => {
        document.removeEventListener('visibilitychange', sync);
        document.removeEventListener('heritage:light-mode', sync);
      };
    },
    { scope: root },
  );

  const track = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || !panel.current) return;
    const bounds = panel.current.getBoundingClientRect();
    panel.current.style.setProperty('--entry-hover-x', `${event.clientX - bounds.left}px`);
    panel.current.style.setProperty('--entry-hover-y', `${event.clientY - bounds.top}px`);
  };

  return (
    <section id="entry-screen" className="entry-screen" aria-labelledby="entry-title" ref={root}>
      <svg className="entry-clip-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id="entry-glass-clip" clipPathUnits="objectBoundingBox">
            <path d="M.04 0H.96Q1 0 1 .05V.91L.94 1H.04Q0 1 0 .95V.05Q0 0 .04 0Z" />
          </clipPath>
        </defs>
      </svg>
      <div className="entry-content">
        <header className="entry-brand">
          <span className="crest estate-crest" aria-hidden="true">
            <Crest />
          </span>
          <h1 id="entry-title">L’HÉRITAGE</h1>
          <p className="entry-vineyard">— LE DOMAINE —</p>
        </header>
        <div className="entry-panel-shell">
          <div
            ref={panel}
            className={hover ? 'entry-panel water-hover' : 'entry-panel'}
            onPointerEnter={(event) => canHover && event.pointerType !== 'touch' && setHover(true)}
            onPointerMove={canHover ? track : undefined}
            onPointerLeave={() => setHover(false)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- décor SVG fixe, sans optimisation */}
            <img className="entry-glass-details" src="/entry-glass.svg" alt="" aria-hidden="true" />
            <p className="eyebrow">LES AFFAIRES RESTENT EN FAMILLE</p>
            <div className="entry-divider" aria-hidden="true">
              <span />
              <Grapes />
              <span />
            </div>
            <h2 className="entry-welcome">
              Bienvenue
              <br />
              au domaine.
            </h2>
            <p className="entry-intro">
              « Ce que nous bâtissons aujourd&apos;hui appartiendra aux nôtres de demain. »
            </p>
            {/* Un simple formulaire : le bouton marche même avant le chargement du script. */}
            <form action={enterLabel ? '/app' : '/auth/start'} method="get">
              <button className="button primary" id="enter-demo" type="submit">
                <span className="entry-button-label">
                  {enterLabel ?? 'SE CONNECTER AVEC DISCORD'}
                </span>
                <span className="entry-button-arrow" aria-hidden="true">
                  →
                </span>
              </button>
            </form>
            <p
              className="entry-demo-note"
              role={message ? 'alert' : undefined}
              data-tone={message ? 'error' : undefined}
            >
              {message ??
                (enterLabel
                  ? 'Ta session est ouverte sur cet appareil.'
                  : 'Connecte-toi avec ton compte Discord pour accéder au domaine.')}
            </p>
            <details className="access-code-entry" hidden={enterLabel !== null}>
              <summary>J’ai un pseudo et un code d’accès</summary>
              <CodeLoginForm />
            </details>
            {DROPS.map((left, index) => (
              <span
                key={left}
                className="entry-moving-drop"
                aria-hidden="true"
                style={{ left: `${left}%`, top: `${18 + (index % 2) * 24}%` }}
              />
            ))}
            {canHover ? <span className="entry-water-layer" aria-hidden="true" /> : null}
          </div>
          <span className="entry-medallion" aria-hidden="true">
            <Crest />
          </span>
        </div>
        <div className="entry-signature">
          <span aria-hidden="true">
            <Grapes />
          </span>
          <blockquote>
            « L’argent n’a pas d’odeur,
            <br />
            mais il a toujours une destination. »
          </blockquote>
        </div>
      </div>
      <p className="entry-footer">
        L’HÉRITAGE <span>✦</span> ESPACE DE GESTION RP
      </p>
    </section>
  );
}
