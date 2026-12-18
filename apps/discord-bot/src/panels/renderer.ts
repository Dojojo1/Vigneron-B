import type { BotPage, DomainChange, DueReminder, MachineRanking } from '@heritage/contracts';
import { domainChangeSchema } from '@heritage/contracts';
import type { Message, SendableChannels } from 'discord.js';

import { roleNamed, type PanelContext } from './context.js';
import { money } from './format.js';
import { collect, launchCard, noticeMessage, rankingMessage, updatedNotice } from './machines.js';
import { saleMessage } from './sales.js';
import { tombolaMessage } from './tombola.js';

/**
 * Publie ou met à jour les messages Discord à partir des fiches du site. Une seule tâche à la fois
 * par fiche : un dossier n'est jamais publié deux fois, même si un clic et la file du site arrivent
 * ensemble.
 */
export function createRenderer(ctx: Omit<PanelContext, 'refresh' | 'newRanking'>) {
  const locks = new Map<string, Promise<unknown>>();
  let lastRanking: Pick<MachineRanking, 'weekStart' | 'rows' | 'messageId'> | null = null;

  function exclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = locks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    locks.set(key, next);
    void next.finally(() => {
      if (locks.get(key) === next) locks.delete(key);
    });
    return next;
  }

  async function channel(id: string | null | undefined): Promise<SendableChannels | null> {
    if (!id) return null;
    const found = await ctx.client.channels.fetch(id).catch(() => null);
    return found?.isSendable() ? found : null;
  }

  async function message(channelId: string | null | undefined, messageId: string | null) {
    if (!messageId) return null;
    const target = await channel(channelId);
    if (!target || !('messages' in target)) return null;
    return target.messages.fetch(messageId).catch(() => null);
  }

  /** Fiche d'un dossier : salon connu, sinon les salons Sales réglés. */
  async function saleMessageOf(channelId: string | null, messageId: string | null) {
    for (const id of [channelId, ...ctx.settings.config.salesChannelIds]) {
      const found = await message(id, messageId);
      if (found) return found;
    }
    return null;
  }

  async function syncSale(id: string, hint: { channelId?: string; cancelledBy?: string } = {}) {
    return exclusive(`sales:${id}`, async () => {
      const sale = (await ctx.api.view({ kind: 'sale', id })).sale;
      if (!sale) return null;
      const existing = await saleMessageOf(sale.channelId, sale.messageId);
      if (existing) {
        await existing.edit(saleMessage(sale, existing.embeds[0], hint.cancelledBy));
        return existing;
      }
      if (sale.messageId) return null; // Message supprimé : on ne republie pas une ancienne fiche.
      const sales = ctx.settings.config.salesChannelIds;
      const target =
        (hint.channelId && sales.includes(hint.channelId) ? await channel(hint.channelId) : null) ??
        (await channel(sales[0]));
      if (!target) {
        ctx.warn('Sales channel is not configured.');
        return null;
      }
      const posted = await target.send(saleMessage(sale, null, hint.cancelledBy));
      await ctx.api.link({ kind: 'sale', id, messageId: posted.id, channelId: posted.channelId });
      return posted;
    });
  }

  async function syncMachine(id: string) {
    return exclusive(`machines:${id}`, async () => {
      const machine = (await ctx.api.view({ kind: 'machine', id })).machine;
      if (!machine) return;
      const reminderChannel = ctx.settings.config.machineReminderChannelId;
      const card = await message(reminderChannel, machine.messageId);
      if (card) await card.edit(launchCard(machine));
      else if (!machine.messageId && !machine.recovered && !machine.cancelled) {
        const target = await channel(reminderChannel);
        if (!target) return ctx.warn('Machine reminder channel is not configured.');
        const role = await roleNamed(ctx, ctx.settings.config.machineReminderRoleName);
        const posted = await target.send({
          content: `🔔 ${role ? role.toString() : ''} **Une machine vient d’être lancée !**`,
          ...launchCard(machine),
          allowedMentions: { parse: ['roles'] },
        });
        await ctx.api.link({ kind: 'machine', id, messageId: posted.id });
      }
      for (const noticeId of machine.noticeMessageIds) {
        const notice = await message(reminderChannel, noticeId);
        const embed = notice?.embeds[0];
        if (notice && embed) await notice.edit(updatedNotice(embed, machine));
      }
    });
  }

  async function syncTombola(id: string) {
    return exclusive(`tombola:${id}`, async () => {
      const record = (await ctx.api.view({ kind: 'tombola', id })).tombola;
      if (!record) return;
      const existing = await message(ctx.settings.config.tombolaChannelId, record.messageId);
      if (existing) return existing.edit(tombolaMessage(record));
      if (record.messageId) return;
      const target = await channel(ctx.settings.config.tombolaChannelId);
      if (!target) return ctx.warn('Tombola channel is not configured.');
      const posted = await target.send(tombolaMessage(record));
      await ctx.api.link({ kind: 'tombola', id, messageId: posted.id });
    });
  }

  /** Classement de la semaine : un message par semaine, l'ancien est figé. */
  async function syncRanking(newMessage = false) {
    return exclusive('ranking', async () => {
      const ranking = (await ctx.api.view({ kind: 'machine-ranking' })).ranking;
      if (!ranking) return;
      const statsChannel = ctx.settings.config.machineStatsChannelId;
      if (!statsChannel) return;
      const finishPrevious = async (previous: typeof lastRanking) => {
        const old = await message(statsChannel, previous?.messageId ?? null);
        if (old && previous) await old.edit(rankingMessage(previous, true));
      };
      if (lastRanking && lastRanking.weekStart !== ranking.weekStart) {
        await finishPrevious(lastRanking);
      }
      const current = newMessage ? null : await message(statsChannel, ranking.messageId);
      if (current) {
        await current.edit(rankingMessage(ranking));
        lastRanking = ranking;
        return;
      }
      if (newMessage && ranking.messageId) await finishPrevious(ranking);
      const target = await channel(statsChannel);
      if (!target) return;
      const posted = await target.send(rankingMessage(ranking));
      await ctx.api.link({
        kind: 'machine-ranking',
        weekStart: ranking.weekStart,
        messageId: posted.id,
      });
      lastRanking = { ...ranking, messageId: posted.id };
    });
  }

  /** Fil d'un dossier : « en attente de récupération » quand il est entièrement blanchi. */
  async function announceProgress(saleId: number, completed: boolean) {
    const sale = (await ctx.api.view({ kind: 'sale', id: String(saleId) })).sale;
    if (!sale || sale.status !== 'active') return;
    if (!completed && !sale.threadId) return;
    let thread = sale.threadId
      ? await ctx.client.channels.fetch(sale.threadId).catch(() => null)
      : null;
    if (!thread) {
      const card = await saleMessageOf(sale.channelId, sale.messageId);
      if (!card) return;
      thread = await card.startThread({ name: `Blanchiment • Dossier ${sale.number}` });
      await ctx.api.link({ kind: 'sale-thread', id: String(sale.id), threadId: thread.id });
    }
    if (!thread.isThread()) return;
    if (thread.archived) await thread.setArchived(false);
    if (completed) {
      const role = await roleNamed(ctx, ctx.settings.config.saleCompleteRoleName);
      await thread.send({
        content:
          `${role ? `${role.toString()}\n` : ''}🔴 **En attente de récupération**\n` +
          `📋 Sale dossier **${sale.number}** • Groupe : **${sale.group}**\n` +
          `💰 Montant blanchi : **${money(sale.amount)}**\n` +
          '📦 Récupération à confirmer avec le bouton « Terminer » de la fiche.',
        allowedMentions: { parse: ['roles', 'users'] },
      });
    } else {
      await thread.send(
        '⚠️ **Correction du suivi** : une machine est repassée « Non récupérée » ou a été annulée. Le sale n’est plus intégralement blanchi. La progression de sa fiche a été corrigée.',
      );
    }
  }

  async function machineLog(text: string) {
    const target = await channel(ctx.settings.config.machineLogsChannelId);
    await target?.send(text).catch(() => undefined);
  }

  const MACHINE_LOGS: Record<string, string> = {
    recover: 'recover',
    unrecover: 'unrecover',
    'cancel-machine': 'cancel-machine',
    'edit-machine-time': 'edit-machine-time',
  };

  /** Une demande du site : mettre Discord à jour après une opération (site ou Discord). */
  async function apply(payload: unknown) {
    const change: DomainChange = domainChangeSchema.parse(payload);
    if (change.page === 'sales' && change.record && /^\d+$/.test(change.record)) {
      await syncSale(change.record, {
        ...(change.channelId ? { channelId: change.channelId } : {}),
        ...(change.action === 'cancel-sale' && change.actorName
          ? { cancelledBy: change.actorName }
          : {}),
      });
    }
    if (change.page === 'machines') {
      if (change.record && /^\d+$/.test(change.record)) {
        await syncMachine(change.record);
        if (change.action === 'add-machine') {
          const machine = (await ctx.api.view({ kind: 'machine', id: change.record })).machine;
          if (machine) {
            await machineLog(
              `✅ **Machine enregistrée par ${change.actorName ?? machine.launchedBy}**\n📋 Référence : **${machine.id}**\n💰 Montant : **${money(machine.amount)}**`,
            );
          }
        } else if (MACHINE_LOGS[change.action]) {
          await machineLog(
            `🔄 **Machine : ${MACHINE_LOGS[change.action]}**\n👤 Par : **${change.actorName ?? '?'}**\n📋 Référence : **${change.record}**`,
          );
        }
      }
      if (
        ['add-machine', 'cancel-machine', 'reset-counter', 'edit-machine-time'].includes(
          change.action,
        )
      ) {
        await syncRanking(false);
      }
      if (change.action === 'reset-counter') {
        await machineLog(
          `🔄 **Compteur hebdomadaire Machines remis à 0**\n👤 Par : **${change.actorName ?? '?'}**\nℹ️ Suivi, machines en cours et rappels inchangés.`,
        );
      }
    }
    if (change.page === 'tombola' && change.record) {
      await syncTombola(change.record.split('|')[0] ?? change.record);
    }
    for (const progress of change.progress) {
      await syncSale(String(progress.saleId));
      if (progress.completed !== null) await announceProgress(progress.saleId, progress.completed);
    }
  }

  /** Lot dont le cycle est fini : avis, puis rappel toutes les 15 minutes jusqu'à la récupération. */
  /**
   * Rappels déjà partis : le site ne les voit qu'une fois le message relié, et le passage suivant
   * (3 secondes plus tard) peut les redemander entre-temps.
   */
  const reminded = new Map<number, number>();
  const REMINDER_GUARD_MS = 5 * 60_000;

  async function remind(due: DueReminder) {
    const last = reminded.get(due.machineId);
    if (last !== undefined && Date.now() - last < REMINDER_GUARD_MS) return;
    reminded.set(due.machineId, Date.now());
    return exclusive(`machines:${due.machineId}`, async () => {
      const target = await channel(ctx.settings.config.machineReminderChannelId);
      if (!target) return ctx.warn('Machine reminder channel is not configured.');
      const role = await roleNamed(ctx, ctx.settings.config.machineReminderRoleName);
      const posted: Message = await target.send(
        noticeMessage(
          { id: due.machineId, amount: due.amount },
          due.first,
          role ? role.toString() : '',
        ),
      );
      await ctx.api.link({
        kind: 'machine-notice',
        id: String(due.machineId),
        messageId: posted.id,
        first: due.first,
      });
      if (due.first) {
        await machineLog(
          `🔔 **Machine terminée**\n💵 Montant lancé : **${money(due.amount)}**\n💸 À récupérer : **${money(collect(due.amount))}**\n📌 Statut : **🔴 Non récupérée**`,
        );
      }
    });
  }

  async function refresh(page: BotPage, record: string | null, hint: { channelId?: string } = {}) {
    if (!record) return;
    if (page === 'sales' && /^\d+$/.test(record)) await syncSale(record, hint);
    if (page === 'machines' && /^\d+$/.test(record)) await syncMachine(record);
    if (page === 'tombola') await syncTombola(record.split('|')[0] ?? record);
  }

  return { apply, remind, refresh, syncRanking };
}

export type Renderer = ReturnType<typeof createRenderer>;
