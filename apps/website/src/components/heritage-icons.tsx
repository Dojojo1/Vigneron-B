/** Icônes et emblèmes du site actuel (`static/app.js` et `static/index.html`), tracés à l'identique. */

const PATHS = {
  funds:
    'M4 6c0-3 16-3 16 0s-16 3-16 0m0 0v4c0 3 16 3 16 0V6M4 10v4c0 3 16 3 16 0v-4M4 14v4c0 3 16 3 16 0v-4',
  treated: 'm3 7 9-4 9 4-9 4-9-4m0 5 9 4 9-4M3 17l9 4 9-4',
  gain: 'M4 21V12h3v9M11 21V8h3v13M18 21V3h3v18M3 8l7-5 5 2 5-4',
  cycles:
    'M12 2a10 10 0 1 1-10 10A10 10 0 0 1 12 2M12 6v2M12 16v2M6 12h2M16 12h2M10 10l4 4M14 10l-4 4',
  home: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9',
  sales: 'M4 5h16v16H4zM8 2v6M16 2v6M8 12h8M8 16h5',
  machines:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M10 3h4l1 3 3 1 3-1 2 4-2 2v3l2 2-2 4-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-4 2-2v-3l-2-2 2-4 3 1 3-1z',
  tombola: 'm3 8 15-4 3 12-15 4-1-4a3 3 0 0 0-1-6zM12 7l2 10',
  history: 'M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9M12 7v5l3 2',
  team: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-3a7 7 0 0 1 14 0v3M17 4a4 4 0 0 1 0 7M19 15a5 5 0 0 1 3 4v2',
  barrel: 'M7 3h10c4 5 4 13 0 18H7C3 16 3 8 7 3M5 7h14M5 17h14M9 4v16M15 4v16',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Blason « H » du domaine. */
export function Crest() {
  return (
    <svg viewBox="0 0 120 120">
      <g fill="none" stroke="currentColor">
        <circle cx="60" cy="63" r="37" strokeWidth=".7" />
        <circle cx="60" cy="63" r="32" strokeWidth=".5" />
        <path
          d="M45 22 40 9 53 15 60 5 67 15 80 9 75 22ZM44 26h32M23 81C7 64 12 37 33 27M97 81c16-17 11-44-10-54M20 73l-9-3 5-8-8-7 9-5-4-8 11-2M100 73l9-3-5-8 8-7-9-5 4-8-11-2M28 90l-2 12 12-2 5 10 10-7 7 10 7-10 10 7 5-10 12 2-2-12"
          strokeWidth="1.1"
        />
        <path d="m24 24 3-7 4 6-7 1m72 0-3-7-4 6 7 1M60 99v7M12 86h9m78 0h9" />
      </g>
      <text
        x="60"
        y="77"
        textAnchor="middle"
        fill="currentColor"
        fontFamily="Georgia,serif"
        fontSize="39"
      >
        H
      </text>
    </svg>
  );
}

/** Grappe de raisin des séparateurs. */
export function Grapes() {
  return (
    <svg viewBox="0 0 32 38" aria-hidden="true">
      <g fill="currentColor" stroke="none">
        <path d="M15 9q0-7 9-8q-1 7-9 8" />
        <circle cx="9" cy="14" r="4" />
        <circle cx="19" cy="14" r="4" />
        <circle cx="5" cy="22" r="4" />
        <circle cx="14" cy="22" r="4" />
        <circle cx="23" cy="22" r="4" />
        <circle cx="10" cy="30" r="4" />
        <circle cx="19" cy="30" r="4" />
        <circle cx="14.5" cy="36" r="3" />
      </g>
    </svg>
  );
}
