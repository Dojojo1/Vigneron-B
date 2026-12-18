/**
 * Règles du domaine, reprises de `backend/business_config.json` du site actuel. Les employés sont
 * ceux du jeu (identifiants en jeu, pas Discord) ; les montants sont en dollars entiers.
 */
export const RULES = {
  machineCount: 5,
  machineUnitAmount: 200_000,
  saleDefault: 5_000_000,
  machineDefault: 1_000_000,
  machineMaximum: 1_000_000,
  /** Cycle d'un lot : 4 h 45. */
  machineDurationMinutes: 285,
  /** Un dossier ne se modifie plus après un an. */
  activeDays: 365,
  timeZone: 'Europe/Brussels',
  employees: {
    'Tom Kerrigan': '229991',
    Donatello: '239739',
    Lily: '315715',
    Ekio: '222449',
  } as Record<string, string>,
  groups: ['Rubi Oscuro', 'Zhovta Krov'],
  /** Répartition d'un dossier : entreprise, groupe, perte (en %). */
  split: { company: 15, group: 80, loss: 5 },
  /** Gain estimé de l'entreprise par machine d'un lot lancé. */
  companyGainPerMachine: 150_000,
} as const;

export const MACHINE_DURATION_MS = RULES.machineDurationMinutes * 60_000;
export const SALE_ACTIVE_MS = RULES.activeDays * 86_400_000;
/** Plus grand montant accepté (entier exact en JavaScript). */
export const MAX_AMOUNT = Number.MAX_SAFE_INTEGER;

export function splitAmounts(amount: number) {
  return {
    company: (amount * RULES.split.company) / 100,
    group: (amount * RULES.split.group) / 100,
    loss: (amount * RULES.split.loss) / 100,
  };
}

/** Erreur d'un formulaire ou d'une règle : son message est montré tel quel. */
export class DomainError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 = 400,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

/** Montant saisi (« 5 000 000 », « 5.000.000 ») : entier positif, ou la valeur par défaut si vide. */
export function parseAmount(
  raw: unknown,
  {
    fallback,
    maximum = MAX_AMOUNT,
    allowZero = false,
  }: { fallback?: number; maximum?: number; allowZero?: boolean } = {},
): number {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw))
      throw new DomainError('Le montant doit être un nombre entier positif.');
    raw = String(raw);
  }
  const text = String(raw ?? '').replace(/[\s.,]/g, '');
  if (!text && fallback !== undefined) return fallback;
  if (!/^\d+$/.test(text)) throw new DomainError('Le montant doit être un nombre entier positif.');
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > maximum) {
    throw new DomainError('Montant hors limites.');
  }
  return value;
}
