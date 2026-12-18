import type { TombolaView } from '@heritage/contracts';
import {
  ActionRowBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';

import { button, modal, privately, row, runAction, type PanelContext } from './context.js';
import { addDays, currentMonday, isoWeekNumber, money, shortDay } from './format.js';

type Vehicle = TombolaView['vehicles'][number];
const icon = (vehicle: Pick<Vehicle, 'type'>) => (vehicle.type === 'moto' ? '🏍️' : '🚗');

/** Fiche de la semaine : véhicules, achats, paiements et total (un seul message par semaine). */
export function tombolaMessage(record: TombolaView) {
  const week = isoWeekNumber(record.week);
  const end = addDays(record.week, 6);
  const priced = record.vehicles.filter((vehicle) => vehicle.price !== null);
  const total = priced.reduce((sum, vehicle) => sum + (vehicle.price ?? 0), 0);
  const paid = priced
    .filter((vehicle) => vehicle.paid)
    .reduce((sum, vehicle) => sum + (vehicle.price ?? 0), 0);
  const suffix = priced.length < record.vehicles.length ? ' + prix en attente' : '';
  const lines = record.vehicles.map((vehicle, index) => {
    const price =
      vehicle.price === null ? '🟡 **EN ATTENTE DE PRIX**' : `**${money(vehicle.price)}**`;
    const bought = vehicle.bought ? '🟢 **ACHETÉ**' : '🟠 **À ACHETER**';
    const payment = vehicle.paid ? '🟢 **PAYÉ**' : '🔴 **EN ATTENTE**';
    return `${icon(vehicle)} **Véhicule ${index + 1} : ${vehicle.name}** • ${price} • ${bought}  ${payment}`;
  });
  const id = record.id;
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle(`💰 TOTAL TOMBOLA • 📅 Semaine ${week}`)
        .setDescription(
          `📅 **Semaine du ${shortDay(record.week)} au ${shortDay(end)}**\n\n` +
            `${lines.join('\n')}\n\n` +
            `💰 **Prix global : ${money(total)}${suffix}**\n` +
            `✅ **Déjà payé : ${money(paid)}**\n` +
            `💳 **Reste à payer : ${money(Math.max(0, total - paid))}${suffix}**`,
        ),
    ],
    components: [
      row(
        button(`tombola_buy_v1:${id}`, 'Acheté V1', ButtonStyle.Secondary, '🛒'),
        button(`tombola_buy_v2:${id}`, 'Acheté V2', ButtonStyle.Secondary, '🛒'),
        button(`tombola_pay_v1:${id}`, 'Payé V1', ButtonStyle.Secondary, '💳'),
        button(`tombola_pay_v2:${id}`, 'Payé V2', ButtonStyle.Secondary, '💳'),
      ),
      row(
        button(`tombola_pay_all:${id}`, 'Tout payer', ButtonStyle.Success, '✅'),
        button(`tombola_reset_all:${id}`, 'Tout remettre en attente', ButtonStyle.Danger, '↩️'),
        button(`tombola_edit_prices:${id}`, 'Modifier prix', ButtonStyle.Primary, '✏️'),
      ),
      row(button(`tombola_add_vehicle:${id}`, 'Ajouter un véhicule', ButtonStyle.Primary, '➕')),
    ],
  };
}

/** Ancien message d'un seul véhicule (fiches d'avant le message unique). */
export function tombolaVehicleMessage(record: TombolaView, index: number) {
  const vehicle = record.vehicles[index];
  if (!vehicle) return null;
  const end = addDays(record.week, 6);
  const bought = vehicle.bought ? '🟢 **ACHETÉ**' : '🟠 **À ACHETER**';
  const paid = vehicle.paid ? '🟢 **PAYÉ**' : '🔴 **EN ATTENTE DE PAIEMENT**';
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle(
          `${icon(vehicle)} VÉHICULE ${index + 1} TOMBOLA • 📅 Semaine ${isoWeekNumber(record.week)}`,
        )
        .setDescription(
          `📅 **Semaine du ${shortDay(record.week)} au ${shortDay(end)}**\n\n${icon(vehicle)} **${vehicle.name}**\n💰 Prix : **${money(vehicle.price ?? 0)}**`,
        )
        .addFields(
          { name: '📌 Achat', value: bought, inline: true },
          { name: '💳 Paiement', value: paid, inline: true },
        ),
    ],
    components: [
      row(
        button(`tombola_bought:${record.id}:${index}`, 'Acheté', ButtonStyle.Success, '🟢'),
        button(`tombola_paid:${record.id}:${index}`, 'Payé', ButtonStyle.Success, '🟢'),
        button(`tombola_edit:${record.id}:${index}`, 'Modifier', ButtonStyle.Secondary, '✏️'),
      ),
    ],
  };
}

export function tombolaPanelMessage() {
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle('🎟️ Gestion des véhicules Tombola')
        .setDescription(
          'Clique sur **Ajouter véhicule** pour préparer les véhicules de la semaine.',
        ),
    ],
    components: [row(button('tombola:start', 'Ajouter véhicule', ButtonStyle.Success, '➕'))],
  };
}

/** Fiche d'un message (nouveau ou ancien), sinon par l'identifiant du bouton. */
async function recordOf(ctx: PanelContext, interaction: ButtonInteraction, fallbackId?: string) {
  const byMessage = interaction.message?.id;
  const view = byMessage
    ? await ctx.api.view({ kind: 'tombola', messageId: byMessage }).catch(() => null)
    : null;
  if (view?.tombola) return view.tombola;
  if (!fallbackId) return null;
  return (
    (await ctx.api.view({ kind: 'tombola', id: fallbackId }).catch(() => null))?.tombola ?? null
  );
}

/** Valeurs d'une fiche complète pour l'opération « raffle-record » du site. */
export function recordValues(week: string, vehicles: (Omit<Vehicle, 'bought' | 'paid'> | null)[]) {
  const values: Record<string, string> = { weekDate: shortDay(week, true) };
  vehicles.forEach((vehicle, index) => {
    if (!vehicle) return;
    values[`vehicle${index}`] = vehicle.name;
    values[`type${index}`] = vehicle.type === 'moto' ? 'moto' : 'voiture';
    values[`price${index}`] = vehicle.price === null ? '' : String(vehicle.price);
  });
  return values;
}

async function after(
  ctx: PanelContext,
  interaction: ButtonInteraction | ModalSubmitInteraction,
  result: { ok: boolean; error?: string | undefined },
) {
  if (!result.ok) {
    await interaction.followUp({ content: `❌ ${result.error}`, flags: MessageFlags.Ephemeral });
  }
}

export async function handleTombolaButton(ctx: PanelContext, interaction: ButtonInteraction) {
  const [prefix, rest = ''] = interaction.customId.split(/:(.*)/s);
  const legacy = /^(.*):(\d{1,2})$/.exec(rest);
  const record = await recordOf(ctx, interaction, legacy ? legacy[1] : rest);
  if (!record) {
    await privately(interaction, '❌ Fiche introuvable.');
    return;
  }
  const vehicleAction = (action: string, index: number) =>
    runAction(ctx, interaction, 'tombola', action, `${record.id}|${index}`);
  switch (prefix) {
    case 'tombola_buy_v1':
    case 'tombola_buy_v2':
    case 'tombola_pay_v1':
    case 'tombola_pay_v2': {
      const index = prefix.endsWith('1') ? 0 : 1;
      if (index >= record.vehicles.length) {
        await interaction.deferUpdate();
        return;
      }
      await interaction.deferUpdate();
      await after(
        ctx,
        interaction,
        await vehicleAction(prefix.includes('buy') ? 'vehicle-buy' : 'vehicle-pay', index),
      );
      return;
    }
    case 'tombola_pay_all':
    case 'tombola_reset_all':
      await interaction.deferUpdate();
      await after(
        ctx,
        interaction,
        await runAction(
          ctx,
          interaction,
          'tombola',
          prefix === 'tombola_pay_all' ? 'pay-all' : 'reset-payments',
          record.id,
        ),
      );
      return;
    case 'tombola_edit_prices':
      await interaction.showModal(
        modal(`tombola_prices_form:${record.id}`, 'Modifier les prix Tombola', [
          {
            id: 'p0',
            label: 'Prix Véhicule 1',
            placeholder: 'Vide = en attente',
            required: false,
            max: 15,
            value: priceText(record.vehicles[0]),
          },
          {
            id: 'p1',
            label: 'Prix Véhicule 2',
            placeholder: 'Vide = en attente',
            required: false,
            max: 15,
            value: priceText(record.vehicles[1]),
          },
        ]),
      );
      return;
    case 'tombola_add_vehicle':
      await interaction.showModal(
        modal(`tombola_add_form:${record.id}`, 'Ajouter un véhicule', [
          { id: 'name', label: 'Modèle' },
          { id: 'kind', label: 'Type : voiture ou moto', value: 'voiture', max: 7 },
          { id: 'price', label: 'Prix ($), facultatif', required: false, max: 15 },
        ]),
      );
      return;
    case 'tombola_bought':
    case 'tombola_paid': {
      const index = Number(legacy?.[2] ?? -1);
      await interaction.deferUpdate();
      const result = await vehicleAction(
        prefix === 'tombola_bought' ? 'vehicle-buy' : 'vehicle-pay',
        index,
      );
      if (!result.ok) return after(ctx, interaction, result);
      const fresh = (await ctx.api.view({ kind: 'tombola', id: record.id }).catch(() => null))
        ?.tombola;
      const message = fresh && tombolaVehicleMessage(fresh, index);
      if (message) await interaction.editReply(message);
      return;
    }
    case 'tombola_edit': {
      const index = Number(legacy?.[2] ?? -1);
      const vehicle = record.vehicles[index];
      if (!vehicle) {
        await privately(interaction, '❌ Véhicule introuvable.');
        return;
      }
      await interaction.showModal(
        modal(`tombola_vehicle_form:${record.id}:${index}`, 'Modifier le véhicule', [
          { id: 'name', label: 'Nom du véhicule', value: vehicle.name },
          { id: 'price', label: 'Prix', value: priceText(vehicle), max: 15 },
        ]),
      );
    }
  }
}

const priceText = (vehicle: Vehicle | undefined) =>
  vehicle?.price === null || vehicle?.price === undefined ? '' : String(vehicle.price);

export async function handleTombolaModal(ctx: PanelContext, interaction: ModalSubmitInteraction) {
  const [prefix, rest = ''] = interaction.customId.split(/:(.*)/s);
  const legacy = /^(.*):(\d{1,2})$/.exec(rest);
  const recordId = prefix === 'tombola_vehicle_form' && legacy ? (legacy[1] ?? '') : rest;
  const record = (await ctx.api.view({ kind: 'tombola', id: recordId }).catch(() => null))?.tombola;
  if (!record) {
    await privately(interaction, '❌ Fiche introuvable.');
    return;
  }
  const field = (name: string) => interaction.fields.getTextInputValue(name).trim();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let result;
  if (prefix === 'tombola_add_form') {
    const kind = field('kind').toLocaleLowerCase('fr');
    if (kind !== 'voiture' && kind !== 'moto') {
      await interaction.editReply('❌ Indique un modèle et le type voiture ou moto.');
      return;
    }
    result = await runAction(ctx, interaction, 'tombola', 'add-vehicle', record.id, {
      vehicleName: field('name'),
      vehicleType: kind,
      vehiclePrice: field('price'),
    });
  } else {
    const vehicles: (Omit<Vehicle, 'bought' | 'paid'> | null)[] = record.vehicles.map(
      (vehicle) => ({ ...vehicle }),
    );
    try {
      if (prefix === 'tombola_prices_form') {
        for (const index of [0, 1]) {
          const vehicle = vehicles[index];
          if (vehicle) vehicle.price = parsePrice(field(`p${index}`));
        }
      } else {
        const vehicle = vehicles[Number(legacy?.[2] ?? -1)];
        if (!vehicle) throw new Error('Véhicule introuvable.');
        vehicle.name = field('name');
        vehicle.price = parsePrice(field('price'));
      }
    } catch (error) {
      await interaction.editReply(
        `❌ ${error instanceof Error ? error.message : 'Prix invalide.'}`,
      );
      return;
    }
    result = await runAction(
      ctx,
      interaction,
      'tombola',
      'raffle-record',
      record.id,
      recordValues(record.week, vehicles),
    );
  }
  if (result.ok) await interaction.deleteReply().catch(() => undefined);
  else await interaction.editReply(`❌ ${result.error}`);
}

function parsePrice(raw: string) {
  const value = raw.replace(/[\s.,]/g, '');
  if (!value) return null;
  if (!/^\d{1,15}$/.test(value)) throw new Error('Prix invalide.');
  return Number(value);
}

// --- Préparation d'une nouvelle fiche, dans un message privé ------------------------------------

interface Draft {
  week: string;
  vehicles: (Omit<Vehicle, 'bought' | 'paid'> | null)[];
  /** Véhicule choisi dans le catalogue, en attente de son prix. */
  picked?: { index: number; type: string; name: string };
}
const drafts = new Map<string, Draft>();

function draftOf(userId: string) {
  let draft = drafts.get(userId);
  if (!draft) {
    draft = { week: currentMonday(), vehicles: [null, null] };
    drafts.set(userId, draft);
  }
  return draft;
}

function draftMessage(draft: Draft) {
  const embed = new EmbedBuilder()
    .setTitle('🎟️ Préparation Tombola')
    .setDescription(
      `📅 **Semaine du ${shortDay(draft.week, true)} au ${shortDay(addDays(draft.week, 6), true)}**\nConfigure les véhicules puis clique sur **Valider**.`,
    );
  draft.vehicles.forEach((vehicle, index) => {
    embed.addFields(
      vehicle
        ? {
            name: `${icon(vehicle)} Véhicule ${index + 1}`,
            value: `**${vehicle.name}**\nType : ${vehicle.type === 'moto' ? 'Moto' : 'Voiture'}\nPrix : ${vehicle.price === null ? '🟡 **EN ATTENTE DE PRIX**' : `**${money(vehicle.price)}**`}`,
            inline: false,
          }
        : { name: `Véhicule ${index + 1}`, value: '*À configurer*', inline: false },
    );
  });
  return {
    content: '',
    embeds: [embed],
    components: [
      row(
        button('tdraft:v:0', 'Véhicule 1', ButtonStyle.Primary, '1️⃣'),
        button('tdraft:v:1', 'Véhicule 2', ButtonStyle.Primary, '2️⃣'),
        button('tdraft:extra', 'Ajouter véhicule', ButtonStyle.Secondary, '➕'),
        button('tdraft:week', 'Semaine', ButtonStyle.Secondary, '📅'),
        button('tdraft:valid', 'Valider', ButtonStyle.Success, '✅'),
      ),
    ],
  };
}

const back = () => button('tdraft:back', 'Retour', ButtonStyle.Secondary, '↩️');

function typeMessage(index: number) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`tdraft:type:${index}`)
    .setPlaceholder('Type de véhicule')
    .addOptions(
      { label: 'Voiture', value: 'voiture', emoji: '🚗' },
      { label: 'Moto', value: 'moto', emoji: '🏍️' },
    );
  return {
    content: `**Véhicule ${index + 1}** : choisis le type.`,
    embeds: [],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu), row(back())],
  };
}

function searchModal(index: number, type: string) {
  return modal(`tdraft:searchm:${index}:${type}`, 'Rechercher le véhicule', [
    { id: 'query', label: 'Nom ou partie du nom', placeholder: 'Ex : sun → Sunrise' },
  ]);
}

function newVehicleModal(index: number, type: string) {
  return modal(`tdraft:newm:${index}:${type}`, 'Nouveau véhicule', [
    { id: 'name', label: 'Nom du véhicule' },
    {
      id: 'price',
      label: 'Prix (optionnel)',
      placeholder: 'Vide = en attente de prix',
      required: false,
      max: 15,
    },
  ]);
}

export async function startTombolaDraft(interaction: ButtonInteraction) {
  const draft = { week: currentMonday(), vehicles: [null, null] };
  drafts.set(interaction.user.id, draft);
  await interaction.reply({ ...draftMessage(draft), flags: MessageFlags.Ephemeral });
}

export async function handleDraftButton(ctx: PanelContext, interaction: ButtonInteraction) {
  const [, step, a, b] = interaction.customId.split(':');
  const draft = draftOf(interaction.user.id);
  switch (step) {
    case 'v':
      await interaction.update(typeMessage(Number(a)));
      return;
    case 'extra':
      if (draft.vehicles.length >= 50) {
        await privately(interaction, '❌ Une fiche contient 50 véhicules au plus.');
        return;
      }
      draft.vehicles.push(null);
      await interaction.update(typeMessage(draft.vehicles.length - 1));
      return;
    case 'back':
      await interaction.update(draftMessage(draft));
      return;
    case 'week':
      await interaction.showModal(
        modal('tdraft:weekm', 'Choisir la semaine', [
          {
            id: 'date',
            label: 'Une date de la semaine',
            placeholder: 'Ex : 14/09 ou 14/09/2027',
            max: 10,
          },
        ]),
      );
      return;
    case 'retype':
      await interaction.update(typeMessage(Number(a)));
      return;
    case 'search':
      await interaction.showModal(searchModal(Number(a), b ?? 'voiture'));
      return;
    case 'new':
      await interaction.showModal(newVehicleModal(Number(a), b ?? 'voiture'));
      return;
    case 'valid': {
      if (!draft.vehicles[0] || !draft.vehicles[1]) {
        await privately(interaction, '❌ Configure **Véhicule 1** et **Véhicule 2**.');
        return;
      }
      await interaction.deferUpdate();
      const vehicles = draft.vehicles.filter((vehicle) => vehicle !== null);
      const result = await runAction(
        ctx,
        interaction,
        'tombola',
        'raffle-record',
        null,
        recordValues(draft.week, vehicles),
      );
      if (!result.ok) {
        await interaction.followUp({
          content: result.error?.includes('déjà une fiche')
            ? '❌ Cette semaine existe déjà. Utilise « Ajouter un véhicule » sur sa fiche.'
            : `❌ ${result.error}`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      drafts.delete(interaction.user.id);
      await interaction.deleteReply().catch(() => undefined);
    }
  }
}

export async function handleDraftSelect(
  ctx: PanelContext,
  interaction: StringSelectMenuInteraction,
) {
  const [, step, a, b] = interaction.customId.split(':');
  const draft = draftOf(interaction.user.id);
  const index = Number(a);
  const value = interaction.values[0] ?? '';
  if (step === 'type') {
    const label = value === 'moto' ? 'Moto' : 'Voiture';
    await interaction.update({
      content: `${value === 'moto' ? '🏍️' : '🚗'} **${label}** sélectionnée.\nClique sur **Rechercher le véhicule** puis écris une partie du nom.\nExemple : \`sun\` → **Sunrise**.`,
      embeds: [],
      components: [
        row(
          back(),
          button(
            `tdraft:search:${index}:${value}`,
            'Rechercher le véhicule',
            ButtonStyle.Primary,
            '🔎',
          ),
          button(`tdraft:new:${index}:${value}`, 'Nouveau véhicule', ButtonStyle.Success, '➕'),
          button(`tdraft:retype:${index}`, 'Changer le type', ButtonStyle.Secondary, '🔁'),
        ),
      ],
    });
    return;
  }
  if (step === 'pick') {
    draft.picked = { index, type: b ?? 'voiture', name: value };
    await interaction.showModal(
      modal('tdraft:pricem', 'Prix du véhicule', [
        {
          id: 'price',
          label: 'Prix (optionnel)',
          placeholder: 'Vide = en attente de prix',
          required: false,
          max: 15,
        },
      ]),
    );
  }
  void ctx;
}

export async function handleDraftModal(ctx: PanelContext, interaction: ModalSubmitInteraction) {
  const [, step, a, b] = interaction.customId.split(':');
  const draft = draftOf(interaction.user.id);
  const field = (name: string) => interaction.fields.getTextInputValue(name).trim();
  const update = async (payload: Parameters<ModalSubmitInteraction['editReply']>[0]) => {
    if (interaction.isFromMessage()) await interaction.update(payload as never);
    else await interaction.reply({ ...(payload as object), flags: MessageFlags.Ephemeral });
  };
  try {
    if (step === 'weekm') {
      const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(field('date'));
      const year = match?.[3] ? Number(match[3]) : Number(currentMonday().slice(0, 4));
      const date = match ? new Date(Date.UTC(year, Number(match[2]) - 1, Number(match[1]))) : null;
      if (!match || !date || date.getUTCDate() !== Number(match[1])) {
        await privately(interaction, '❌ Date invalide. Utilise **JJ/MM** ou **JJ/MM/AAAA**.');
        return;
      }
      const iso = date.toISOString().slice(0, 10);
      draft.week = addDays(iso, -((date.getUTCDay() + 6) % 7));
      await update(draftMessage(draft));
      return;
    }
    if (step === 'searchm') {
      const index = Number(a);
      const type = b ?? 'voiture';
      const query = field('query');
      const names =
        (
          await ctx.api
            .view({ kind: 'catalog', vehicleKind: type === 'moto' ? 'motos' : 'voitures', query })
            .catch(() => null)
        )?.names ?? [];
      if (!names.length) {
        await update({
          content: `❌ Aucun véhicule trouvé avec **${query}**.\nTu peux faire une nouvelle recherche ou ajouter le véhicule au catalogue.`,
          embeds: [],
          components: [
            row(
              back(),
              button(
                `tdraft:search:${index}:${type}`,
                'Rechercher à nouveau',
                ButtonStyle.Primary,
                '🔎',
              ),
              button(
                `tdraft:new:${index}:${type}`,
                'Ajouter au catalogue',
                ButtonStyle.Success,
                '➕',
              ),
            ),
          ],
        });
        return;
      }
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`tdraft:pick:${index}:${type}`)
        .setPlaceholder('Sélectionner le véhicule')
        .addOptions(
          names.map((name) => ({ label: name.slice(0, 100), value: name.slice(0, 100) })),
        );
      await update({
        content: `🔎 Résultats pour **${query}**\nChoisis le véhicule :`,
        embeds: [],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu),
          row(
            back(),
            button(
              `tdraft:search:${index}:${type}`,
              'Nouvelle recherche',
              ButtonStyle.Secondary,
              '🔎',
            ),
          ),
        ],
      });
      return;
    }
    if (step === 'pricem' && draft.picked) {
      const { index, type, name } = draft.picked;
      setVehicle(draft, index, { name, type, price: parsePrice(field('price')) });
      delete draft.picked;
      await update(draftMessage(draft));
      return;
    }
    if (step === 'newm') {
      setVehicle(draft, Number(a), {
        name: field('name'),
        type: b ?? 'voiture',
        price: parsePrice(field('price')),
      });
      await update(draftMessage(draft));
    }
  } catch (error) {
    await privately(interaction, `❌ ${error instanceof Error ? error.message : 'Prix invalide.'}`);
  }
}

function setVehicle(draft: Draft, index: number, vehicle: Omit<Vehicle, 'bought' | 'paid'>) {
  while (draft.vehicles.length <= index) draft.vehicles.push(null);
  draft.vehicles[index] = vehicle;
}
