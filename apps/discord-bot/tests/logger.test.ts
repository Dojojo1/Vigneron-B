import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/utils/logger.js';

describe('journalisation sécurisée', () => {
  it('ne sérialise ni le token, ni les erreurs arbitraires, ni les paramètres URL', () => {
    let output = '';
    const logger = createLogger('info', {
      write: (line) => {
        output += line;
      },
    });
    logger.info(
      {
        token: 'private-token',
        err: new Error('private-error-secret'),
        req: { method: 'GET', url: '/health?token=private-query-secret' },
      },
      'Technical check',
    );
    expect(output).not.toContain('private-token');
    expect(output).not.toContain('private-error-secret');
    expect(output).not.toContain('private-query-secret');
    expect(output).toContain('[REDACTED]');
  });
  it("masque les secrets OAuth Discord nommés par l'environnement", () => {
    let output = '';
    const logger = createLogger('info', {
      write: (line) => {
        output += line;
      },
    });
    logger.info(
      { NEXTAUTH_SECRET: 'private-nextauth', DISCORD_CLIENT_SECRET: 'private-oauth' },
      'Config',
    );
    expect(output).not.toContain('private-nextauth');
    expect(output).not.toContain('private-oauth');
  });
});
