'use client';

import { useEffect } from 'react';

/**
 * Goutte au clic sur les boutons (static/heritage-button-motion.js) : la goutte part du point
 * touché puis disparaît d'elle-même.
 */
const SELECTOR =
  '#content button:not(:disabled):not(.icon-button):not(.text-link), .hero-actions button:not(:disabled), dialog .button:not(:disabled), #entry-screen .button:not(:disabled)';

function eligible(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const button = target.closest<HTMLElement>(SELECTOR);
  if (!button) return null;
  return ['absolute', 'fixed', 'sticky'].includes(getComputedStyle(button).position)
    ? null
    : button;
}

export function ButtonMotion() {
  useEffect(() => {
    const over = (event: PointerEvent) =>
      eligible(event.target)?.classList.add('heritage-motion-button');
    const down = (event: PointerEvent) => {
      const button = eligible(event.target);
      if (!button || (event.pointerType === 'touch' && !event.isPrimary)) return;
      button.classList.add('heritage-motion-button');
      const bounds = button.getBoundingClientRect();
      const drop = document.createElement('span');
      drop.className = 'heritage-click-drop';
      drop.setAttribute('aria-hidden', 'true');
      drop.style.setProperty('--drop-x', `${event.clientX - bounds.left}px`);
      drop.style.setProperty('--drop-y', `${event.clientY - bounds.top}px`);
      button.append(drop);
      drop.addEventListener('animationend', () => drop.remove(), { once: true });
    };
    document.addEventListener('pointerover', over, { passive: true });
    document.addEventListener('pointerdown', down);
    return () => {
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', down);
    };
  }, []);
  return null;
}
