import {
  botConfigSchema,
  saleChoicesSchema,
  type BotConfig,
  type SaleChoices,
} from '@heritage/contracts';
import type { Database, Prisma, Transaction } from '@heritage/database';

import { RULES } from './rules';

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

export async function readSaleChoices(db: Database | Transaction): Promise<SaleChoices> {
  const row = await db.setting.findUnique({ where: { key: SALE_CHOICES_KEY } });
  const parsed = saleChoicesSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_SALE_CHOICES;
}

export async function writeSaleChoices(tx: Transaction, choices: SaleChoices) {
  const value = saleChoicesSchema.parse(choices) as unknown as Prisma.InputJsonObject;
  await tx.setting.upsert({
    where: { key: SALE_CHOICES_KEY },
    create: { key: SALE_CHOICES_KEY, value },
    update: { value },
  });
}

export async function readBotConfig(db: Database | Transaction): Promise<BotConfig> {
  const row = await db.setting.findUnique({ where: { key: BOT_CONFIG_KEY } });
  const parsed = botConfigSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : botConfigSchema.parse({});
}

/** Numéro en jeu d'une personne de la liste, par son libellé. */
export function employeeGameId(choices: SaleChoices, label: string) {
  return choices.employees.find((employee) => employee.label === label)?.gameId ?? null;
}
