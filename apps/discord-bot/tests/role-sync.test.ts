import { describe, expect, it, vi } from 'vitest';

import { createApiClient } from '../src/services/api-client.js';
import { createRoleSync, toDiscordRoles } from '../src/services/role-sync.js';

const GUILD = '900000000000000000';
const role = (id: string, name: string, position: number, managed = false) => ({
  id,
  name,
  color: 0,
  position,
  managed,
});

describe('Discord roles sent to the website', () => {
  it('drops @everyone and integration roles, highest role first', () => {
    const roles = toDiscordRoles(
      [
        role(GUILD, '@everyone', 0),
        role('900000000000000001', 'Soldat', 1),
        role('900000000000000002', 'Bot', 5, true),
        role('900000000000000003', 'Lead', 3),
      ],
      GUILD,
    );
    expect(roles.map((r) => r.name)).toEqual(['Lead', 'Soldat']);
  });

  it('sends the list with the service key, as a PUT', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(JSON.stringify({ status: 'ok', roles: 1 })),
    );
    const api = createApiClient({
      baseUrl: 'http://localhost:3000',
      fetch,
      serviceCredential: 'k'.repeat(32),
    });
    await expect(
      api.putDiscordRoles([{ id: '900000000000000001', name: 'Lead', color: 0, position: 1 }]),
    ).resolves.toEqual({ status: 'ok', roles: 1 });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toBe('http://localhost:3000/api/bot/roles');
    expect(init?.method).toBe('PUT');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${'k'.repeat(32)}`);
  });

  it('refuses to send without a service key', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const api = createApiClient({ baseUrl: 'http://localhost:3000', fetch });
    await expect(api.putDiscordRoles([])).rejects.toMatchObject({ code: 'MISSING_CREDENTIAL' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('groups a burst of role changes into one send', async () => {
    vi.useFakeTimers();
    const putDiscordRoles = vi.fn(async () => ({ status: 'ok' as const, roles: 1 }));
    const sync = createRoleSync({
      api: { putDiscordRoles },
      guildId: GUILD,
      readRoles: async () => [role('900000000000000001', 'Lead', 1)],
      onError: () => undefined,
      onSynced: () => undefined,
      delayMs: 100,
    });
    sync.schedule();
    sync.schedule();
    sync.schedule();
    await vi.runAllTimersAsync();
    expect(putDiscordRoles).toHaveBeenCalledOnce();
    sync.stop();
    vi.useRealTimers();
  });
});
