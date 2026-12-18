import { discordSnowflakeSchema } from '@heritage/contracts';
import { z } from 'zod';

// Une variable vide dans .env vaut « absente ».
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_BASE_URL: z.url().default('http://127.0.0.1:3000'),
    API_TIMEOUT_MS: z.coerce.number().int().min(1).max(30_000).default(3_000),
    DISCORD_BOT_TOKEN: optional(z.string().min(20)),
    /** Serveur Vigneron : le seul servi par le bot (ADR 0005). */
    DISCORD_GUILD_ID: optional(discordSnowflakeSchema),
    API_SERVICE_CREDENTIAL: optional(z.string().min(32)),
    /** « 1 » une fois après un changement des commandes : les déclare à Discord au démarrage. */
    SYNC_DISCORD_COMMANDS: z
      .enum(['0', '1', 'true', 'false', ''])
      .default('0')
      .transform((value) => value === '1' || value === 'true'),
  })
  // Avec un token, le bot se connecte : il lui faut alors le serveur et la clé du site.
  .refine((env) => !env.DISCORD_BOT_TOKEN || (env.DISCORD_GUILD_ID && env.API_SERVICE_CREDENTIAL));

export function readBotEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    // Les erreurs détaillées peuvent contenir des valeurs sensibles.
    throw new Error('Invalid bot environment configuration.');
  }
  return result.data;
}

export type BotEnvironment = ReturnType<typeof readBotEnvironment>;
