'use client';

import {
  addStatementCapture,
  clearStatementCaptures,
  statementCaptures,
} from '@/app/app/declaration-actions';

/**
 * Captures du relevé gardées sur le site (ADR 0013), une liste par semaine : elles reviennent sur
 * tout appareil connecté. Celles qu'un navigateur gardait avant (IndexedDB) sont envoyées au site
 * à la première ouverture de leur semaine, puis retirées du navigateur.
 */

export interface StoredCapture {
  id: string;
  blob: Blob;
}

/** Captures de la semaine, sauf celles déjà connues de la page (`known`). */
export async function loadCaptures(week: string, known: ReadonlySet<string>) {
  const ids = await statementCaptures(week);
  if (!ids.length) return moveLegacyCaptures(week);
  const fresh = ids.filter((id) => !known.has(id));
  return Promise.all(
    fresh.map(async (id): Promise<StoredCapture> => {
      const response = await fetch(`/api/captures/${id}`);
      if (!response.ok) throw new Error(`Capture ${id} : ${response.status}`);
      return { id, blob: await response.blob() };
    }),
  );
}

/** Envoie une capture au site ; renvoie son identifiant, ou le refus du site. */
export async function storeCapture(week: string, blob: Blob) {
  const form = new FormData();
  form.set('week', week);
  form.set('capture', blob);
  const result = await addStatementCapture(form);
  if (!result.ok) throw new Error(result.error);
  return result.id;
}

export async function forgetCaptures(week: string) {
  await Promise.all([clearStatementCaptures(week), forgetLegacy(week)]);
}

// ── Captures gardées par le navigateur avant le 2026-12-20 (inutile une fois envoyées) ──────

const BASE = 'heritage-captures';
const STORE = 'weeks';

async function moveLegacyCaptures(week: string): Promise<StoredCapture[]> {
  const blobs = await legacyCaptures(week);
  const moved: StoredCapture[] = [];
  for (const blob of blobs) moved.push({ id: await storeCapture(week, blob), blob });
  if (blobs.length) await forgetLegacy(week);
  return moved;
}

function openLegacy() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(BASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runLegacy<T>(
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const base = await openLegacy();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = act(base.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    base.close();
  }
}

async function legacyCaptures(week: string): Promise<Blob[]> {
  try {
    const kept = await runLegacy<unknown>('readonly', (store) => store.get(week));
    return Array.isArray(kept) ? kept.filter((item): item is Blob => item instanceof Blob) : [];
  } catch {
    return [];
  }
}

async function forgetLegacy(week: string) {
  try {
    await runLegacy('readwrite', (store) => store.delete(week));
  } catch {
    // Navigateur sans stockage : rien à retirer.
  }
}
