import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signature des échanges avec le bot Python existant (`bot_blanchiment`).
 * Format identique à `backend/bot_bridge.py` du site actuel : HMAC-SHA256 de
 * `METHOD\nPATH\nTIMESTAMP\nNONCE\n` suivi du corps brut, en hexadécimal.
 * Le bot ne doit pas être modifié pour parler au nouveau site (ADR 0002).
 */
export const BOT_PATH = '/internal/bot';
export const MAX_CLOCK_SKEW_SECONDS = 60;

export function signBotRequest(
  secret: string,
  method: string,
  path: string,
  timestamp: string,
  nonce: string,
  body: Uint8Array = new Uint8Array(),
): string {
  return createHmac('sha256', secret)
    .update(`${method}\n${path}\n${timestamp}\n${nonce}\n`, 'utf8')
    .update(body)
    .digest('hex');
}

export type BotSignatureCheck =
  | { ok: true; nonce: string }
  | { ok: false; reason: 'not_configured' | 'malformed' | 'expired' | 'invalid' };

interface SignedRequest {
  method: string;
  path: string;
  headers: Headers;
  body: Uint8Array;
}

/** Vérifie en-têtes, fenêtre de 60 s et signature ; l'anti-rejeu (nonce) reste à la charge de l'appelant. */
export function verifyBotRequest(
  secret: string,
  request: SignedRequest,
  nowSeconds: number = Date.now() / 1000,
): BotSignatureCheck {
  if (secret.length < 32) return { ok: false, reason: 'not_configured' };
  const timestamp = request.headers.get('x-heritage-timestamp') ?? '';
  const nonce = request.headers.get('x-heritage-nonce') ?? '';
  const supplied = request.headers.get('x-heritage-signature') ?? '';
  if (
    !/^[0-9]{1,12}$/.test(timestamp) ||
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !/^[a-f0-9]{64}$/.test(supplied)
  ) {
    return { ok: false, reason: 'malformed' };
  }
  if (Math.abs(nowSeconds - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: 'expired' };
  }
  const expected = signBotRequest(
    secret,
    request.method,
    request.path,
    timestamp,
    nonce,
    request.body,
  );
  const matches = timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(supplied, 'hex'));
  return matches ? { ok: true, nonce } : { ok: false, reason: 'invalid' };
}
