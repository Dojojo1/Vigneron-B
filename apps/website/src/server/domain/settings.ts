import {
  botConfigSchema,
  saleChoicesSchema,
  type BotConfig,
  type SaleChoices,
} from '@heritage/contracts';
import type { Database, Transaction } from '@heritage/database';

import { RULES } from './rules';
import { readSetting, writeSetting } from '../settings-store';

/**
 * Réglages rangés dans `Setting` : liste des personnes et groupes des menus Sales (commune au site
 * et au bot), salons et rôles du bot. Les identifiants Discord réels ne sont jamais dans le code.
 */

export const SALE_CHOICES_KEY = 'saleChoices';
export const BOT_CONFIG_KEY = 'botConfig';

/** Liste de départ, avant tout réglage : celle du site actuel. */
export const DEFAULT_SALE_CHOICES: SaleChoices = {
  employees: Object.entries(RULES.employees).map(([label, gameId]) => ({ label, gameId })),
  groups: [...RULES.groups],
};

export function readSaleChoices(db: Database | Transaction): Promise<SaleChoices> {
  return readSetting(db, SALE_CHOICES_KEY, saleChoicesSchema, () => DEFAULT_SALE_CHOICES);
}

export async function writeSaleChoices(tx: Transaction, choices: SaleChoices) {
  await writeSetting(tx, SALE_CHOICES_KEY, saleChoicesSchema.parse(choices));
}

export function readBotConfig(db: Database | Transaction): Promise<BotConfig> {
  return readSetting(db, BOT_CONFIG_KEY, botConfigSchema, () => botConfigSchema.parse({}));
}

/** Numéro en jeu d'une personne de la liste, par son libellé. */
export function employeeGameId(choices: SaleChoices, label: string) {
  return choices.employees.find((employee) => employee.label === label)?.gameId ?? null;
}
