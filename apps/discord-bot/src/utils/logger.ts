import pino from 'pino';
import type { DestinationStream, LoggerOptions } from 'pino';

const loggerOptions: LoggerOptions = {
  redact: {
    paths: [
      'authorization',
      'cookie',
      'password',
      'token',
      'secret',
      'req.headers.authorization',
      'req.headers.cookie',
      'headers.authorization',
      'headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.token',
      '*.secret',
      '*.credential',
      'DATABASE_URL',
      'DISCORD_BOT_TOKEN',
      'API_SERVICE_CREDENTIAL',
      'AUTH_SECRET',
      'NEXTAUTH_SECRET',
      'DISCORD_CLIENT_SECRET',
    ],
    censor: '[REDACTED]',
  },
  serializers: {
    // Un message ou une stack arbitraire peut contenir un secret.
    err: () => ({ type: 'Error' }),
    req: (request: { method?: string; url?: string; id?: string }) => ({
      method: request.method,
      path: request.url?.split('?')[0],
      id: request.id,
    }),
  },
};

export function createLogger(level = 'info', destination?: DestinationStream) {
  const options = { ...loggerOptions, level };
  return destination ? pino(options, destination) : pino(options);
}
