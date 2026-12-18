import {
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type Interaction,
} from 'discord.js';

import { handleChoiceModal, handleChoiceRemove, handleSalesPanel } from './choices.js';
import type { PanelContext } from './context.js';
import {
  handleMachineButton,
  handleMachineModal,
  handleMachinesPanel,
  machinesPanelMessage,
} from './machines.js';
import {
  handleSaleButton,
  handleSaleCancelConfirm,
  handleSaleModal,
  handleSaleSelect,
  salesPanelMessage,
} from './sales.js';
import {
  handleDraftButton,
  handleDraftModal,
  handleDraftSelect,
  handleTombolaButton,
  handleTombolaModal,
  startTombolaDraft,
  tombolaPanelMessage,
} from './tombola.js';

/** Commandes d'installation des panneaux (mêmes noms que le bot actuel). */
export const PANEL_COMMANDS = [
  {
    name: 'installer_sales',
    description: 'Installe uniquement le panneau Sales',
    options: [
      {
        type: 7,
        name: 'salon',
        description:
          "Salon du panneau (salon actuel s'il est autorisé, sinon salon Sales principal)",
        required: false,
      },
    ],
  },
  { name: 'installer_machines', description: 'Installe uniquement le panneau Machines' },
  { name: 'installer_tombola', description: 'Installe uniquement le panneau Véhicules Tombola' },
  { name: 'installer_panneaux', description: 'Ancienne commande : installe Sales et Machines' },
];

const SALE_BUTTONS = /^sale_(waiting|progress|finished|add_new|edit|cancel|reset_week):/;
const MACHINE_BUTTONS =
  /^(machine_(launch_again|edit_time|cancel|recovered|recovered_launch|relaunch_cancelled|prev_yes):|machine_prev_no$)/;
const TOMBOLA_BUTTONS =
  /^tombola_(buy_v[12]|pay_v[12]|pay_all|reset_all|edit_prices|add_vehicle|bought|paid|edit):/;

/** Aiguille chaque clic, menu, formulaire ou commande vers son panneau. */
export async function routeInteraction(ctx: PanelContext, interaction: Interaction) {
  if (interaction.guildId !== ctx.guildId) return;
  try {
    if (interaction.isChatInputCommand()) return await installPanel(ctx, interaction);
    if (interaction.isButton()) {
      const id = interaction.customId;
      if (SALE_BUTTONS.test(id)) return await handleSaleButton(ctx, interaction);
      if (id.startsWith('sale_cancel_yes:') || id === 'sale_cancel_no') {
        return await handleSaleCancelConfirm(ctx, interaction);
      }
      if (id.startsWith('panel:') && id !== 'panel:machine_started') {
        return await handleSalesPanel(ctx, interaction);
      }
      if (id === 'machines:add_employee' || id === 'machines:delete_employee') {
        return await handleSalesPanel(ctx, interaction);
      }
      if (id === 'panel:machine_started' || id.startsWith('machines:')) {
        return await handleMachinesPanel(ctx, interaction);
      }
      if (MACHINE_BUTTONS.test(id)) return await handleMachineButton(ctx, interaction);
      if (TOMBOLA_BUTTONS.test(id)) return await handleTombolaButton(ctx, interaction);
      if (id === 'tombola:start' || /^tombola:(vehicle[12]|extra|week)$/.test(id)) {
        return await startTombolaDraft(interaction);
      }
      if (id.startsWith('tdraft:')) return await handleDraftButton(ctx, interaction);
      return;
    }
    if (interaction.isStringSelectMenu()) {
      const id = interaction.customId;
      if (/^sale_(employee|group|receiver)/.test(id))
        return await handleSaleSelect(ctx, interaction);
      if (id.startsWith('choice_remove:')) return await handleChoiceRemove(ctx, interaction);
      if (id.startsWith('tdraft:')) return await handleDraftSelect(ctx, interaction);
      return;
    }
    if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      if (id.startsWith('sale_')) return await handleSaleModal(ctx, interaction);
      if (id.startsWith('choice_add:')) return await handleChoiceModal(ctx, interaction);
      if (id.startsWith('machine_')) return await handleMachineModal(ctx, interaction);
      if (id.startsWith('tombola_')) return await handleTombolaModal(ctx, interaction);
      if (id.startsWith('tdraft:')) return await handleDraftModal(ctx, interaction);
    }
  } catch (error) {
    ctx.warn('Discord interaction failed.', { error: String(error) });
    if (interaction.isRepliable()) {
      const content = '❌ Une erreur est survenue. Réessaie dans un instant.';
      if (interaction.deferred || interaction.replied) {
        await interaction
          .followUp({ content, flags: MessageFlags.Ephemeral })
          .catch(() => undefined);
      } else {
        await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
      }
    }
  }
}

/** Installer un panneau : réservé à qui peut gérer le serveur. */
async function installPanel(ctx: PanelContext, interaction: ChatInputCommandInteraction) {
  const config = ctx.settings.config;
  if (interaction.commandName === 'installer_panneaux') {
    await interaction.reply({
      content:
        'ℹ️ Utilise maintenant `/installer_sales`, `/installer_machines` ou `/installer_tombola` pour installer chaque panneau séparément.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.editReply('❌ Tu n’as pas la permission d’installer un panneau.');
    return;
  }
  let channelId: string | null;
  let payload;
  if (interaction.commandName === 'installer_sales') {
    const chosen = interaction.options.getChannel('salon')?.id ?? null;
    channelId =
      chosen ??
      (interaction.channelId && config.salesChannelIds.includes(interaction.channelId)
        ? interaction.channelId
        : (config.salesChannelIds[0] ?? null));
    if (!channelId || !config.salesChannelIds.includes(channelId)) {
      await interaction.editReply('❌ Choisis un des salons Sales réglés sur le site.');
      return;
    }
    payload = salesPanelMessage();
  } else if (interaction.commandName === 'installer_machines') {
    channelId = config.machinesChannelId;
    payload = machinesPanelMessage();
  } else if (interaction.commandName === 'installer_tombola') {
    channelId = config.tombolaPanelChannelId;
    payload = tombolaPanelMessage();
  } else {
    return;
  }
  const channel = channelId ? await ctx.client.channels.fetch(channelId).catch(() => null) : null;
  if (!channel?.isSendable()) {
    await interaction.editReply('❌ Salon introuvable : règle-le sur le site.');
    return;
  }
  await channel.send(payload);
  await interaction.editReply(`✅ Panneau installé dans <#${channelId}>.`);
}
