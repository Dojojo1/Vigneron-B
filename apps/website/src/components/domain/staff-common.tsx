'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { StaffResult } from '@/app/app/staff-actions';
import type { WeekBounds } from '@/server/staff/views';

import { useShell } from '../shell-context';

/** Outils communs des pages du personnel : formats, navigation de semaine, envoi, badges. */

export const number = new Intl.NumberFormat('fr-FR');
export const money = (value: number) => `${number.format(value)} $`;
export const day = new Intl.DateTimeFormat('fr-BE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Brussels',
});
export const clock = new Intl.DateTimeFormat('fr-BE', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Brussels',
});
export const hours = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
};
export const frenchWeek = (key: string) => key.split('-').reverse().join('/');

export function WeekNav({
  week,
  page,
  tab,
}: {
  week: WeekBounds;
  page: string;
  tab?: string | undefined;
}) {
  // L'onglet ouvert suit le changement de semaine.
  const extra = tab ? `&tab=${tab}` : '';
  return (
    <nav className="toolbar staff-week" aria-label="Semaine">
      <Link className="button glass" href={`/app/${page}?week=${week.previous}${extra}`}>
        ← Semaine précédente
      </Link>
      <p>
        Semaine du <strong>{frenchWeek(week.key)}</strong>
      </p>
      {week.next ? (
        <Link className="button glass" href={`/app/${page}?week=${week.next}${extra}`}>
          Semaine suivante →
        </Link>
      ) : (
        <span className="button glass" aria-disabled="true">
          Semaine en cours
        </span>
      )}
    </nav>
  );
}

export function SourceLink({ url }: { url: string | null }) {
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      Voir le log ↗
    </a>
  ) : (
    '—'
  );
}

export function useSubmit() {
  const { toast } = useShell();
  const router = useRouter();
  return async (run: () => Promise<StaffResult>, success: string) => {
    const result = await run();
    if (!result.ok) {
      toast(result.error);
      return false;
    }
    toast(success);
    router.refresh();
    return true;
  };
}

/** Badge de l’état du quota de la semaine. */
export const STATUS = {
  done: { label: 'Quota fait', className: 'badge done' },
  missed: { label: 'Quota non fait', className: 'badge wait' },
  partial: { label: 'Quota à 85 % · prime 50 %', className: 'badge wait' },
  'no-service': { label: 'Pas de service', className: 'badge wait' },
  left: { label: 'Démission · 0 %', className: 'badge wait' },
  'new-hire': { label: 'Recrue jeudi ou après', className: 'badge done' },
} as const;
