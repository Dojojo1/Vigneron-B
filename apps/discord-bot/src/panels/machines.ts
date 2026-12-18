import type { MachineRanking, MachineView } from '@heritage/contracts';
import {
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Embed,
  type ModalSubmitInteraction,
} from 'discord.js';

import {
  button,
  modal,
  privately,
  roleNamed,
  row,
  runAction,
  temporary,
  type PanelContext,
} from './context.js';
import { addDays, brusselsClock, machineTime, money, shortDay } from './format.js';

/** Part rendue d'un lot : 80 % du montant lancé. */
export const collect = (amount: number) => Math.trunc(amount * 0.8);
export const MACHINE_DURATION_TEXT = '4h45';

export function machineStatus(recovered: boolean) {
  return recovered ? '🟢 **RÉCUPÉRÉE**' : '🔴 **NON RÉCUPÉRÉE**';
}

export function relaunchRow(id: number | string) {
  return row(
    button(`machine_relaunch_cancelled:${id}`, 'Lancer une machine', ButtonStyle.Primary, '⚙️'),
  );
}

export function recoveredRow(id: number | string, recovered: boolean) {
  return row(
    button(
      `machine_recovered:${id}`,
      recovered ? 'Récupérée' : 'Non récupérée',
      recovered ? ButtonStyle.Success : ButtonStyle.Danger,
      recovered ? '🟢' : '🔴',
    ),
    button(`machine_recovered_launch:${id}`, 'Lancer une machine', ButtonStyle.Primary, '⚙️'),
  );
}

const CANCELLED = {
  title: '❌ Machine annulée',
  description: 'Cette machine a été annulée. Aucun rappel ne sera envoyé.',
};

/** Carte de lancement d'un lot. */
export function launchCard(machine: MachineView, now = Date.now()) {
  const embed = new EmbedBuilder().setTitle('⚙️ MACHINE LANCÉE').addFields(
    {
      name: '👤 Lancée par',
      value: machine.actorId ? `<@${machine.actorId}>` : machine.launchedBy,
      inline: false,
    },
    { name: '💰 Montant', value: `**${money(machine.amount)}**`, inline: true },
    { name: '🕐 Lancement', value: machineTime(machine.startedAt), inline: false },
    { name: '🏁 Fin prévue', value: machineTime(machine.finishAt), inline: false },
  );
  if (machine.lotLabel) {
    embed.addFields({
      name: '🏷️ Lot',
      value: `${machine.lotLabel} · ${machine.lotYear ?? ''}`,
      inline: false,
    });
  }
  if (machine.recovered || Date.parse(machine.finishAt) <= now) {
    embed.addFields({ name: '📌 Statut', value: machineStatus(machine.recovered), inline: false });
  }
  if (machine.cancelled) {
    embed.setTitle(CANCELLED.title).setDescription(CANCELLED.description);
    return { embeds: [embed], components: [relaunchRow(machine.id)] };
  }
  return {
    embeds: [embed],
    components: [
      row(
        button(
          `machine_launch_again:${machine.id}`,
          'Lancer une machine',
          ButtonStyle.Primary,
          '⚙️',
        ),
        button(`machine_edit_time:${machine.id}`, "Modifier l'heure", ButtonStyle.Secondary, '🕐'),
        button(`machine_cancel:${machine.id}`, 'Annuler la machine', ButtonStyle.Danger, '❌'),
      ),
    ],
  };
}

/** Avis « machine terminée » (`first`) ou rappel toutes les 15 minutes. */
export function noticeMessage(
  machine: Pick<MachineView, 'id' | 'amount'>,
  first: boolean,
  mention: string,
) {
  const embed = new EmbedBuilder()
    .setTitle(first ? '💰 Machine terminée' : '⏰ Rappel • Machine non récupérée')
    .setDescription(
      first
        ? 'Le cycle de blanchiment est terminé.\nLa machine est maintenant **prête à être récupérée**.'
        : "Cette machine attend toujours d'être récupérée.",
    )
    .setFooter({ text: 'Une fois récupérée, cliquez sur le bouton ci-dessous.' });
  if (first) {
    embed.addFields({
      name: '💵 Montant lancé',
      value: `**${money(machine.amount)}**`,
      inline: true,
    });
  }
  embed.addFields(
    { name: '💸 À récupérer', value: `**${money(collect(machine.amount))}**`, inline: true },
    { name: '📌 Statut', value: machineStatus(false), inline: !first },
  );
  return {
    content: `🔔 ${mention} **${first ? 'Une machine est prête !' : 'Rappel machine'}**`,
    embeds: [embed],
    components: [recoveredRow(machine.id, false)],
    allowedMentions: { parse: ['roles' as const] },
  };
}

/** Avis déjà publié, mis à jour (récupéré, remis en attente, annulé) sans changer le reste. */
export function updatedNotice(previous: Embed, machine: MachineView) {
  const embed = EmbedBuilder.from(previous);
  if (machine.cancelled) {
    embed.setTitle(CANCELLED.title).setDescription(CANCELLED.description);
    return { embeds: [embed], components: [relaunchRow(machine.id)] };
  }
  const fields = previous.fields.map((field) =>
    field.name.includes('Statut') ? { ...field, value: machineStatus(machine.recovered) } : field,
  );
  if (!fields.some((field) => field.name.includes('Statut'))) {
    fields.push({ name: '📌 Statut', value: machineStatus(machine.recovered), inline: false });
  }
  embed.setFields(fields);
  return { embeds: [embed], components: [recoveredRow(machine.id, machine.recovered)] };
}

export function rankingMessage(
  ranking: Pick<MachineRanking, 'weekStart' | 'rows'>,
  archived = false,
) {
  const end = addDays(ranking.weekStart, 6);
  const lines = ranking.rows.map(
    (entry, index) => `**${index + 1}. ${entry.name}** — \`${entry.count}\` machine(s)`,
  );
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle(
          `📊 Machines • Semaine du ${shortDay(ranking.weekStart)} au ${shortDay(end, true)}`,
        )
        .setDescription(lines.length ? lines.join('\n') : 'Aucune machine lancée cette semaine.')
        .setFooter({
          text: archived
            ? '📁 Classement archivé • Résultats définitifs'
            : '🔄 Classement en cours • Mise à jour automatique',
        }),
    ],
  };
}

export function machinesPanelMessage() {
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle('💰 Gestion des Machines')
        .setDescription(
          'Clique sur **Machine lancée** pour enregistrer un blanchiment.\nMontant vide : **1 000 000 $**\nMaximum : **1 000 000 $**\nRappel automatique : **4 h 45 après le lancement**.',
        ),
    ],
    components: [
      row(
        button('machines:reset_week', 'Reset semaine', ButtonStyle.Danger, '🔄'),
        button('machines:reset_counter', 'Reset compteur', ButtonStyle.Secondary, '0️⃣'),
        button('machines:reset_reminders', 'Reset rappels', ButtonStyle.Danger, '🧹'),
        button('machines:test_reminder', 'Tester le rappel', ButtonStyle.Secondary, '🔔'),
        button('panel:machine_started', 'Machine lancée', ButtonStyle.Success, '⚙️'),
      ),
      row(
        button('machines:add_employee', 'Ajouter une personne', ButtonStyle.Secondary, '👤'),
        button('machines:delete_employee', 'Supprimer une personne', ButtonStyle.Danger),
      ),
    ],
  };
}

/** Lot d'un message : par numéro du bouton, ou par le message (anciens messages compris). */
async function machineOf(ctx: PanelContext, interaction: ButtonInteraction) {
  const id = interaction.customId.split(':')[1];
  const byMessage = interaction.message?.id;
  const view = await ctx.api
    .view({
      kind: 'machine',
      ...(byMessage ? { messageId: byMessage } : {}),
    })
    .catch(() => null);
  if (view?.machine) return view.machine;
  if (id && /^\d{1,9}$/.test(id)) {
    return (await ctx.api.view({ kind: 'machine', id }).catch(() => null))?.machine ?? null;
  }
  return null;
}

/** Avant un lancement : si le lot précédent n'est pas récupéré, demander d'abord. */
export async function launchFlow(ctx: PanelContext, interaction: ButtonInteraction) {
  const pending = (await ctx.api.view({ kind: 'machine-pending' }).catch(() => null))?.machine;
  if (!pending) {
    await interaction.showModal(
      modal('machine_launch_form', 'Lancer une machine', [
        {
          id: 'amount',
          label: 'Montant',
          placeholder: 'Vide = 1 000 000 $ • Maximum 1 000 000 $',
          required: false,
          max: 20,
        },
      ]),
    );
    return;
  }
  await interaction.reply({
    content:
      '⚠️ **La machine précédente est encore marquée NON RÉCUPÉRÉE.**\n' +
      `💸 Montant lancé : **${money(pending.amount)}**\n\n` +
      '**La machine a-t-elle bien été récupérée ?**\n' +
      '• **Oui** : elle passe en récupérée, ses rappels s’arrêtent et tu peux lancer la suivante.\n' +
      '• **Non** : le nouveau lancement est annulé.',
    components: [
      row(
        button(`machine_prev_yes:${pending.id}`, 'Oui, récupérée', ButtonStyle.Success, '🟢'),
        button('machine_prev_no', 'Non', ButtonStyle.Danger, '🔴'),
      ),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleMachineButton(ctx: PanelContext, interaction: ButtonInteraction) {
  const [prefix, id] = interaction.customId.split(':');
  if (interaction.customId.startsWith('machine_recovered:test-')) {
    await privately(interaction, '🧪 Ceci est un test du rappel : aucune machine à récupérer.');
    return;
  }
  switch (prefix) {
    case 'machine_launch_again':
    case 'machine_recovered_launch':
    case 'machine_relaunch_cancelled':
      await launchFlow(ctx, interaction);
      return;
    case 'machine_prev_no':
      await interaction.update({
        content:
          '❌ **Nouveau lancement annulé.**\nLa machine précédente reste marquée **NON RÉCUPÉRÉE** et les rappels continuent.',
        components: [],
      });
      return;
    case 'machine_prev_yes': {
      await interaction.deferUpdate();
      const result = await runAction(ctx, interaction, 'machines', 'recover', id ?? null);
      if (result.ok) {
        await temporary(
          interaction,
          '🟢 Machine précédente récupérée. Tu peux lancer la suivante.',
          [relaunchRow(id ?? '0')],
        );
      } else {
        await interaction.editReply({
          content: `❌ Impossible de récupérer la machine : \`${result.error}\``,
          components: [],
        });
      }
      return;
    }
  }
  const machine = await machineOf(ctx, interaction);
  if (!machine) {
    await privately(interaction, '❌ Machine introuvable.');
    return;
  }
  const record = String(machine.id);
  switch (prefix) {
    case 'machine_edit_time':
      await interaction.showModal(
        modal(`machine_time_form:${record}`, "Modifier l'heure de lancement", [
          {
            id: 'time',
            label: 'Nouvelle heure (Belgique)',
            placeholder: 'HH:MM - exemple : 21:35',
            max: 5,
          },
        ]),
      );
      return;
    case 'machine_cancel': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await runAction(ctx, interaction, 'machines', 'cancel-machine', record);
      if (result.ok)
        await temporary(interaction, '✅ Machine annulée. Aucun rappel ne sera envoyé.');
      else await interaction.editReply(`❌ Impossible d'annuler la machine : \`${result.error}\``);
      return;
    }
    case 'machine_recovered': {
      await interaction.deferUpdate();
      const action = machine.recovered ? 'unrecover' : 'recover';
      const result = await runAction(ctx, interaction, 'machines', action, record);
      if (!result.ok) {
        await interaction.followUp({
          content: `❌ Impossible de modifier cette machine : \`${result.error}\``,
          flags: MessageFlags.Ephemeral,
        });
      }
    }
  }
}

export async function handleMachineModal(ctx: PanelContext, interaction: ModalSubmitInteraction) {
  const [prefix, id] = interaction.customId.split(':');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (prefix === 'machine_launch_form') {
    const amount = interaction.fields.getTextInputValue('amount').trim();
    const result = await runAction(ctx, interaction, 'machines', 'add-machine', null, { amount });
    if (!result.ok) {
      await interaction.editReply(`❌ Impossible de lancer la machine : \`${result.error}\``);
      return;
    }
    const machine = result.record
      ? (await ctx.api.view({ kind: 'machine', id: result.record }).catch(() => null))?.machine
      : null;
    await temporary(
      interaction,
      machine
        ? `✅ Machine lancée. Fin prévue à **${brusselsClock(machine.finishAt)}**.`
        : '✅ Machine lancée.',
    );
    return;
  }
  if (prefix === 'machine_time_form') {
    const result = await runAction(ctx, interaction, 'machines', 'edit-machine-time', id ?? null, {
      launchTime: interaction.fields.getTextInputValue('time').trim(),
    });
    if (result.ok) await temporary(interaction, '✅ Heure corrigée, carte et rappel actualisés.');
    else await interaction.editReply(`❌ Impossible de corriger l'heure : \`${result.error}\``);
  }
}

/** Boutons du panneau Machines (hors liste des personnes). */
export async function handleMachinesPanel(ctx: PanelContext, interaction: ButtonInteraction) {
  switch (interaction.customId) {
    case 'panel:machine_started':
      await launchFlow(ctx, interaction);
      return;
    case 'machines:reset_week':
      await interaction.reply({
        content:
          '⚠️ **Confirmer le reset de la semaine Machines ?**\nLe classement hebdomadaire Discord repart de zéro dans un nouveau message. Les lots, le suivi et les rappels sont conservés.',
        components: [
          row(
            button('machines:confirm_reset_week', 'Confirmer le reset', ButtonStyle.Danger, '✅'),
            button('machines:cancel_reset', 'Annuler', ButtonStyle.Secondary, '❌'),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    case 'machines:reset_counter':
      await interaction.reply({
        content:
          '⚠️ **Remettre à 0 le nombre de machines lancées cette semaine ?**\nCela ne touche **ni au suivi, ni aux machines en cours, ni aux rappels**.',
        components: [
          row(
            button('machines:confirm_reset_counter', 'Oui, remettre à 0', ButtonStyle.Danger, '✅'),
            button('machines:cancel_reset_counter', 'Annuler', ButtonStyle.Secondary, '❌'),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    case 'machines:cancel_reset':
      await interaction.update({ content: '❌ Reset annulé.', components: [] });
      return;
    case 'machines:cancel_reset_counter':
      await interaction.update({ content: '❌ Reset compteur annulé.', components: [] });
      return;
    case 'machines:confirm_reset_week':
    case 'machines:confirm_reset_counter': {
      await interaction.deferUpdate();
      const result = await runAction(ctx, interaction, 'machines', 'reset-counter', null);
      if (result.ok && interaction.customId === 'machines:confirm_reset_week') {
        await ctx.newRanking().catch(() => undefined);
      }
      if (result.ok)
        await temporary(
          interaction,
          interaction.customId === 'machines:confirm_reset_week'
            ? '✅ Reset effectué. Un nouveau classement de la semaine est publié.'
            : '✅ Compteur hebdomadaire Machines remis à **0**.',
        );
      else
        await interaction.editReply({
          content: `❌ Impossible d'effectuer le reset : \`${result.error}\``,
          components: [],
        });
      return;
    }
    case 'machines:reset_reminders': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await runAction(ctx, interaction, 'machines', 'mute-reminders', null);
      if (result.ok)
        await temporary(
          interaction,
          "🧹 **Rappels désactivés.**\n✅ L'historique des machines (dont les récupérations) est conservé pour le suivi des sales. Les opérations n'ont pas été modifiées.",
        );
      else await interaction.editReply(`❌ ${result.error}`);
      return;
    }
    case 'machines:test_reminder': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const channelId = ctx.settings.config.machineReminderChannelId;
      const role = await roleNamed(ctx, ctx.settings.config.machineReminderRoleName);
      const channel = channelId
        ? await ctx.client.channels.fetch(channelId).catch(() => null)
        : null;
      if (!role) {
        await interaction.editReply(
          `❌ Rôle **${ctx.settings.config.machineReminderRoleName}** introuvable.`,
        );
        return;
      }
      if (!channel?.isSendable()) {
        await interaction.editReply('❌ Salon des rappels introuvable : règle-le sur le site.');
        return;
      }
      await channel.send({
        content: `🔔 ${role.toString()} **Machine terminée !**\n⏱️ Les **${MACHINE_DURATION_TEXT}** sont écoulées. La machine peut être récupérée.\n🧪 *Ceci est un test du rappel.*`,
        components: [recoveredRow(`test-${Date.now()}`, false)],
        allowedMentions: { parse: ['roles'] },
      });
      await interaction.deleteReply().catch(() => undefined);
    }
  }
}
