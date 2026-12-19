'use client';

/**
 * Captures gardées dans le navigateur (IndexedDB), une liste par semaine : elles reviennent après
 * un rechargement de la page. Rien ne quitte l'ordinateur ; « Effacer les captures » les retire.
 */

const BASE = 'heritage-captures';
const STORE = 'weeks';

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(BASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>) {
  const base = await open();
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

export async function loadCaptures(week: string): Promise<Blob[]> {
  try {
    const kept = await run<unknown>('readonly', (store) => store.get(week));
    return Array.isArray(kept) ? kept.filter((item): item is Blob => item instanceof Blob) : [];
  } catch {
    return [];
  }
}

export async function saveCaptures(week: string, files: readonly Blob[]) {
  try {
    // Stockage « durable » : le navigateur ne vide plus les captures quand il fait de la place.
    await navigator.storage?.persist?.().catch(() => false);
    await run('readwrite', (store) => store.put([...files], week));
  } catch {
    // Navigateur sans stockage (navigation privée…) : les captures restent pour cette visite.
  }
}

export async function forgetCaptures(week: string) {
  try {
    await run('readwrite', (store) => store.delete(week));
  } catch {
    // Rien à retirer.
  }
}
