import type { SaleChoices, SaleView } from '@heritage/contracts';
import {
  ActionRowBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type Embed,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';

import {
  button,
  closeReply,
  modal,
  privately,
  row,
  runAction,
  temporary,
  type PanelContext,
} from './context.js';
import { money } from './format.js';

/** Champs de la fiche, mêmes libellés que le bot actuel. */
export const SALE_FIELDS = {
  employee: '👤 Employé',
  giver: '🪪 Joueur qui donne',
  group: '🏴 Groupe',
  amount: '💰 Somme à blanchir',
  received: '📅 Date reçu',
  status: '📌 Statut',
  progress: '📊 Progression du blanchiment',
  done: '💰 Montant blanchi',
  left: '📦 Reste à blanchir',
  receiver: '📦 Joueur qui récupère',
  returned: '📅 Date rendu',
  cancelledBy: '🗑️ Annulé par',
} as const;

export function saleStatus(sale: SaleView) {
  if (sale.status === 'cancelled') return '❌ **ANNULÉ**';
  if (sale.status === 'finished') return '🟢 **TERMINÉ**';
  if (sale.amount > 0 && sale.treated >= sale.amount) return '🔴 **EN ATTENTE DE RÉCUPÉRATION**';
  return sale.manualStatus === 'progress' ? '🔵 **EN COURS**' : '🟡 **EN ATTENTE**';
}

/** Barre de 10 cases ; au-delà de 100 %, le rouge remplace le vert (surplus à reporter). */
export function progressBar(treated: number, amount: number) {
  const done = Math.max(0, Math.trunc(treated));
  const surplus = amount > 0 ? Math.max(0, done - amount) : 0;
  const percent = amount > 0 ? Math.min(100, Math.floor((100 * done) / amount)) : 0;
  let bar: string;
  if (surplus) {
    const red = Math.min(10, Math.ceil((10 * surplus) / amount));
    bar = '🟩'.repeat(10 - red) + '🟥'.repeat(red);
  } else {
    const filled = Math.min(10, Math.floor(percent / 10));
    bar = '🟩'.repeat(filled) + '⬜'.repeat(10 - filled);
  }
  let text = `${bar} **${percent} %**`;
  if (surplus) text += `\n🔴 Surplus à reporter : **${money(surplus)}**`;
  return text;
}

/** Fiche Discord d'un dossier. `previous` garde « Annulé par » d'une fiche déjà publiée. */
export function saleMessage(sale: SaleView, previous?: Embed | null, cancelledBy?: string) {
  const embed = new EmbedBuilder()
    .setTitle(`📋 SALE • Dossier ${sale.number}`)
    .addFields(
      { name: SALE_FIELDS.employee, value: sale.employee || '—', inline: true },
      { name: SALE_FIELDS.giver, value: sale.giver || '—', inline: true },
      { name: SALE_FIELDS.group, value: sale.group || '—', inline: true },
      { name: SALE_FIELDS.amount, value: `**${money(sale.amount)}**`, inline: true },
      { name: SALE_FIELDS.received, value: sale.receivedDate || '—', inline: true },
      { name: SALE_FIELDS.status, value: saleStatus(sale), inline: false },
    );
  if (sale.status !== 'cancelled') {
    embed.addFields(
      { name: SALE_FIELDS.progress, value: progressBar(sale.treated, sale.amount), inline: false },
      {
        name: SALE_FIELDS.done,
        value: `**${money(Math.min(sale.treated, Math.max(0, sale.amount)))}**`,
        inline: true,
      },
      {
        name: SALE_FIELDS.left,
        value: `**${money(Math.max(0, sale.amount - sale.treated))}**`,
        inline: true,
      },
    );
  }
  if (sale.status === 'finished') {
    embed.addFields(
      { name: SALE_FIELDS.receiver, value: sale.receiverId ?? sale.receiver ?? '—', inline: true },
      { name: SALE_FIELDS.returned, value: sale.returnedDate || '—', inline: true },
    );
  }
  if (sale.status === 'cancelled') {
    const by =
      cancelledBy ??
      previous?.fields.find((field) => field.name === SALE_FIELDS.cancelledBy)?.value;
    if (by) embed.addFields({ name: SALE_FIELDS.cancelledBy, value: by, inline: false });
  }
  const disabled = sale.status === 'cancelled' || sale.expired;
  const n = sale.id;
  return {
    embeds: [embed],
    components: [
      row(
        button(`sale_waiting:${n}`, 'En attente', ButtonStyle.Secondary, '🟡', disabled),
        button(`sale_progress:${n}`, 'En cours', ButtonStyle.Primary, '🔵', disabled),
        button(`sale_finished:${n}`, 'Terminé', ButtonStyle.Success, '🟢', disabled),
        button(`sale_add_new:${n}`, 'Ajouter du sale', ButtonStyle.Secondary, '➕', disabled),
      ),
      row(
        button(`sale_edit:${n}`, 'Modifier', ButtonStyle.Secondary, '✏️', disabled),
        button(`sale_cancel:${n}`, 'Annuler', ButtonStyle.Danger, '❌', disabled),
      ),
    ],
  };
}

export function salesPanelMessage() {
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle('📋 Gestion du sale')
        .setDescription('Clique sur le bouton ci-dessous pour enregistrer du sale.'),
    ],
    components: [
      row(
        button('panel:add_employee', 'Ajouter une personne', ButtonStyle.Secondary, '👤'),
        button('panel:add_group', 'Ajouter un groupe', ButtonStyle.Secondary, '🏴'),
        button('panel:reset_week', 'Reset semaine', ButtonStyle.Danger, '🔄'),
        button('panel:add_sale', 'Ajouter du sale', ButtonStyle.Primary, '➕'),
      ),
      row(
        button('panel:delete_employee', 'Supprimer une personne', ButtonStyle.Danger),
        button('panel:delete_group', 'Supprimer un groupe', ButtonStyle.Danger),
      ),
    ],
  };
}

function select(
  customId: string,
  placeholder: string,
  options: { label: string; value: string; description?: string }[],
) {
  const menu = new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder);
  if (options.length) menu.addOptions(options.slice(0, 25));
  else menu.addOptions({ label: 'Aucune personne disponible', value: 'empty' }).setDisabled(true);
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

const employeeOptions = (choices: SaleChoices) =>
  choices.employees.map((employee) => ({
    label: employee.label,
    value: employee.gameId,
    description: `ID : ${employee.gameId}`,
  }));

/** Dossier d'un message (nouveau ou ancien) : le numéro du bouton ne sert pas, le message suffit. */
async function saleOf(ctx: PanelContext, interaction: ButtonInteraction | ModalSubmitInteraction) {
  const messageId = interaction.message?.id;
  if (!messageId) return null;
  return (await ctx.api.view({ kind: 'sale', messageId }).catch(() => null))?.sale ?? null;
}

async function saleById(ctx: PanelContext, id: string) {
  return (await ctx.api.view({ kind: 'sale', id }).catch(() => null))?.sale ?? null;
}

/** Fiche annulée ou de plus d'un an : boutons inactifs, message conservé. */
async function inactive(interaction: ButtonInteraction, sale: SaleView) {
  if (sale.status === 'cancelled') {
    await privately(
      interaction,
      "❌ Ce sale a été annulé : la fiche est conservée pour l'historique.",
    );
    return true;
  }
  if (sale.expired) {
    await privately(
      interaction,
      '⏳ Cette fiche a plus de 365 jours : ses boutons ont expiré. Le message et les données du suivi sont conservés.',
    );
    return true;
  }
  return false;
}

/** Ouvre le choix de l'employé (panneau ou bouton « Ajouter du sale » d'une fiche). */
export async function startAddSale(ctx: PanelContext, interaction: ButtonInteraction) {
  await interaction.reply({
    content: "👤 **Choisis l'employé :**",
    components: [
      select('sale_employee', "Choisir l'employé", employeeOptions(ctx.settings.choices)),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleSaleButton(ctx: PanelContext, interaction: ButtonInteraction) {
  const [prefix] = interaction.customId.split(':');
  if (prefix === 'sale_reset_week') {
    await privately(
      interaction,
      'ℹ️ Le Reset semaine se fait uniquement depuis le panneau Gestion du sale.',
    );
    return;
  }
  const sale = await saleOf(ctx, interaction);
  if (!sale) {
    ctx.warn('Sale card not found.', {
      messageId: interaction.message?.id,
      channelId: interaction.channelId,
      button: interaction.customId,
    });
    await privately(interaction, '❌ Fiche Discord introuvable.');
    return;
  }
  if (await inactive(interaction, sale)) return;
  const id = String(sale.id);
  switch (prefix) {
    case 'sale_waiting':
    case 'sale_progress': {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const action = prefix === 'sale_waiting' ? 'sale-waiting' : 'sale-progress';
      const result = await runAction(ctx, interaction, 'sales', action, id);
      if (result.ok) await closeReply(interaction);
      else
        await interaction.editReply(
          `❌ Impossible de mettre à jour le statut : \`${result.error}\``,
        );
      return;
    }
    case 'sale_finished':
      await interaction.reply({
        content: '📦 **Qui récupère le sale ?**',
        components: [
          select(
            `sale_receiver:${id}`,
            'Choisir le joueur qui récupère',
            employeeOptions(ctx.settings.choices),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    case 'sale_add_new':
      await startAddSale(ctx, interaction);
      return;
    case 'sale_edit':
      await interaction.showModal(
        modal(`sale_edit_form:${id}`, 'Modifier le sale', [
          {
            id: 'employee',
            label: 'Employé (nom ou ID)',
            placeholder: ctx.settings.choices.employees
              .map((e) => e.label.replace(/ \d+$/, ''))
              .join(', '),
            value: sale.employee,
          },
          {
            id: 'group',
            label: 'Groupe',
            placeholder: ctx.settings.choices.groups.join(' / '),
            value: sale.group,
          },
          { id: 'giver', label: 'ID du joueur qui donne', value: sale.giver, max: 20 },
          {
            id: 'received',
            label: 'Date reçue',
            placeholder: 'JJ/MM ou JJ/MM/AAAA',
            value: sale.receivedDate,
            max: 10,
          },
          { id: 'amount', label: 'Somme à blanchir', value: String(sale.amount), max: 20 },
        ]),
      );
      return;
    case 'sale_cancel':
      await interaction.reply({
        content:
          "⚠️ **Confirmer l'annulation ?**\nToutes les données de ce sale seront effacées du suivi. La fiche Discord restera visible, mais ne pourra plus être modifiée.",
        components: [
          row(
            button(`sale_cancel_yes:${id}`, 'Oui, annuler ce sale', ButtonStyle.Danger, '❌'),
            button('sale_cancel_no', 'Non, conserver', ButtonStyle.Secondary, '↩️'),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
  }
}

/** Confirmation privée de l'annulation. */
export async function handleSaleCancelConfirm(ctx: PanelContext, interaction: ButtonInteraction) {
  if (interaction.customId === 'sale_cancel_no') {
    await interaction.update({
      content: '↩️ Annulation abandonnée. Le sale n’a pas été modifié.',
      components: [],
    });
    return;
  }
  const id = interaction.customId.split(':')[1] ?? '';
  await interaction.deferUpdate();
  const result = await runAction(ctx, interaction, 'sales', 'cancel-sale', id);
  if (result.ok) {
    await temporary(
      interaction,
      '✅ Sale annulé. Les données de cette opération ont été effacées dans le suivi. La fiche Discord reste visible.',
    );
  } else {
    await interaction.editReply({
      content: `❌ Annulation impossible : \`${result.error}\``,
      components: [],
    });
  }
}

export async function handleSaleSelect(
  ctx: PanelContext,
  interaction: StringSelectMenuInteraction,
) {
  const [prefix, a] = interaction.customId.split(':');
  const value = interaction.values[0] ?? '';
  const choices = ctx.settings.choices;
  const employee = choices.employees.find((item) => item.gameId === value);
  if (prefix === 'sale_employee') {
    if (!employee) {
      await privately(interaction, '⚠️ Cette personne a été supprimée. Rouvre le menu.');
      return;
    }
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`sale_group:${employee.gameId}`)
      .setPlaceholder('Choisir le groupe');
    if (choices.groups.length) {
      menu.addOptions(
        choices.groups.map((group, index) => ({ label: group, value: String(index) })),
      );
    } else {
      menu.addOptions({ label: 'Aucun groupe disponible', value: 'empty' }).setDisabled(true);
    }
    await interaction.update({
      content: `👤 Employé : **${employee.label}** • ID : **${employee.gameId}**\n🏴 Choisis maintenant le groupe :`,
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
    });
    return;
  }
  if (prefix === 'sale_group') {
    const who = choices.employees.find((item) => item.gameId === a);
    const group = choices.groups[Number(value)];
    if (!who || group === undefined) {
      await privately(
        interaction,
        '⚠️ Cette personne ou ce groupe a été supprimé. Rouvre le menu.',
      );
      return;
    }
    await interaction.showModal(
      modal(`sale_amount_form:${who.gameId}:${value}`, 'Informations du sale', [
        {
          id: 'received',
          label: 'Date reçu',
          placeholder: "Vide = aujourd'hui, sinon JJ/MM ou JJ/MM/AAAA",
          required: false,
          max: 10,
        },
        {
          id: 'amount',
          label: 'Somme à blanchir',
          placeholder: 'Vide = 5 000 000 $',
          required: false,
          max: 20,
        },
      ]),
    );
    return;
  }
  if (prefix === 'sale_receiver') {
    if (!employee) {
      await privately(interaction, '⚠️ Cette personne a été supprimée. Rouvre le menu.');
      return;
    }
    await interaction.showModal(
      modal(`sale_finish_form:${a}:${employee.gameId}`, 'Terminer le sale', [
        {
          id: 'returned',
          label: 'Date rendu',
          placeholder: "Vide = aujourd'hui, sinon JJ/MM ou JJ/MM/AAAA",
          required: false,
          max: 10,
        },
      ]),
    );
  }
}

/** « Tom », « tom kerrigan », « 229991 » → libellé de la liste. */
export function findEmployee(choices: SaleChoices, raw: string) {
  const wanted = raw.trim().toLocaleLowerCase('fr');
  return (
    choices.employees.find(
      (employee) =>
        employee.gameId === wanted ||
        employee.label.toLocaleLowerCase('fr') === wanted ||
        employee.label.replace(/ \d+$/, '').toLocaleLowerCase('fr') === wanted,
    ) ??
    choices.employees.find((employee) =>
      employee.label.toLocaleLowerCase('fr').startsWith(wanted),
    ) ??
    null
  );
}

export async function handleSaleModal(ctx: PanelContext, interaction: ModalSubmitInteraction) {
  const [prefix, a, b] = interaction.customId.split(':');
  const field = (name: string) => interaction.fields.getTextInputValue(name).trim();
  const choices = ctx.settings.choices;
  if (prefix === 'sale_amount_form') {
    const employee = choices.employees.find((item) => item.gameId === a);
    const group = choices.groups[Number(b)];
    if (!employee || group === undefined) {
      await privately(
        interaction,
        '⚠️ Cette personne ou ce groupe a été supprimé. Rouvre le menu.',
      );
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await runAction(ctx, interaction, 'sales', 'add-sale', null, {
      employee: employee.label,
      giver: employee.gameId,
      group,
      receivedDate: field('received'),
      amount: field('amount'),
    });
    if (result.ok) await closeReply(interaction);
    else await interaction.editReply(`❌ Impossible d'ajouter du sale : \`${result.error}\``);
    return;
  }
  if (prefix === 'sale_finish_form') {
    const receiver = choices.employees.find((item) => item.gameId === b);
    if (!receiver) {
      await privately(interaction, '❌ Cette personne a été supprimée. Rouvre le menu.');
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await runAction(ctx, interaction, 'sales', 'finish-sale', a ?? null, {
      receiver: receiver.label,
      returnedDate: field('returned'),
    });
    if (result.ok) await closeReply(interaction);
    else await interaction.editReply(`❌ Impossible de terminer le sale : \`${result.error}\``);
    return;
  }
  if (prefix === 'sale_edit_form') {
    const sale = await saleById(ctx, a ?? '');
    if (!sale) {
      await privately(interaction, '❌ Fiche Discord introuvable.');
      return;
    }
    const employee = findEmployee(choices, field('employee'));
    if (!employee && field('employee') !== sale.employee) {
      await privately(interaction, '❌ Personne inconnue. Utilise un nom ou un ID de la liste.');
      return;
    }
    let giver = field('giver');
    // L'employé change et l'ID du donneur n'a pas été touché : il suit le nouvel employé.
    if (employee && employee.label !== sale.employee && giver === sale.giver)
      giver = employee.gameId;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await runAction(ctx, interaction, 'sales', 'sale-detail', String(sale.id), {
      employee: employee?.label ?? sale.employee,
      group: field('group'),
      giver,
      receivedDate: field('received'),
      amount: field('amount'),
    });
    if (result.ok) await temporary(interaction, '✅ Sale corrigé sur Discord et dans le suivi.');
    else
      await interaction.editReply(
        `❌ Modification impossible : \`${result.error}\`. Vérifie la fiche avant de réessayer.`,
      );
  }
}

/** Fiche du dossier à publier : `cancelledBy` vient de la demande qui l'a annulé. */
export const renderSale = saleMessage;
