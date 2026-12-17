import { describe, expect, it, vi } from 'vitest';

import { createApiClient } from '../src/services/api-client.js';
import { createMemberSync } from '../src/services/member-sync.js';

const member = { userId: '900000000000000010', roles: ['900000000000000001'] };

describe('Discord members sent to the website', () => {
  it('sends every member with the service key, as a PUT', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(JSON.stringify({ status: 'ok', linked: 1, revoked: 0 })),
    );
    const api = createApiClient({
      baseUrl: 'http://localhost:3000',
      fetch,
      serviceCredential: 'k'.repeat(32),
    });
    await expect(api.putDiscordMembers([member])).resolves.toEqual({
      status: 'ok',
      linked: 1,
      revoked: 0,
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toBe('http://localhost:3000/api/bot/members');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({ members: [member] });
  });

  it('reads the members then reports the summary', async () => {
    const putDiscordMembers = vi.fn(async () => ({ status: 'ok' as const, linked: 2, revoked: 1 }));
    const onSynced = vi.fn();
    const sync = createMemberSync({
      api: { putDiscordMembers },
      readMembers: async () => [member],
      onSynced,
      onError: vi.fn(),
    });
    await sync.syncNow();
    expect(putDiscordMembers).toHaveBeenCalledWith([member]);
    expect(onSynced).toHaveBeenCalledWith({ status: 'ok', linked: 2, revoked: 1 });
    sync.stop();
  });
});
