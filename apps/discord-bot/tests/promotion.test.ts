import type { Client } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';

import { promote } from '../src/services/promotion.js';

const request = {
  discordId: '900000000000000501',
  removeRoleIds: ['900000000000000301', '900000000000000303'],
  addRoleId: '900000000000000302',
  channelId: '900000000000000601',
  employeeName: 'Milo Hart',
  fromGrade: 'Saisonnier',
  toGrade: 'Vendeur',
  bottles: 1340,
};

function fakeClient(roles: string[], { member = true, channel = true } = {}) {
  const held = new Set(roles);
  const sent: string[] = [];
  const fake = {
    roles: {
      cache: { has: (id: string) => held.has(id) },
      remove: vi.fn(async (ids: string[]) => ids.forEach((id) => held.delete(id))),
      add: vi.fn(async (id: string) => void held.add(id)),
    },
    toString: () => '<@900000000000000501>',
  };
  const client = {
    guilds: {
      fetch: async () => ({
        members: {
          fetch: async () => (member ? fake : Promise.reject(new Error('Unknown Member'))),
        },
      }),
    },
    channels: {
      fetch: async () =>
        channel
          ? {
              isSendable: () => true,
              send: async (m: { content: string }) => void sent.push(m.content),
            }
          : null,
    },
  } as unknown as Client;
  return { client, held, sent, fake };
}

describe('promotion', () => {
  it('swaps the grade roles and announces the promotion', async () => {
    const { client, held, sent, fake } = fakeClient(['900000000000000301', '900000000000000999']);
    await promote(client, '900000000000000001', request);
    expect([...held].sort()).toEqual(['900000000000000302', '900000000000000999']);
    expect(fake.roles.remove).toHaveBeenCalledWith(['900000000000000301'], expect.any(String));
    expect(sent[0]).toContain('**Milo Hart**');
    expect(sent[0]).toContain('de **Saisonnier** à **Vendeur**');
    expect(sent[0]).toMatch(/1\s340 bouteilles/);
  });

  it('fails clearly when the member left the server', async () => {
    const { client } = fakeClient([], { member: false });
    await expect(promote(client, '900000000000000001', request)).rejects.toThrow(
      'Employé absent du serveur Discord.',
    );
  });
});
