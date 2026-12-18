import type { SaleView, TombolaView } from '@heritage/contracts';
import type { ModalSubmitInteraction } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';

import { deferForm } from '../src/panels/context.js';
import { currentMonday, isoWeekNumber, money, parseMoney } from '../src/panels/format.js';
import { findEmployee, progressBar, saleMessage, saleStatus } from '../src/panels/sales.js';
import { recordValues, tombolaMessage } from '../src/panels/tombola.js';
import { parseCoffreMessage } from '../src/services/coffre-relay.js';
import { createRenderer } from '../src/panels/renderer.js';
import { createPoller } from '../src/services/poller.js';
import type { ApiClient } from '../src/services/api-client.js';

const sale: SaleView = {
  id: 42,
  number: '042',
  group: 'Rubi Oscuro',
  giver: '315715',
  amount: 5_000_000,
  receivedDate: '14/12/2026',
  employee: 'Lily',
  status: 'active',
  manualStatus: 'waiting',
  treated: 0,
  receiver: null,
  receiverId: null,
  returnedDate: '',
  expired: false,
  messageId: null,
  channelId: null,
  threadId: null,
};

describe('format', () => {
  it('writes amounts and reads them back like the current bot', () => {
    expect(money(5_000_000)).toBe('5 000 000 $');
    expect(money(950)).toBe('950 $');
    expect(parseMoney('5.000.000')).toBe(5_000_000);
    expect(parseMoney('  ', 5_000_000)).toBe(5_000_000);
    expect(() => parseMoney('cinq')).toThrow();
  });

  it('numbers weeks the ISO way and finds Monday in Brussels', () => {
    expect(isoWeekNumber('2026-12-14')).toBe(51);
    expect(isoWeekNumber('2027-01-01')).toBe(53);
    // Dimanche 23 h 30 à Bruxelles : encore la semaine du lundi 14.
    expect(currentMonday(new Date('2026-12-20T22:30:00Z'))).toBe('2026-12-14');
    expect(currentMonday(new Date('2026-12-20T23:30:00Z'))).toBe('2026-12-21');
  });
});

describe('sale card', () => {
  it('shows the status and a 10-box progress bar with the surplus in red', () => {
    expect(saleStatus(sale)).toContain('EN ATTENTE');
    expect(saleStatus({ ...sale, manualStatus: 'progress' })).toContain('EN COURS');
    expect(saleStatus({ ...sale, treated: 5_000_000 })).toContain('RÉCUPÉRATION');
    expect(progressBar(2_500_000, 5_000_000)).toBe('🟩🟩🟩🟩🟩⬜⬜⬜⬜⬜ **50 %**');
    expect(progressBar(6_000_000, 5_000_000)).toContain('Surplus à reporter : **1 000 000 $**');
  });

  it('keeps the current buttons and locks a cancelled card', () => {
    const open = saleMessage(sale).components.flatMap((row) => row.toJSON().components);
    expect(open.map((item) => ('custom_id' in item ? item.custom_id : ''))).toEqual([
      'sale_waiting:42',
      'sale_progress:42',
      'sale_finished:42',
      'sale_add_new:42',
      'sale_edit:42',
      'sale_cancel:42',
    ]);
    const cancelled = saleMessage({ ...sale, status: 'cancelled' }, null, 'Lily');
    const embed = cancelled.embeds[0]!.toJSON();
    expect(embed.title).toBe('📋 SALE • Dossier 042');
    expect(embed.fields?.at(-1)).toMatchObject({ name: '🗑️ Annulé par', value: 'Lily' });
    const buttons = cancelled.components.flatMap((row) => row.toJSON().components);
    expect(buttons.every((item) => 'disabled' in item && item.disabled)).toBe(true);
  });

  it('finds a person by name, first name or game id', () => {
    const choices = {
      employees: [
        { label: 'Tom Kerrigan', gameId: '229991' },
        { label: 'Nova 123456', gameId: '123456' },
      ],
      groups: [],
    };
    expect(findEmployee(choices, '229991')?.label).toBe('Tom Kerrigan');
    expect(findEmployee(choices, 'nova')?.label).toBe('Nova 123456');
    expect(findEmployee(choices, 'tom')?.label).toBe('Tom Kerrigan');
    expect(findEmployee(choices, 'Inconnu')).toBeNull();
  });
});

describe('tombola card', () => {
  const record: TombolaView = {
    id: 'week-1',
    week: '2026-12-14',
    vehicles: [
      { name: 'Pegassi Zentorno', type: 'voiture', price: 1_000_000, bought: true, paid: true },
      { name: 'Shitzu Hakuchou', type: 'moto', price: null, bought: false, paid: false },
    ],
    messageId: null,
  };

  it('adds up the week and flags a missing price', () => {
    const text = tombolaMessage(record).embeds[0]!.toJSON().description ?? '';
    expect(text).toContain('Semaine du 14/12 au 20/12');
    expect(text).toContain('Prix global : 1 000 000 $ + prix en attente');
    expect(text).toContain('Déjà payé : 1 000 000 $');
    expect(text).toContain('🏍️ **Véhicule 2 : Shitzu Hakuchou** • 🟡 **EN ATTENTE DE PRIX**');
  });

  it('sends a full week to the site in its own form fields', () => {
    expect(recordValues('2026-12-14', [record.vehicles[0]!, null, record.vehicles[1]!])).toEqual({
      weekDate: '14/12/2026',
      vehicle0: 'Pegassi Zentorno',
      type0: 'voiture',
      price0: '1000000',
      vehicle2: 'Shitzu Hakuchou',
      type2: 'moto',
      price2: '',
    });
  });
});

describe('coffre relay', () => {
  const AUTHOR = '900000000000000300';
  const message = (fields: Record<string, string>, bot = true) => ({
    id: '900000000000000400',
    author: { id: AUTHOR, bot },
    embeds: [
      {
        url: 'https://discord.com/channels/9/9/9',
        footer: { text: 'vinbot:coffre:v1' },
        fields: Object.entries(fields).map(([name, value]) => ({ name, value })),
      },
    ],
  });
  const fields = {
    sourceMessageId: '`900000000000000401:0`',
    eventTime: '2026-12-01T20:00:00+01:00',
    action: 'depot',
    itemId: 'saleMoney',
    amount: '1000000',
    playerCharacter: 'Lily',
  };

  it('reads a signed vinbot log', () => {
    expect(parseCoffreMessage(message(fields) as never, AUTHOR)).toEqual({
      messageId: '900000000000000400',
      sourceId: '900000000000000401:0',
      eventAt: '2026-12-01T19:00:00.000Z',
      action: 'depot',
      itemId: 'saleMoney',
      amount: 1_000_000,
      playerName: 'Lily',
      playerDiscord: null,
      sourceUrl: 'https://discord.com/channels/9/9/9',
    });
  });

  it('ignores other authors and logs before the first tracked deposit', () => {
    expect(parseCoffreMessage(message(fields, false) as never, AUTHOR)).toBeNull();
    expect(parseCoffreMessage(message(fields) as never, '900000000000000999')).toBeNull();
    const early = { ...fields, eventTime: '2026-11-01T10:00:00+01:00' };
    expect(parseCoffreMessage(message(early) as never, AUTHOR)).toBeNull();
    const noZone = { ...fields, eventTime: '2026-12-01T20:00:00' };
    expect(() => parseCoffreMessage(message(noZone) as never, AUTHOR)).toThrow();
  });
});

describe('poller', () => {
  it('confirms handled requests and reports failures on the next pass', async () => {
    const calls: unknown[] = [];
    const responses = [
      [
        { id: '1', kind: 'domain-change', payload: {} },
        { id: '2', kind: 'domain-change', payload: {} },
      ],
      [],
    ];
    const api = {
      poll: vi.fn(async (body: unknown) => {
        calls.push(body);
        return {
          config: {},
          choices: { employees: [], groups: [] },
          requests: responses.shift() ?? [],
          reminders: [],
          coffreCursor: null,
        };
      }),
    } as unknown as ApiClient;
    const onError = vi.fn();
    const poller = createPoller({
      api,
      handle: async (request) => {
        if (request.id === '2') throw new Error('message introuvable');
      },
      onPoll: async () => {},
      onError,
      intervalMs: 60_000,
    });
    poller.start();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    poller.stop();
    expect(calls[1]).toEqual({
      done: ['1'],
      failed: [{ id: '2', error: 'Error: message introuvable' }],
    });
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe('machine reminders', () => {
  it('sends a due reminder once even if the next pass asks again', async () => {
    const send = vi.fn(async () => ({ id: '900000000000000800' }));
    const link = vi.fn(async () => ({ ok: true }));
    const channel = { isSendable: () => true, send };
    const ctx = {
      client: {
        channels: { fetch: async () => channel },
        guilds: {
          fetch: async () => ({ roles: { fetch: async () => ({ find: () => undefined }) } }),
        },
      },
      api: { link },
      guildId: '900000000000000001',
      settings: {
        config: {
          machineReminderChannelId: '900000000000000002',
          machineReminderRoleName: 'Employés',
        },
        choices: { employees: [], groups: [] },
      },
      wake: () => {},
      warn: () => {},
    } as unknown as Parameters<typeof createRenderer>[0];
    const renderer = createRenderer(ctx);
    const due = { machineId: 343, amount: 1_000_000, first: true };
    await Promise.all([renderer.remind(due), renderer.remind(due)]);
    await renderer.remind(due);
    expect(send).toHaveBeenCalledOnce();
    expect(link).toHaveBeenCalledOnce();
  });
});

describe('forms', () => {
  const form = (ephemeral: boolean | null) => {
    const calls: string[] = [];
    const interaction = {
      isFromMessage: () => ephemeral !== null,
      message: ephemeral === null ? null : { flags: { has: () => ephemeral } },
      deferUpdate: vi.fn(async () => void calls.push('update')),
      deferReply: vi.fn(async () => void calls.push('reply')),
    };
    return { interaction: interaction as unknown as ModalSubmitInteraction, calls };
  };

  it('takes over the private menu that opened the form, so closing it clears the menu', async () => {
    const fromMenu = form(true);
    await deferForm(fromMenu.interaction);
    expect(fromMenu.calls).toEqual(['update']);
  });

  it('never takes over a public card or a panel button', async () => {
    const fromCard = form(false);
    await deferForm(fromCard.interaction);
    expect(fromCard.calls).toEqual(['reply']);
    const fromCommand = form(null);
    await deferForm(fromCommand.interaction);
    expect(fromCommand.calls).toEqual(['reply']);
  });
});
