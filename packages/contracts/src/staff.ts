import { z } from 'zod';

// Logs du jeu relayés par vinbot et règles de gestion des employés (ADR 0008). vinbot transmet le
// texte tel qu'il l'a lu ; le site le classe, en tire les employés, les quotas et les primes.

const snowflake = z.string().regex(/^\d{17,20}$/);

export const GAME_LOG_CHANNELS = ['sales', 'recruitment', 'service', 'invoice', 'company'] as const;
export type GameLogChannel = (typeof GAME_LOG_CHANNELS)[number];

/** Une ligne de log : un embed (ou une vente d'un message texte) d'un salon de logs du jeu. */
export const gameLogEntrySchema = z.object({
  /** Message source et rang de la ligne (« 123…:0 »). */
  sourceId: z.string().regex(/^\d{17,20}:\d{1,3}$/),
  messageId: snowflake,
  channel: z.enum(GAME_LOG_CHANNELS),
  eventAt: z.iso.datetime({ offset: true }),
  title: z.string().max(256).default(''),
  description: z.string().max(4096).default(''),
  /** Champs de l'embed, nom → valeur. */
  fields: z
    .record(z.string().max(256), z.string().max(1024))
    .refine((fields) => Object.keys(fields).length <= 25)
    .default({}),
  sourceUrl: z.url().max(300).nullable().default(null),
});
export type GameLogEntry = z.infer<typeof gameLogEntrySchema>;

export const gameLogsRequestSchema = z.object({
  logs: z.array(gameLogEntrySchema).min(1).max(100),
});
export type GameLogsRequest = z.input<typeof gameLogsRequestSchema>;

export const gameLogsResponseSchema = z.object({
  status: z.literal('ok'),
  /** Lignes nouvelles (les doublons déjà reçus sont ignorés). */
  stored: z.number().int().min(0),
});
export type GameLogsResponse = z.infer<typeof gameLogsResponseSchema>;

const money = z.number().int().min(0).max(1_000_000_000);

/** Un grade de l'entreprise : rôle Discord, quota de la semaine et palier pour passer au suivant. */
export const gradeRuleSchema = z.object({
  roleId: snowflake,
  /** Bouteilles minimum de la semaine ; en dessous, « quota non fait ». */
  minimum: z.number().int().min(0).max(1_000_000),
  /** Bouteilles de la semaine pour être proposé au grade suivant ; null : pas de montée. */
  promoteAt: z.number().int().min(0).max(1_000_000).nullable(),
});
export type GradeRule = z.infer<typeof gradeRuleSchema>;

/** Règles réglées dans le Conseil des Accès. Les grades vont du plus bas au plus haut. */
export const staffRulesSchema = z.object({
  grades: z.array(gradeRuleSchema).max(20).default([]),
  bonus: z
    .object({
      perBottle: money.default(0),
      perRecruit: money.default(0),
      quotaReached: money.default(0),
      /** Part des factures émises, en pour cent. */
      invoicePercent: z.number().min(0).max(100).default(0),
    })
    .prefault({}),
  /** Salon du serveur de l'entreprise où vinbot annonce les montées de grade. */
  promotionChannelId: snowflake.nullable().default(null),
});
export type StaffRules = z.infer<typeof staffRulesSchema>;

/** Demande du site au bot : passer un employé au grade suivant et l'annoncer. */
export const promotionRequestSchema = z.object({
  discordId: snowflake,
  /** Rôles de grade à retirer (l'ancien grade). */
  removeRoleIds: z.array(snowflake).max(20),
  addRoleId: snowflake,
  /** Salon d'annonce ; null : aucune annonce. */
  channelId: snowflake.nullable(),
  employeeName: z.string().min(1).max(100),
  fromGrade: z.string().max(100),
  toGrade: z.string().min(1).max(100),
  bottles: z.number().int().min(0),
});
export type PromotionRequest = z.infer<typeof promotionRequestSchema>;

/** Rôle du serveur Discord de l'entreprise, envoyé par vinbot. */
export const gameRoleSchema = z.object({
  id: snowflake,
  name: z.string().max(100),
  position: z.number().int().min(0).max(10_000),
  color: z.number().int().min(0).max(0xffffff),
});

/** Employé vu sur le serveur de l'entreprise : présent ou non, et ses rôles. */
export const gameMemberSchema = z.object({
  discordId: snowflake,
  onServer: z.boolean(),
  roles: z.array(snowflake).max(250),
});

const requestId = z.string().regex(/^\d{1,20}$/);

/**
 * Passage régulier de vinbot (ADR 0008) : il rend compte des montées de grade faites, envoie de
 * temps en temps les rôles et les employés de son serveur, et reçoit les montées à faire.
 */
export const gameStaffRequestSchema = z.object({
  roles: z.array(gameRoleSchema).max(250).optional(),
  members: z.array(gameMemberSchema).max(2000).optional(),
  done: z.array(requestId).max(50).default([]),
  failed: z
    .array(z.object({ id: requestId, error: z.string().min(1).max(300) }))
    .max(50)
    .default([]),
});
export type GameStaffRequest = z.infer<typeof gameStaffRequestSchema>;

export const gameStaffResponseSchema = z.object({
  status: z.literal('ok'),
  /** Comptes Discord à vérifier sur le serveur : employés actifs sans grade en jeu connu. */
  checkIds: z.array(snowflake),
  promotions: z.array(z.object({ id: requestId, request: promotionRequestSchema })),
});
export type GameStaffResponse = z.infer<typeof gameStaffResponseSchema>;
