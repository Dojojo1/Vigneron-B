import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient, type Prisma } from './generated/prisma/client.js';

export type {
  AccessAccount,
  AuditEntry,
  DiscordRole,
  Member,
  PagePermission,
  Session,
  Sale,
  Machine,
  TombolaRecord,
  TombolaVehicle,
  DomainEvent,
  CompanyHistory,
  CoffreLog,
  BotRequest,
} from './generated/prisma/client.js';
export { SaleStatus, SaleManualStatus } from './generated/prisma/enums.js';
export { Prisma } from './generated/prisma/client.js';

/** Client Prisma du site : à passer aux fonctions serveur qui lisent ou écrivent la base. */
export type Database = PrismaClient;
/** Client reçu dans `prisma.$transaction(async (tx) => …)`. */
export type Transaction = Prisma.TransactionClient;

export interface DatabaseConnection {
  prisma: PrismaClient;
  checkReadiness(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Connexion paresseuse : sa création n'ouvre aucune connexion réseau.
 * `maxConnections` : 1 pour la base locale `prisma dev`, qui n'accepte qu'une connexion.
 */
export function createDatabase(
  connectionString: string,
  { maxConnections = 5 }: { maxConnections?: number } = {},
): DatabaseConnection {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL must use PostgreSQL.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max: maxConnections,
      connectionTimeoutMillis: 5_000,
      // Connexion rendue vite quand rien ne se passe : utile avec la base locale à connexion unique.
      idleTimeoutMillis: maxConnections === 1 ? 1_000 : 10_000,
    }),
  });

  return {
    prisma,
    async checkReadiness() {
      await prisma.$queryRaw`SELECT 1`;
    },
    async close() {
      await prisma.$disconnect();
    },
  };
}
