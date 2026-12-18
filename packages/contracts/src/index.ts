import { z } from 'zod';

// Source unique des échanges entre le bot et le site (ADR 0005) : schémas Zod validés des deux
// côtés, types déduits. Le bot n'a pas d'autre accès aux données que ces routes.

export const apiErrorResponseSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1),
  }),
});
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export const discordSnowflakeSchema = z.string().regex(/^\d{17,20}$/);

// Rôles du serveur Vigneron envoyés par le bot. Discord en autorise 250 au plus.
export const discordRoleSchema = z.object({
  id: discordSnowflakeSchema,
  name: z.string().trim().min(1).max(100),
  color: z.number().int().min(0).max(0xffffff),
  position: z.number().int().min(0).max(1000),
});
export type DiscordRole = z.infer<typeof discordRoleSchema>;

export const discordRolesSyncRequestSchema = z.object({
  roles: z
    .array(discordRoleSchema)
    .max(250)
    .refine((roles) => new Set(roles.map((role) => role.id)).size === roles.length),
});
export type DiscordRolesSyncRequest = z.infer<typeof discordRolesSyncRequestSchema>;

export const discordRolesSyncResponseSchema = z.object({
  status: z.literal('ok'),
  roles: z.number().int().min(0),
});
export type DiscordRolesSyncResponse = z.infer<typeof discordRolesSyncResponseSchema>;

// Membres du serveur et leurs rôles : le site en tire le grade et coupe l'accès de qui a quitté le
// serveur ou perdu le rôle d'accès.
export const discordMemberSchema = z.object({
  userId: discordSnowflakeSchema,
  roles: z.array(discordSnowflakeSchema).max(250),
});
export type DiscordMember = z.infer<typeof discordMemberSchema>;

export const discordMembersSyncRequestSchema = z.object({
  members: z
    .array(discordMemberSchema)
    .max(5000)
    .refine((members) => new Set(members.map((member) => member.userId)).size === members.length),
});
export type DiscordMembersSyncRequest = z.infer<typeof discordMembersSyncRequestSchema>;

export const discordMembersSyncResponseSchema = z.object({
  status: z.literal('ok'),
  /** Comptes du site reliés à un membre Discord et mis à jour. */
  linked: z.number().int().min(0),
  /** Comptes dont l'accès vient d'être coupé (sessions fermées). */
  revoked: z.number().int().min(0),
});
export type DiscordMembersSyncResponse = z.infer<typeof discordMembersSyncResponseSchema>;

export * from './bot.js';
export * from './staff.js';
