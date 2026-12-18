'use client';

import gsap from 'gsap';
import { useEffect } from 'react';

/**
 * Effets de verre des cartes, repris du site actuel :
 * - gouttes qui glissent sur les indicateurs et le lot de machines du tableau de bord
 *   (static/heritage-motion.js) ;
 * - reflet d'eau au survol des indicateurs, du lot et des dossiers (static/heritage-glass-hover.js).
 * Les cartes sont suivies à mesure que les pages les affichent ; tout s'arrête en mode léger,
 * onglet caché ou carte hors de l'écran.
 */

const DROP_CARDS = '.night-metric, .batch-card';
const HOVER_CARDS = [
  '.night-metrics .night-metric',
  '.batch-card',
  '.sale-record',
  // Ajouts du nouveau site : mêmes reflets sur les cartes des autres pages.
  '.stats-top > article.panel',
  '.team-grid > .panel.member',
  '.tombola-week-card',
].join(', ');
/** Blocs d'une page, qui arrivent en fondu à chaque changement de page (hors tableau de bord). */
const PAGE_BLOCKS = '#content > :not(script):not(style)';

const lightMode = () => document.documentElement.classList.contains('heritage-light-mode');
const onDashboard = () =>
  document.body.classList.contains('dashboard-active') || location.pathname === '/app/overview';

export function GlassMotion() {
  useEffect(() => {
    gsap.ticker.fps(60);
    const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const withDrops = new WeakSet<Element>();
    const withWater = new WeakSet<Element>();
    const loops = new Set<gsap.core.Timeline>();
    const cardOf = (tween: gsap.core.Timeline) =>
      (tween.data as HTMLElement | undefined)?.closest(DROP_CARDS) ?? null;
    const inView = new WeakSet<Element>();
    const playOrPause = (tween: gsap.core.Timeline) => {
      const card = cardOf(tween);
      if (!document.hidden && !lightMode() && card && inView.has(card)) tween.resume();
      else tween.pause();
    };
    const viewport = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inView.add(entry.target);
          else inView.delete(entry.target);
        }
        loops.forEach(playOrPause);
      },
      { rootMargin: '80px' },
    );
    const visible = () => loops.forEach(playOrPause);

    const addDrops = (cards: Element[]) => {
      for (const card of cards) {
        withDrops.add(card);
        const surface = card.classList.contains('batch-card')
          ? card.querySelector<HTMLElement>('.cut-inner')
          : (card as HTMLElement);
        if (!surface) continue;
        viewport.observe(card);
        const isLot = card.classList.contains('batch-card');
        const positions = isLot ? [4, 95, 8, 97, 91, 3] : [7, 93, 14, 88];
        positions.forEach((left, i) => {
          const drop = document.createElement('span');
          drop.className = 'glass-drop';
          drop.setAttribute('aria-hidden', 'true');
          drop.style.left = `${left}%`;
          drop.style.top = `${isLot ? 7 + i * 4 : 9 + i * 7}%`;
          drop.style.width = `${5 + ((i * 3) % 5)}px`;
          drop.style.height = `${8 + ((i * 4) % 7)}px`;
          surface.append(drop);
          const travel = () =>
            surface.clientHeight * (isLot ? 0.42 + (i % 3) * 0.1 : 0.4 + (i % 2) * 0.13);
          const timeline = gsap.timeline({
            repeat: -1,
            repeatDelay: isLot ? 1.7 : 2.3,
            delay: i * (isLot ? 0.55 : 0.8) + 0.4,
            repeatRefresh: true,
            data: drop,
            paused: true,
          });
          timeline
            .fromTo(
              drop,
              { y: -8, opacity: 0, scale: 0.7 },
              { y: 0, opacity: 0.8, scale: 1, duration: 0.2, ease: 'power1.out' },
            )
            .to(drop, { y: 3, duration: 0.55 + i * 0.08, ease: 'power1.out' })
            .to(drop, {
              y: travel,
              x: i % 2 ? 2 : -2,
              opacity: 0.72,
              duration: isLot ? 3.2 + i * 0.16 : 2.5 + i * 0.17,
              ease: 'power2.in',
            })
            .to(drop, {
              y: () => travel() + 14,
              opacity: 0,
              scale: 0.8,
              duration: 0.28,
              ease: 'power2.in',
            });
          loops.add(timeline);
        });
      }
      // Arrivée des cartes, comme le site actuel.
      gsap.fromTo(
        cards,
        { y: 8, opacity: 0.25 },
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          stagger: 0.07,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        },
      );
    };

    const addWater = (card: Element) => {
      withWater.add(card);
      const surface = card.classList.contains('sale-record')
        ? card.querySelector('summary.cut-inner')
        : card.classList.contains('batch-card')
          ? card.querySelector('.cut-inner')
          : card;
      if (!surface) return;
      const layer = document.createElement('span');
      layer.className = 'heritage-water-layer';
      layer.setAttribute('aria-hidden', 'true');
      surface.append(layer);
      card.addEventListener('pointerenter', (event) => {
        if ((event as PointerEvent).pointerType !== 'touch') card.classList.add('water-hover');
      });
      card.addEventListener('pointerleave', () => card.classList.remove('water-hover'));
    };

    let lastPath = '';
    const enterPage = () => {
      if (location.pathname === lastPath) return;
      lastPath = location.pathname;
      if (onDashboard() || lightMode()) return;
      const blocks = [...document.querySelectorAll(PAGE_BLOCKS)].slice(0, 12);
      if (blocks.length)
        gsap.fromTo(
          blocks,
          { y: 8, opacity: 0.25 },
          {
            y: 0,
            opacity: 1,
            duration: 0.55,
            stagger: 0.07,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          },
        );
    };

    const update = () => {
      enterPage();
      // Cartes retirées de la page : leurs gouttes s'arrêtent.
      for (const tween of loops) {
        const drop = tween.data as HTMLElement | undefined;
        if (!drop?.isConnected) {
          const card = cardOf(tween);
          if (card) viewport.unobserve(card);
          tween.kill();
          loops.delete(tween);
        }
      }
      if (onDashboard()) {
        const fresh = [...document.querySelectorAll(DROP_CARDS)].filter(
          (card) => !withDrops.has(card),
        );
        if (fresh.length) addDrops(fresh);
      }
      if (finePointer)
        document.querySelectorAll(HOVER_CARDS).forEach((card) => {
          if (!withWater.has(card)) addWater(card);
        });
      visible();
    };

    // Les gouttes et reflets ajoutés ici ne relancent pas la recherche.
    const ours = (node: Node) =>
      node instanceof HTMLElement &&
      (node.classList.contains('glass-drop') || node.classList.contains('heritage-water-layer'));
    let queued = false;
    const observer = new MutationObserver((records) => {
      if (queued) return;
      const relevant = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some(
          (node) => node.nodeType === Node.ELEMENT_NODE && !ours(node),
        ),
      );
      if (!relevant) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        update();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('visibilitychange', visible);
    document.addEventListener('heritage:light-mode', visible);
    update();
    return () => {
      observer.disconnect();
      viewport.disconnect();
      document.removeEventListener('visibilitychange', visible);
      document.removeEventListener('heritage:light-mode', visible);
      loops.forEach((tween) => tween.kill());
      document
        .querySelectorAll('.glass-drop, .heritage-water-layer')
        .forEach((node) => node.remove());
    };
  }, []);
  return null;
}
