'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';

import type { MachineView } from '@/server/domain/views';

import { useNow } from '../browser-state';
import { useCanOpen } from '../shell-context';
import { countdown, cyclePercent, lotName, money, remaining } from './format';

/** Grappe du cadran (static/app.js, `grapeMark`). */
export function GrapeMark() {
  return (
    <svg className="cycle-grape" viewBox="0 0 32 38" aria-hidden="true">
      <g fill="currentColor" stroke="none">
        <ellipse cx="20" cy="4" rx="7" ry="3" transform="rotate(-30 20 4)" />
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

function DialBezel() {
  return (
    <svg className="dial-bezel" viewBox="0 0 300 300" aria-hidden="true">
      <circle className="bezel-ambient" cx="150" cy="150" r="113" />
      <circle className="bezel-shell" cx="150" cy="150" r="141" />
      <circle className="bezel-shell-inner" cx="150" cy="150" r="128" />
      <circle className="bezel-fine" cx="150" cy="150" r="116" />
      <circle className="bezel-segments" cx="150" cy="150" r="137" pathLength="100" />
      <circle className="bezel-segments-fine" cx="150" cy="150" r="139" pathLength="100" />
      <circle className="bezel-dots" cx="150" cy="150" r="125" pathLength="100" />
      <circle className="bezel-luminous-halo" cx="150" cy="150" r="115" pathLength="100" />
      <circle className="bezel-luminous" cx="150" cy="150" r="115" pathLength="100" />
      <circle className="bezel-inner-shine" cx="150" cy="150" r="107" pathLength="100" />
      <ellipse className="bezel-flare-pool" cx="150" cy="35" rx="25" ry="3" />
      <circle className="bezel-flare-glow" cx="150" cy="35" r="12" />
      <circle className="bezel-flare" cx="150" cy="35" r="2.8" />
      <ellipse className="bezel-flare-pool" cx="150" cy="265" rx="28" ry="3.5" />
      <circle className="bezel-flare-glow" cx="150" cy="265" r="13" />
      <circle className="bezel-flare" cx="150" cy="265" r="3" />
      <circle className="bezel-flare-glow" cx="51" cy="51" r="8" />
      <circle className="bezel-flare" cx="51" cy="51" r="1.6" />
      <circle className="bezel-flare-glow" cx="249" cy="249" r="8" />
      <circle className="bezel-flare" cx="249" cy="249" r="1.6" />
    </svg>
  );
}

function Gauge({ machine, now }: { machine: MachineView; now: number }) {
  const percent = machine.recovered ? 100 : cyclePercent(machine, now);
  return (
    <div
      className="cycle-dial"
      data-gauge={machine.id}
      style={
        {
          '--percent': `${percent}%`,
          '--cycle-progress': String(percent),
          '--cycle-angle': `${percent * 3.6}deg`,
        } as CSSProperties
      }
    >
      <div className="dial-outer" aria-hidden="true" />
      <DialBezel />
      <div className="dial-track" aria-hidden="true" />
      <svg className="dial-progress" viewBox="0 0 200 200" aria-hidden="true">
        <circle className="dial-progress-base" cx="100" cy="100" r="98.5" />
        <circle className="dial-progress-bloom" cx="100" cy="100" r="98.5" pathLength="100" />
        <circle className="dial-progress-glow" cx="100" cy="100" r="98.5" pathLength="100" />
        <circle className="dial-progress-line" cx="100" cy="100" r="98.5" pathLength="100" />
      </svg>
      <div className="dial-orbit" aria-hidden="true">
        <i />
      </div>
      <div className="dial-core">
        <GrapeMark />
        <small>TEMPS RESTANT</small>
        <time data-countdown={machine.id} suppressHydrationWarning>
          {countdown(machine, now)}
        </time>
        <span>CYCLE DE 4 H 45</span>
      </div>
    </div>
  );
}

const finishFormatters = (['Europe/Paris', 'America/Toronto'] as const).map(
  (timeZone) =>
    new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }),
);

/** Fin prévue en France et au Québec (static/app.js, `finishTimes`). */
export function FinishTimes({ machine }: { machine: MachineView }) {
  const instant = new Date(machine.finishAt);
  return (
    <>
      {finishFormatters.map((formatter, index) => (
        <span className="machine-finish-zone" key={index}>
          <span className="machine-finish-place">
            {/* eslint-disable-next-line @next/next/no-img-element -- petit drapeau décoratif */}
            <img
              src={`/assets/flag-${index ? 'quebec' : 'france'}.svg`}
              alt=""
              width={28}
              height={19}
            />
            <strong>{index ? 'Québec' : 'France'}</strong>
          </span>
          <time dateTime={instant.toISOString()}>{formatter.format(instant)}</time>
        </span>
      ))}
    </>
  );
}

export interface MachineCardActions {
  busy: string | null;
  editTime(machine: MachineView): void;
  run(action: 'cancel-machine' | 'recover', machine: MachineView): void;
}

/** Carte du lot en cours, avec son cadran (static/app.js, `midnightMachine`). */
export function MachineCard({
  machine,
  actions,
}: {
  machine: MachineView;
  actions: MachineCardActions;
}) {
  const now = useNow() ?? machine.start;
  const left = remaining(machine, now);
  const stateLabel = left ? 'En cours' : 'À récupérer';
  const busy = (action: string) => actions.busy === `${action}:${machine.id}`;
  const manage = useCanOpen()('machines');
  return (
    <article className="night-machine counter-machine batch-card cut-frame">
      <div className="cut-inner">
        <div className="batch-main">
          <div className="batch-left">
            <div className="batch-wordmark">
              L’HÉRITAGE
              <GrapeMark />
              <span>LES AFFAIRES DE LA FAMILLE</span>
            </div>
            <div className="batch-identity">
              <h3 suppressHydrationWarning>{lotName(machine)}</h3>
              {machine.lotYear ? <small className="lot-year">Année {machine.lotYear}</small> : null}
              <span
                className={left ? 'counter-status' : 'counter-status is-ready'}
                data-cycle-state={machine.id}
                suppressHydrationWarning
              >
                {stateLabel}
              </span>
            </div>
            <div className="batch-total">
              <small>MONTANT TOTAL DU LOT</small>
              <strong>{money(machine.amount)}</strong>
              <span>{machine.machineCount} machines · un seul cycle</span>
            </div>
          </div>
          <div className="batch-center">
            <Gauge machine={machine} now={now} />
          </div>
          <dl className="batch-details">
            <div>
              <dt>CHARGE HABITUELLE</dt>
              <dd>5 × {money(200000)}</dd>
            </div>
            <div>
              <dt>LANCÉ PAR</dt>
              <dd>{machine.launchedBy || 'Non renseigné'}</dd>
            </div>
            <div>
              <dt>FIN PRÉVUE</dt>
              <dd className="machine-finish-times">
                <FinishTimes machine={machine} />
              </dd>
            </div>
          </dl>
        </div>
        <div className="batch-footer">
          {manage ? (
            <Link className="batch-details-link" href="/app/machines">
              Voir les lots →
            </Link>
          ) : null}
          <div className="batch-footer-actions" hidden={!manage}>
            <button
              type="button"
              data-action="edit-machine-time"
              data-id={machine.id}
              disabled={Boolean(actions.busy)}
              onClick={() => actions.editTime(machine)}
            >
              Modifier l’heure
            </button>
            <button
              type="button"
              className="danger"
              data-action="cancel-machine"
              data-id={machine.id}
              disabled={Boolean(actions.busy)}
              aria-busy={busy('cancel-machine') || undefined}
              onClick={() => actions.run('cancel-machine', machine)}
            >
              {busy('cancel-machine') ? 'Envoi…' : 'Annuler le lot'}
            </button>
            <button
              type="button"
              className="button primary"
              data-action="recover"
              data-id={machine.id}
              data-cycle-recover={machine.id}
              disabled={left > 0 || Boolean(actions.busy)}
              aria-busy={busy('recover') || undefined}
              title={left > 0 ? 'Disponible à la fin du compteur de 4 h 45.' : undefined}
              onClick={() => actions.run('recover', machine)}
            >
              {busy('recover') ? (
                'Envoi…'
              ) : (
                <>
                  Tout récupérer <span>→</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
