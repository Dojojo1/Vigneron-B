import { nameKey } from './parse';

/**
 * Versements du jeu (logs « salaire ») rapprochés des lignes à payer de la fiche de compta : par
 * identifiant du jeu, sinon par nom. Une ligne est versée quand ses versements couvrent son montant
 * (salaire et prime peuvent partir en deux fois). Les versements sans ligne restent à part.
 */

export interface PaymentLog {
  id: string;
  at: number;
  to: string;
  toGameId: string | null;
  amount: number;
}

export interface LinePayment {
  amount: number;
  /** Dernier versement vu, en millisecondes. */
  last: number;
}

export function matchPayments(
  lines: readonly { key: string; gameId: string | null; name: string }[],
  logs: readonly PaymentLog[],
) {
  const byGameId = new Map(lines.flatMap((line) => (line.gameId ? [[line.gameId, line.key]] : [])));
  const byName = new Map(lines.map((line) => [nameKey(line.name), line.key]));
  const paid = new Map<string, LinePayment>();
  /** Ligne de chaque versement rapproché, par identifiant du log. */
  const keyOf: Record<string, string> = {};
  const unmatched: PaymentLog[] = [];
  for (const log of logs) {
    const key =
      (log.toGameId ? byGameId.get(log.toGameId) : undefined) ?? byName.get(nameKey(log.to));
    if (!key) {
      unmatched.push(log);
      continue;
    }
    keyOf[log.id] = key;
    const before = paid.get(key);
    paid.set(key, {
      amount: (before?.amount ?? 0) + log.amount,
      last: Math.max(before?.last ?? 0, log.at),
    });
  }
  return { paid: Object.fromEntries(paid), keyOf, unmatched };
}
