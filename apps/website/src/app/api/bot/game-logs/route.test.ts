import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { POST } from './route';

const SITE_KEY = 's'.repeat(40);
const VINBOT_KEY = 'v'.repeat(40);
const body = JSON.stringify({
  logs: [
    {
      sourceId: '900000000000000001:0',
      messageId: '900000000000000001',
      channel: 'service',
      eventAt: '2026-12-19T10:00:00Z',
      description: 'prise de service (Vigneron)',
    },
  ],
});
const send = (key?: string) =>
  POST(
    new Request('http://localhost/api/bot/game-logs', {
      method: 'POST',
      headers: key ? { authorization: `Bearer ${key}` } : {},
      body,
    }),
  );

describe('game logs route', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    process.env.API_SERVICE_CREDENTIAL = SITE_KEY;
    process.env.GAME_LOGS_API_TOKEN = VINBOT_KEY;
  });
  afterEach(() => {
    delete process.env.API_SERVICE_CREDENTIAL;
    delete process.env.GAME_LOGS_API_TOKEN;
  });

  it('accepts the site key and the vinbot key (then stops at the missing database)', async () => {
    expect((await send(SITE_KEY)).status).toBe(503);
    expect((await send(VINBOT_KEY)).status).toBe(503);
  });

  it('refuses a wrong or missing key', async () => {
    expect((await send('x'.repeat(40))).status).toBe(401);
    expect((await send()).status).toBe(401);
  });

  it('refuses the vinbot key when it is too short to be safe', async () => {
    process.env.GAME_LOGS_API_TOKEN = 'court';
    expect((await send('court')).status).toBe(401);
  });
});
