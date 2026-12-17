import { describe, expect, it } from 'vitest';

import { readBotEnvironment } from '../src/config/environment.js';

describe('bot environment', () => {
  it('starts offline with an empty configuration', () => {
    const environment = readBotEnvironment({ DISCORD_BOT_TOKEN: '', DISCORD_GUILD_ID: '' });
    expect(environment.DISCORD_BOT_TOKEN).toBeUndefined();
    expect(environment.API_BASE_URL).toBe('http://127.0.0.1:3000');
  });

  it('requires the Vigneron server and the service key once a token is set', () => {
    expect(() => readBotEnvironment({ DISCORD_BOT_TOKEN: 't'.repeat(30) })).toThrow(
      'Invalid bot environment configuration.',
    );
    const environment = readBotEnvironment({
      DISCORD_BOT_TOKEN: 't'.repeat(30),
      DISCORD_GUILD_ID: '900000000000000030',
      API_SERVICE_CREDENTIAL: 'k'.repeat(32),
    });
    expect(environment.DISCORD_GUILD_ID).toBe('900000000000000030');
  });

  it('never echoes a rejected value in its error', () => {
    try {
      readBotEnvironment({ API_SERVICE_CREDENTIAL: 'short-secret-value' });
    } catch (error) {
      expect(String(error)).not.toContain('short-secret-value');
      return;
    }
    throw new Error('expected a configuration error');
  });
});
