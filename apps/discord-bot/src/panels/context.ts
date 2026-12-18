import type { BotActionResponse, BotConfig, BotPage, SaleChoices } from '@heritage/contracts';
import { botConfigSchema } from '@heritage/contracts';
import type { ButtonStyle } from 'discord.js';
import {
  ActionRowBuilder,
  ButtonBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Client,
  type Guild,
  type Interaction,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
  type RepliableInteraction,
  type Role,
} from 'discord.js';

import type { ApiClient } from '../services/api-client.js';

/** Ce que les panneaux partagent : le client Discord, l'API du site et les derniers réglages. */
export interface PanelContext {
  client: Client;
  api: ApiClient;
  guildId: string;
  settings: { config: BotConfig; choices: SaleChoices };
  /** Met à jour tout de suite le message Discord d'une fiche (publie s'il n'existe pas). */
  refresh(page: BotPage, record: string | null, hint?: { channelId?: string }): Promise<void>;
  /** Demande au bot de relire la file du site sans attendre le prochain passage. */
  wake(): void;
  /** Nouveau message de classement des machines (« Reset semaine »). */
  newRanking(): Promise<void>;
  warn(message: string, detail?: Record<string, unknown>): void;
}

export function emptySettings(): PanelContext['settings'] {
  return { config: botConfigSchema.parse({}), choices: { employees: [], groups: [] } };
}

/** Membre qui a cliqué : identifiant, nom affiché et rôles (vérifiés par le site). */
export function actorOf(interaction: Interaction) {
  const member = interaction.member;
  const roles = !member
    ? []
    : Array.isArray(member.roles)
      ? member.roles
      : [...member.roles.cache.keys()];
  const name =
    (member && 'displayName' in member ? member.displayName : null) ??
    (member && 'nick' in member ? member.nick : null) ??
    interaction.user.globalName ??
    interaction.user.username;
  return {
    id: interaction.user.id,
    name: name.slice(0, 100),
    roles: roles.filter((role) => role !== interaction.guildId),
  };
}

/** Opération envoyée au site au nom de la personne ; le même clic n'est appliqué qu'une fois. */
export async function runAction(
  ctx: PanelContext,
  interaction: Interaction,
  page: BotPage,
  action: string,
  id: string | null,
  values: Record<string, string | number | boolean | null> = {},
): Promise<BotActionResponse> {
  try {
    const result = await ctx.api.action({
      actor: actorOf(interaction),
      page,
      action,
      id,
      values,
      key: `discord-${interaction.id}`,
      ...(interaction.channelId ? { channelId: interaction.channelId } : {}),
    });
    if (result.ok) {
      ctx.wake();
      await ctx
        .refresh(page, result.record ?? id, {
          ...(interaction.channelId ? { channelId: interaction.channelId } : {}),
        })
        .catch((error: unknown) => {
          ctx.warn('Discord message refresh failed.', { page, error: String(error) });
        });
    }
    return result;
  } catch {
    return { ok: false, error: 'Le site ne répond pas. Réessaie dans un instant.' };
  }
}

/** Réponse privée, qu'elle soit la première ou une suite. */
export async function privately(interaction: RepliableInteraction, content: string) {
  if (interaction.deferred || interaction.replied) {
    await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  } else {
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
}

/**
 * Accuse réception d'un formulaire. S'il a été ouvert depuis un menu privé (choix de l'employé, du
 * groupe…), ce menu devient la réponse : `closeReply` l'efface au lieu de le laisser affiché. Un
 * formulaire ouvert depuis une fiche publique reçoit une réponse privée à part, sans toucher la fiche.
 */
export async function deferForm(interaction: ModalSubmitInteraction) {
  if (interaction.isFromMessage() && interaction.message.flags.has(MessageFlags.Ephemeral)) {
    await interaction.deferUpdate();
  } else {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
}

/** Ferme la réponse privée d'attente (« le bot réfléchit… ») après un succès. */
export async function closeReply(interaction: RepliableInteraction) {
  await interaction.deleteReply().catch(() => undefined);
}

/** Délai avant d'effacer une confirmation privée. */
export const CONFIRMATION_TTL_MS = 20_000;

/** Confirmation privée effacée après vingt secondes. */
export async function temporary(
  interaction: RepliableInteraction,
  content: string,
  components: ActionRowBuilder<ButtonBuilder>[] = [],
) {
  await interaction.editReply({ content, embeds: [], components });
  setTimeout(
    () => void interaction.deleteReply().catch(() => undefined),
    CONFIRMATION_TTL_MS,
  ).unref();
}

/** Formulaire Discord : champs texte avec leur titre. */
export function modal(
  customId: string,
  title: string,
  fields: {
    id: string;
    label: string;
    placeholder?: string;
    value?: string;
    required?: boolean;
    max?: number;
  }[],
) {
  const builder = new ModalBuilder().setCustomId(customId).setTitle(title.slice(0, 45));
  for (const field of fields) {
    const input = new TextInputBuilder()
      .setCustomId(field.id)
      .setStyle(TextInputStyle.Short)
      .setRequired(field.required ?? true)
      .setMaxLength(field.max ?? 100);
    if (field.placeholder) input.setPlaceholder(field.placeholder.slice(0, 100));
    if (field.value) input.setValue(field.value.slice(0, field.max ?? 100));
    builder.addLabelComponents(
      new LabelBuilder().setLabel(field.label.slice(0, 45)).setTextInputComponent(input),
    );
  }
  return builder;
}

export function button(
  customId: string,
  label: string,
  style: ButtonStyle,
  emoji?: string,
  disabled = false,
) {
  const builder = new ButtonBuilder()
    .setCustomId(customId.slice(0, 100))
    .setLabel(label)
    .setStyle(style)
    .setDisabled(disabled);
  if (emoji) builder.setEmoji(emoji);
  return builder;
}

export function row(...buttons: ButtonBuilder[]) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
}

type DiscordAccess = Pick<PanelContext, 'client' | 'guildId'>;

export async function guildOf(ctx: DiscordAccess): Promise<Guild | null> {
  return ctx.client.guilds.fetch(ctx.guildId).catch(() => null);
}

/** Rôle du serveur par son nom exact (« Employés », « Rubi Oscuro »), sans tenir compte de la casse. */
export async function roleNamed(ctx: DiscordAccess, name: string): Promise<Role | null> {
  const guild = await guildOf(ctx);
  if (!guild) return null;
  const wanted = name.trim().toLocaleLowerCase('fr');
  const roles = await guild.roles.fetch().catch(() => null);
  return roles?.find((role) => role.name.trim().toLocaleLowerCase('fr') === wanted) ?? null;
}

export type ComponentOrModal = MessageComponentInteraction | ModalSubmitInteraction;
