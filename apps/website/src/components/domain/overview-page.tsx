'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';

import type { MachineView } from '@/server/domain/views';

import { Icon, type IconName } from '../heritage-icons';
import { useCanOpen } from '../shell-context';
import { money } from './format';
import { useMachineActions } from './machine-actions';
import { MachineCard } from './machine-card';

const LIGHT_KEY = 'heritage-light-mode';

function useLightMode() {
  return useSyncExternalStore(
    (notify) => {
      document.addEventListener('heritage:light-mode', notify);
      return () => document.removeEventListener('heritage:light-mode', notify);
    },
    () => document.documentElement.classList.contains(LIGHT_KEY),
    () => false,
  );
}

function setLightMode(enabled: boolean) {
  document.documentElement.classList.toggle(LIGHT_KEY, enabled);
  try {
    localStorage.setItem(LIGHT_KEY, enabled ? '1' : '0');
  } catch {
    // Réglage limité à la session si le stockage est refusé.
  }
  document.dispatchEvent(new Event('heritage:light-mode'));
}

/** Tableau de bord (static/app.js, `overview`). */
export function OverviewPage({
  metrics,
  batch,
}: {
  metrics: { received: number; processed: number; companyGain: number };
  batch: MachineView | null;
}) {
  const light = useLightMode();
  const canOpen = useCanOpen();
  const machines = useMachineActions(batch);
  const { received, processed, companyGain } = metrics;
  const cards: [string, string, IconName, number][] = [
    ['Somme reçue', money(received), 'funds', received > 0 ? 100 : 0],
    [
      'Montant traité',
      money(processed),
      'treated',
      received > 0 ? (processed / received) * 100 : 0,
    ],
    ['Gain entreprise estimé', money(companyGain), 'gain', companyGain > 0 ? 75 : 0],
    ['Machines en activité', String(batch ? 5 : 0), 'cycles', batch ? 100 : 0],
  ];
  return (
    <>
      {/* Mode léger sur la ligne du titre : plus de cadre seul sous le bandeau ni de vide au-dessus. */}
      <div className="overview-heading">
        <h2>Dossiers suivis</h2>
        <label className="light-mode-control" htmlFor="light-mode-toggle">
          <span>
            Mode léger<small>Réduit les effets visuels sur cet appareil</small>
          </span>
          <input
            id="light-mode-toggle"
            type="checkbox"
            checked={light}
            onChange={(event) => setLightMode(event.target.checked)}
          />
        </label>
      </div>
      <div className="night-metrics-hitbox">
        <span className="corner-hit" aria-hidden="true" />
        <section className="night-metrics cut-frame" aria-label="Indicateurs du domaine">
          <div className="cut-inner">
            {cards.map(([label, value, symbol, percent], index) => (
              <article className="night-metric" key={label}>
                <Icon name={symbol} />
                <div>
                  <span>{label}</span>
                  <strong>{value}</strong>
                  <div
                    className={index === 0 ? 'progress red-progress' : 'progress'}
                    aria-hidden="true"
                  >
                    <i style={{ width: `${Math.min(100, percent)}%` }} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
        <span className="corner-hit" aria-hidden="true" />
      </div>
      <section className="night-machines">
        <div className="night-section-heading">
          <h2>Cycle du lot de machines</h2>
          <div className="night-heading-actions">
            {canOpen('machines') ? (
              <button
                type="button"
                className="button primary launch-lot-button"
                data-action="add-machine"
                disabled={Boolean(batch)}
                title={
                  batch ? 'Récupère le lot précédent avant d’en lancer un nouveau.' : undefined
                }
                onClick={machines.launch}
              >
                ＋ Lancer un lot
              </button>
            ) : null}
            {canOpen('machines') ? (
              <Link href="/app/machines">
                Tout voir <span>↗</span>
              </Link>
            ) : null}
          </div>
        </div>
        <div className="night-machine-grid">
          {batch ? (
            <MachineCard machine={batch} actions={machines.cardActions} />
          ) : (
            <p className="empty">Aucun lot actif. Lancez les 5 machines ensemble.</p>
          )}
        </div>
      </section>
      {machines.dialog}
    </>
  );
}
