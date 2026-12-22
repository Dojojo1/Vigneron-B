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

const ticketCategories = z.array(snowflake).max(5).default([]);

/**
 * Avant le 2026-12-20, une seule catégorie (`ticketCategoryId`) : relue comme une liste, pour les
 * réglages enregistrés et les montées en attente. Inutile une fois les réglages réenregistrés.
 */
function withTicketCategories(value: unknown) {
  if (typeof value !== 'object' || value === null || 'ticketCategoryIds' in value) return value;
  const { ticketCategoryId, ...rest } = value as { ticketCategoryId?: unknown };
  return { ...rest, ticketCategoryIds: ticketCategoryId ? [ticketCategoryId] : [] };
}

/**
 * Un grade de l'entreprise, repéré par son nom en jeu : quota de la semaine, montée de grade et
 * primes. Le rôle Discord (serveur de l'entreprise) ne sert qu'aux montées de grade.
 */
export const gradeRuleSchema = z.preprocess(
  withTicketCategories,
  z.object({
    /** Nom du grade en jeu (« Saisonnier »), comparé sans accents, casse ni emojis. */
    name: z.string().trim().min(1).max(60),
    roleId: snowflake.nullable().default(null),
    /** Bouteilles minimum de la semaine ; en dessous, « quota non fait ». */
    minimum: z.number().int().min(0).max(1_000_000),
    /** Bouteilles de la semaine pour être proposé au grade suivant ; null : pas de montée. */
    promoteAt: z.number().int().min(0).max(1_000_000).nullable(),
    /** Nom du grade suivant (montée de grade) ; null : aucun. */
    next: z.string().trim().max(60).nullable().default(null),
    /** Salaire fixe de la semaine du grade (colonne « Salaire » du tableau de paie). */
    salary: money.default(0),
    /** Heures de service minimum de la semaine pour toucher le salaire fixe ; 0 : aucun minimum. */
    minHours: z.number().min(0).max(168).default(0),
    /** Prime fixe de la semaine. */
    bonus: money.default(0),
    /** Prime par recrutement de la semaine (RH…). */
    perRecruit: money.default(0),
    /** Prime par bouteille vendue (runners…). */
    perBottle: money.default(0),
    /** Part de la colonne « Factures » de la fiche du jeu, en pour cent (vendeurs…). */
    salesPercent: z.number().min(0).max(100).default(0),
    /**
     * Prime versée en salaire tant que le salaire maximum de la tranche DOT n'est pas atteint
     * (25 000 de salaire et 25 000 de prime, plafond salaire 50 000 : 50 000 de salaire, 0 de prime).
     */
    primeToSalary: z.boolean().default(false),
    /**
     * Catégories du serveur de l'entreprise où vinbot range le ticket perso à la montée, dans l'ordre :
     * la première qui a encore de la place (Discord : 50 salons par catégorie) ; vide : il reste.
     */
    ticketCategoryIds: ticketCategories,
    /**
     * Emoji mis devant le nom du ticket perso à la montée (« 🍷┆albert-dupont ») ; null : celui de la
     * catégorie, du rôle Discord ou du nom du grade.
     */
    ticketEmoji: z.string().trim().min(1).max(16).nullable().default(null),
  }),
);
export type GradeRule = z.infer<typeof gradeRuleSchema>;

/**
 * Règles réglées sur la page Réglages des grades. Prime de la semaine : fixe + recrutements +
 * bouteilles + part des factures ; entière si le quota est fait, moitié à partir de 85 %.
 */
export const staffRulesSchema = z.object({
  /** Grades du plus haut au plus bas. */
  grades: z.array(gradeRuleSchema).max(30).default([]),
  /** Salon du serveur de l'entreprise où vinbot annonce les montées de grade. */
  promotionChannelId: snowflake.nullable().default(null),
  /** Départs signalés dans le ticket perso de l'employé, sur le serveur de l'entreprise. */
  departures: z
    .object({
      /** Rôles mentionnés (RH, DRH…). */
      roleIds: z.array(snowflake).max(5).default([]),
      /** Salon de secours quand le ticket est introuvable ; null : aucun. */
      fallbackChannelId: snowflake.nullable().default(null),
      /** Catégorie où le ticket est déplacé après le signalement ; null : il reste en place. */
      archiveCategoryId: snowflake.nullable().default(null),
      /** Salon où vinbot poste la fiche récap du partant (infos relues dans son ticket). */
      recapChannelId: snowflake.nullable().default(null),
      /** Retirer au partant ses rôles du serveur, sauf ceux de `keepRoleIds` (Citoyen…). */
      stripRoles: z.boolean().default(false),
      keepRoleIds: z.array(snowflake).max(5).default([]),
      /**
       * Départ de l'entreprise : vinbot poste le transcript du ticket (messages et pièces jointes)
       * dans `transcriptChannelId`, puis supprime le ticket. Transcript raté : ticket gardé.
       */
      deleteTicket: z.boolean().default(false),
      transcriptChannelId: snowflake.nullable().default(null),
      /** Rôles mentionnés quand le compte Discord d'un employé n'est pas sur le serveur (Patron…). */
      alertRoleIds: z.array(snowflake).max(5).default([]),
    })
    .prefault({}),
  /** Catégories de tickets que vinbot garde rangées par ordre alphabétique (runners…). */
  sortedCategoryIds: z.array(snowflake).max(20).default([]),
});
export type StaffRules = z.infer<typeof staffRulesSchema>;

/** Demande du site au bot : passer un employé au grade suivant et l'annoncer. */
export const promotionRequestSchema = z.preprocess(
  withTicketCategories,
  z.object({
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
    /** Catégories où ranger le ticket perso, la première pas pleine ; vide : il reste en place. */
    ticketCategoryIds: ticketCategories,
    /** Emoji mis devant le nom du ticket perso ; null : nom inchangé. */
    ticketEmoji: z.string().min(1).max(16).nullable().default(null),
  }),
);
export type PromotionRequest = z.infer<typeof promotionRequestSchema>;

/** Message posté par vinbot (annonce groupée des montées de grade), découpé à 2000 caractères. */
export const announcementSchema = z.object({
  channelId: snowflake,
  content: z.string().min(1).max(8000),
  /** Membres mentionnés (les seuls que Discord notifie). */
  mentionIds: z.array(snowflake).max(100).default([]),
});
export type Announcement = z.infer<typeof announcementSchema>;

/** Rôle du serveur Discord de l'entreprise, envoyé par vinbot. */
export const gameRoleSchema = z.object({
  id: snowflake,
  name: z.string().max(100),
  position: z.number().int().min(0).max(10_000),
  color: z.number().int().min(0).max(0xffffff),
});

/** Catégorie de salons du serveur de l'entreprise, envoyée par vinbot. */
export const gameCategorySchema = z.object({
  id: snowflake,
  name: z.string().max(100),
  position: z.number().int().min(0).max(10_000),
});
export type GameCategory = z.infer<typeof gameCategorySchema>;

/** Demande du site à vinbot : signaler un départ dans le ticket perso de l'employé. */
export const staffNoticeSchema = z.object({
  employeeName: z.string().min(1).max(100),
  discordId: snowflake.nullable(),
  /**
   * « company » : départ de l'entreprise (log du jeu) ; « discord » : départ du serveur ;
   * « account » : le compte Discord relié (logs du jeu) n'est pas sur le serveur, rien d'autre à faire.
   */
  reason: z.enum(['company', 'discord', 'account']),
  /** Heure du départ (ISO). */
  at: z.string().max(40),
  roleIds: z.array(snowflake).max(5),
  fallbackChannelId: snowflake.nullable(),
  archiveCategoryId: snowflake.nullable().default(null),
  recapChannelId: snowflake.nullable().default(null),
  stripRoles: z.boolean().default(false),
  keepRoleIds: z.array(snowflake).max(5).default([]),
  /** Transcript posté dans `transcriptChannelId`, puis ticket supprimé (départ de l'entreprise). */
  deleteTicket: z.boolean().default(false),
  transcriptChannelId: snowflake.nullable().default(null),
  /** Ce que le site sait de l'employé, repris dans la fiche récap. */
  gameId: z.string().max(20).nullable().default(null),
  grade: z.string().max(100).nullable().default(null),
  hiredAt: z.string().max(40).nullable().default(null),
  /** Pseudo du compte Discord relié (logs du jeu). */
  playerName: z.string().max(100).nullable().default(null),
});
export type StaffNotice = z.infer<typeof staffNoticeSchema>;

/**
 * Demande du site à vinbot : pour chaque ticket d'une catégorie, fiche et photos dans le salon des
 * fiches, transcript dans le salon des transcripts, puis ticket supprimé.
 */
export const ticketSweepSchema = z.object({
  categoryId: snowflake,
  transcriptChannelId: snowflake,
  recapChannelId: snowflake.nullable().default(null),
  /** Salons jamais touchés même s'ils sont dans la catégorie (fiches, transcripts, secours…). */
  keepChannelIds: z.array(snowflake).max(10).default([]),
});
export type TicketSweep = z.infer<typeof ticketSweepSchema>;

const requestId = z.string().regex(/^\d{1,20}$/);

/**
 * Passage de vinbot (ADR 0008) : il rend compte des montées de grade et des signalements faits,
 * envoie les rôles et catégories de son serveur quand ils changent, les départs et retours de
 * membres, et attend les montées et signalements à faire. Avec `wait`, le site garde la demande
 * ouverte jusqu'à 25 s et répond dès qu'une montée est validée.
 */
export const gameStaffRequestSchema = z.object({
  roles: z.array(gameRoleSchema).max(250).optional(),
  categories: z.array(gameCategorySchema).max(250).optional(),
  /** Réponse à `watch` : employés présents et absents du serveur de l'entreprise. */
  members: z
    .object({
      present: z.array(snowflake).max(1000),
      absent: z.array(snowflake).max(1000),
    })
    .optional(),
  /** Membres partis du serveur de l'entreprise, ou revenus, depuis le dernier passage. */
  left: z.array(snowflake).max(200).default([]),
  joined: z.array(snowflake).max(200).default([]),
  done: z.array(requestId).max(50).default([]),
  failed: z
    .array(z.object({ id: requestId, error: z.string().min(1).max(300) }))
    .max(50)
    .default([]),
  wait: z.boolean().default(false),
});
export type GameStaffRequest = z.infer<typeof gameStaffRequestSchema>;

export const gameStaffResponseSchema = z.object({
  status: z.literal('ok'),
  promotions: z.array(z.object({ id: requestId, request: promotionRequestSchema })),
  notices: z.array(z.object({ id: requestId, notice: staffNoticeSchema })).default([]),
  /** Annonces à poster, après les montées de grade du même passage. */
  announcements: z.array(z.object({ id: requestId, announcement: announcementSchema })).default([]),
  /** Catégories de tickets à vider (transcript puis suppression de chaque ticket). */
  sweeps: z.array(z.object({ id: requestId, sweep: ticketSweepSchema })).default([]),
  /** Comptes Discord des employés en poste : vinbot dit lesquels sont sur le serveur. */
  watch: z.array(snowflake).max(1000).optional(),
  /** Catégories de tickets à garder rangées par ordre alphabétique. */
  sortedCategoryIds: z.array(snowflake).max(20).default([]),
});
export type GameStaffResponse = z.infer<typeof gameStaffResponseSchema>;
