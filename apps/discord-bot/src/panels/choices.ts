import {
  ActionRowBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';

import { modal, privately, runAction, temporary, type PanelContext } from './context.js';
import { startAddSale } from './sales.js';

/**
 * Boutons du panneau Sales, et liste des personnes et groupes (commune aux panneaux Sales et
 * Machines, et au site).
 */

export async function handleSalesPanel(ctx: PanelContext, interaction: ButtonInteraction) {
  switch (interaction.customId) {
    case 'panel:add_sale':
      await startAddSale(ctx, interaction);
      return;
    case 'panel:reset_week': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await runAction(ctx, interaction, 'sales', 'confirm-sales-reset', null);
      if (result.ok)
        await temporary(
          interaction,
          `✅ Reset effectué : les dossiers de la semaine sont archivés dans **${result.record ?? 'l’archive'}**.`,
        );
      else await interaction.editReply(`❌ Impossible de reset la semaine : \`${result.error}\``);
      return;
    }
    case 'panel:add_employee':
    case 'machines:add_employee':
      await openChoiceForm(interaction, 'employee');
      return;
    case 'panel:add_group':
      await openChoiceForm(interaction, 'group');
      return;
    case 'panel:delete_employee':
    case 'machines:delete_employee':
      await openDeleteMenu(
        ctx,
        interaction,
        'employee',
        interaction.customId.startsWith('machines'),
      );
      return;
    case 'panel:delete_group':
      await openDeleteMenu(ctx, interaction, 'group', false);
  }
}

async function openChoiceForm(interaction: ButtonInteraction, kind: 'employee' | 'group') {
  const employee = kind === 'employee';
  await interaction.showModal(
    modal(`choice_add:${kind}`, employee ? 'Ajouter une personne' : 'Ajouter un groupe', [
      {
        id: 'name',
        label: employee ? 'Nom de la personne' : 'Nom du groupe',
        max: employee ? 70 : 100,
      },
      ...(employee ? [{ id: 'gameId', label: 'ID du joueur', max: 20 }] : []),
    ]),
  );
}

async function openDeleteMenu(
  ctx: PanelContext,
  interaction: ButtonInteraction,
  kind: 'employee' | 'group',
  fromMachines: boolean,
) {
  const names =
    kind === 'employee'
      ? ctx.settings.choices.employees.map((employee) => employee.label)
      : ctx.settings.choices.groups;
  if (!names.length) {
    await privately(interaction, 'ℹ️ La liste est déjà vide.');
    return;
  }
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`choice_remove:${kind}`)
    .setPlaceholder(
      kind === 'employee' ? 'Choisir la personne à supprimer' : 'Choisir le groupe à supprimer',
    )
    .addOptions(names.slice(0, 25).map((name, index) => ({ label: name, value: String(index) })));
  await interaction.reply({
    content: fromMachines
      ? 'Choisis la personne à supprimer de la liste commune aux panneaux Sale et Machines. Les anciennes fiches sont conservées.'
      : "Sélectionne l'élément à supprimer des prochains menus. Les anciennes fiches sont conservées.",
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleChoiceModal(ctx: PanelContext, interaction: ModalSubmitInteraction) {
  const kind = interaction.customId.split(':')[1] === 'employee' ? 'employee' : 'group';
  const name = interaction.fields.getTextInputValue('name').trim();
  const gameId = kind === 'employee' ? interaction.fields.getTextInputValue('gameId').trim() : '';
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await runAction(ctx, interaction, 'sales', 'add-choice', null, {
    kind,
    name,
    ...(kind === 'employee' ? { gameId } : {}),
  });
  if (result.ok)
    await temporary(
      interaction,
      `✅ **${name}** ajouté${kind === 'employee' ? 'e' : ''}. Disponible dans les prochains menus.`,
    );
  else await interaction.editReply(`❌ ${result.error}`);
}

export async function handleChoiceRemove(
  ctx: PanelContext,
  interaction: StringSelectMenuInteraction,
) {
  const kind = interaction.customId.split(':')[1] === 'employee' ? 'employee' : 'group';
  const names =
    kind === 'employee'
      ? ctx.settings.choices.employees.map((employee) => employee.label)
      : ctx.settings.choices.groups;
  const name = names[Number(interaction.values[0])];
  if (name === undefined) {
    await interaction.update({ content: 'ℹ️ Cet élément a déjà été supprimé.', components: [] });
    return;
  }
  await interaction.deferUpdate();
  const result = await runAction(ctx, interaction, 'sales', 'remove-choice', null, { kind, name });
  if (!result.ok) {
    await interaction.editReply({ content: `❌ ${result.error}`, components: [] });
    return;
  }
  await temporary(
    interaction,
    result.duplicate
      ? 'ℹ️ Cet élément a déjà été supprimé.'
      : `✅ **${name}** supprimé des choix. Les anciennes fiches sont conservées.`,
  );
}
