import { z } from 'zod';

// Échanges des panneaux du bot avec le site (ADR 0005) : le bot affiche, le site décide.

const snowflake = z.string().regex(/^\d{17,20}$/);
const optionalSnowflake = snowflake.nullable().default(null);

/** Salons et rôles du serveur Vigneron utilisés par le bot ; réglés sur le site, jamais en dur. */
export const botConfigSchema = z.object({
  /** Salons Sales : le premier reçoit les fiches créées sur le site. */
  salesChannelIds: z.array(snowflake).max(5).default([]),
  /** Panneau Machines. */
  machinesChannelId: optionalSnowflake,
  /** Cartes de lancement, « machine terminée » et rappels. */
  machineReminderChannelId: optionalSnowflake,
  machineReminderRoleName: z.string().trim().min(1).max(100).default('Employés'),
  machineStatsChannelId: optionalSnowflake,
  machineLogsChannelId: optionalSnowflake,
  /** Fiches de la semaine, et salon du panneau Tombola. */
  tombolaChannelId: optionalSnowflake,
  tombolaPanelChannelId: optionalSnowflake,
  /** Rôle prévenu quand un dossier est entièrement blanchi. */
  saleCompleteRoleName: z.string().trim().min(1).max(100).default('Rubi Oscuro'),
  /** Journaux du coffre publiés par vinbot, et salon d'alerte. */
  coffreChannelId: optionalSnowflake,
  coffreAuthorId: optionalSnowflake,
  coffreAlertChannelId: optionalSnowflake,
});
export type BotConfig = z.infer<typeof botConfigSchema>;

/** Personnes et groupes proposés dans les menus Sales (liste commune au site et au bot). */
export const saleChoicesSchema = z.object({
  employees: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(100),
        gameId: z.string().regex(/^\d{1,20}$/),
      }),
    )
    .max(25),
  groups: z.array(z.string().trim().min(1).max(100)).max(25),
});
export type SaleChoices = z.infer<typeof saleChoicesSchema>;

export const botPageSchema = z.enum(['sales', 'machines', 'tombola']);
export type BotPage = z.infer<typeof botPageSchema>;

/** Changement à refléter sur Discord, enregistré par le site après chaque opération. */
export const domainChangeSchema = z.object({
  page: botPageSchema,
  action: z.string(),
  record: z.string().nullable(),
  progress: z
    .array(
      z.object({
        saleId: z.number().int(),
        treated: z.number(),
        amount: z.number(),
        completed: z.boolean().nullable(),
      }),
    )
    .default([]),
  /** Auteur affiché (« Annulé par »), et salon d'où vient l'opération Discord. */
  actorName: z.string().max(100).optional(),
  channelId: snowflake.optional(),
});
export type DomainChange = z.infer<typeof domainChangeSchema>;

export const botRequestSchema = z.object({
  id: z.string().regex(/^\d{1,19}$/),
  kind: z.string(),
  payload: z.unknown(),
});
export type BotRequest = z.infer<typeof botRequestSchema>;

/** Lot dont le cycle est fini et qui attend un message (premier avis ou rappel de 15 min). */
export const dueReminderSchema = z.object({
  machineId: z.number().int(),
  amount: z.number(),
  first: z.boolean(),
});
export type DueReminder = z.infer<typeof dueReminderSchema>;

export const botPollRequestSchema = z.object({
  /** Demandes traitées depuis le dernier passage. */
  done: z
    .array(z.string().regex(/^\d{1,19}$/))
    .max(100)
    .default([]),
  failed: z
    .array(z.object({ id: z.string().regex(/^\d{1,19}$/), error: z.string().max(200) }))
    .max(100)
    .default([]),
});
export type BotPollRequest = z.input<typeof botPollRequestSchema>;

export const botPollResponseSchema = z.object({
  config: botConfigSchema,
  choices: saleChoicesSchema,
  requests: z.array(botRequestSchema),
  reminders: z.array(dueReminderSchema),
  /** Dernier journal du coffre déjà reçu (identifiant de message Discord). */
  coffreCursor: snowflake.nullable(),
});
export type BotPollResponse = z.infer<typeof botPollResponseSchema>;

/** Opération lancée depuis Discord, au nom du membre qui a cliqué. */
export const botActionRequestSchema = z.object({
  actor: z.object({
    id: snowflake,
    name: z.string().trim().min(1).max(100),
    /** Rôles Discord du membre, lus par le bot au moment du clic. */
    roles: z.array(snowflake).max(250),
  }),
  page: botPageSchema,
  action: z.string().min(1).max(40),
  id: z.string().max(200).nullable(),
  values: z
    .record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean(), z.null()]))
    .refine((values) => Object.keys(values).length <= 160),
  /** Identifiant d'envoi : le même clic n'est appliqué qu'une fois. */
  key: z.string().regex(/^[A-Za-z0-9_-]{16,100}$/),
  channelId: snowflake.optional(),
});
export type BotActionRequest = z.infer<typeof botActionRequestSchema>;

export const botActionResponseSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  duplicate: z.boolean().optional(),
  record: z.string().nullable().optional(),
});
export type BotActionResponse = z.infer<typeof botActionResponseSchema>;

export const saleViewSchema = z.object({
  id: z.number().int(),
  number: z.string(),
  group: z.string(),
  giver: z.string(),
  amount: z.number(),
  /** JJ/MM/AAAA, vide si inconnu. */
  receivedDate: z.string(),
  employee: z.string(),
  status: z.enum(['active', 'finished', 'cancelled']),
  manualStatus: z.enum(['waiting', 'progress']),
  treated: z.number(),
  receiver: z.string().nullable(),
  receiverId: z.string().nullable(),
  returnedDate: z.string(),
  expired: z.boolean(),
  messageId: z.string().nullable(),
  channelId: z.string().nullable(),
  threadId: z.string().nullable(),
});
export type SaleView = z.infer<typeof saleViewSchema>;

export const machineViewSchema = z.object({
  id: z.number().int(),
  amount: z.number(),
  launchedBy: z.string(),
  actorId: z.string().nullable(),
  startedAt: z.string(),
  finishAt: z.string(),
  recovered: z.boolean(),
  recoveredBy: z.string().nullable(),
  cancelled: z.boolean(),
  lotLabel: z.string().nullable(),
  lotYear: z.string().nullable(),
  messageId: z.string().nullable(),
  noticeMessageIds: z.array(z.string()),
});
export type MachineView = z.infer<typeof machineViewSchema>;

export const tombolaViewSchema = z.object({
  id: z.string(),
  /** Lundi de la semaine (AAAA-MM-JJ). */
  week: z.string(),
  vehicles: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      price: z.number().nullable(),
      bought: z.boolean(),
      paid: z.boolean(),
    }),
  ),
  messageId: z.string().nullable(),
});
export type TombolaView = z.infer<typeof tombolaViewSchema>;

export const machineRankingSchema = z.object({
  /** Lundi de la semaine (AAAA-MM-JJ). */
  weekStart: z.string(),
  rows: z.array(z.object({ name: z.string(), count: z.number().int() })),
  messageId: z.string().nullable(),
});
export type MachineRanking = z.infer<typeof machineRankingSchema>;

/** Lecture d'une fiche, par numéro ou par message Discord (anciens messages compris). */
export const botViewRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['sale', 'machine', 'tombola']),
    id: z.string().max(100).optional(),
    messageId: snowflake.optional(),
  }),
  /** Dernier lot ni récupéré ni annulé (contrôle avant un nouveau lancement). */
  z.object({ kind: z.literal('machine-pending') }),
  z.object({ kind: z.literal('machine-ranking') }),
  z.object({
    kind: z.literal('catalog'),
    vehicleKind: z.enum(['voitures', 'motos']),
    query: z.string().trim().min(1).max(100),
  }),
]);
export type BotViewRequest = z.infer<typeof botViewRequestSchema>;

export const botViewResponseSchema = z.object({
  sale: saleViewSchema.nullable().optional(),
  machine: machineViewSchema.nullable().optional(),
  tombola: tombolaViewSchema.nullable().optional(),
  ranking: machineRankingSchema.optional(),
  names: z.array(z.string()).optional(),
});
export type BotViewResponse = z.infer<typeof botViewResponseSchema>;

/** Le bot enregistre le message Discord qu'il vient de publier pour une fiche. */
export const botLinkRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['sale', 'machine', 'tombola']),
    id: z.string().max(100),
    messageId: snowflake,
    channelId: snowflake.optional(),
  }),
  z.object({ kind: z.literal('sale-thread'), id: z.string().max(100), threadId: snowflake }),
  /** Avis « machine terminée » (`first`) ou rappel envoyé. */
  z.object({
    kind: z.literal('machine-notice'),
    id: z.string().max(100),
    messageId: snowflake,
    first: z.boolean(),
  }),
  /** Message du classement de la semaine des machines. */
  z.object({ kind: z.literal('machine-ranking'), weekStart: z.string(), messageId: snowflake }),
]);
export type BotLinkRequest = z.infer<typeof botLinkRequestSchema>;

export const botOkResponseSchema = z.object({ status: z.literal('ok') });
export type BotOkResponse = z.infer<typeof botOkResponseSchema>;

/** Journaux du coffre relayés depuis le salon de vinbot. */
export const coffreLogSchema = z.object({
  messageId: snowflake,
  sourceId: z.string().min(1).max(40),
  eventAt: z.iso.datetime({ offset: true }),
  action: z.string().min(1).max(40),
  itemId: z.string().min(1).max(60),
  amount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  playerName: z.string().max(100),
  playerDiscord: z.string().max(40).nullable(),
  sourceUrl: z.url().max(300),
});
export type CoffreLog = z.infer<typeof coffreLogSchema>;

export const coffreLogsRequestSchema = z.object({
  logs: z.array(coffreLogSchema).max(100),
  /** Dernier message lu dans le salon, même sans journal. */
  cursor: snowflake,
});
export type CoffreLogsRequest = z.infer<typeof coffreLogsRequestSchema>;
