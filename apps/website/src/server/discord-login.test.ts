import { describe, expect, it } from 'vitest';

import {
  authorizeUrl,
  discordAvatarUrl,
  parseGuildMember,
  readDiscordLoginConfig,
} from './discord-login';
import { readSessionPolicy } from './session-policy';

// Valeurs factices uniquement.
const environment = {
  DISCORD_CLIENT_ID: '900000000000000050',
  DISCORD_CLIENT_SECRET: 'fake-secret',
  DISCORD_GUILD_ID: '900000000000000030',
  SITE_URL: 'https://heritage.example',
};

describe('readDiscordLoginConfig', () => {
  it('keeps the callback path of the current site', () => {
    expect(readDiscordLoginConfig(environment)?.redirectUri).toBe(
      'https://heritage.example/auth/callback',
    );
  });

  it('is unavailable when incomplete or not HTTPS', () => {
    expect(readDiscordLoginConfig({ ...environment, DISCORD_CLIENT_SECRET: '' })).toBeNull();
    expect(
      readDiscordLoginConfig({ ...environment, SITE_URL: 'http://heritage.example' }),
    ).toBeNull();
    expect(
      readDiscordLoginConfig({ ...environment, SITE_URL: 'http://127.0.0.1:3000' }),
    ).not.toBeNull();
  });
});

describe('authorizeUrl', () => {
  it('asks for identify and guilds.members.read only', () => {
    const config = readDiscordLoginConfig(environment)!;
    const url = new URL(authorizeUrl(config, 'state-123'));
    expect(url.origin + url.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(url.searchParams.get('scope')).toBe('identify guilds.members.read');
    expect(url.searchParams.get('state')).toBe('state-123');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
  });
});

describe('parseGuildMember', () => {
  const base = {
    user: { id: '900000000000000010', username: 'joueur', global_name: 'Joueur', avatar: null },
    nick: null,
    roles: ['900000000000000001', '900000000000000001'],
  };

  it('uses the server nickname, then the display name, then the username', () => {
    expect(parseGuildMember({ ...base, nick: '  Tom  ' }).displayName).toBe('Tom');
    expect(parseGuildMember(base).displayName).toBe('Joueur');
    expect(
      parseGuildMember({ ...base, user: { ...base.user, global_name: ' ' } }).displayName,
    ).toBe('joueur');
  });

  it('removes duplicate roles and rejects a malformed avatar', () => {
    expect(parseGuildMember(base).roles).toEqual(['900000000000000001']);
    expect(() => parseGuildMember({ ...base, user: { ...base.user, avatar: '../x' } })).toThrow();
  });
});

describe('discordAvatarUrl', () => {
  it('builds the Discord CDN address', () => {
    const hash = '0123456789abcdef0123456789abcdef';
    expect(discordAvatarUrl('900000000000000010', hash)).toBe(
      `https://cdn.discordapp.com/avatars/900000000000000010/${hash}.png`,
    );
    expect(discordAvatarUrl('900000000000000010', '')).toMatch(
      /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/[0-5]\.png$/,
    );
  });
});

describe('readSessionPolicy', () => {
  it('defaults to 30 days and stays between 1 and 90', () => {
    const day = 86_400_000;
    expect(readSessionPolicy({}).durationMs).toBe(30 * day);
    expect(readSessionPolicy({ HERITAGE_SESSION_DAYS: '0' }).durationMs).toBe(day);
    expect(readSessionPolicy({ HERITAGE_SESSION_DAYS: '365' }).durationMs).toBe(90 * day);
  });
});
