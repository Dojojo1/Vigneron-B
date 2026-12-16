import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { signBotRequest, verifyBotRequest } = await import('./signature.js');

const SECRET = 'test-secret-of-at-least-32-characters!!';
const NOW = 1765900000;
const encoder = new TextEncoder();

// Valeurs calculées par `backend.bot_bridge.signature` du site Python actuel (Vigneron-B-propre).
const PYTHON_VECTORS = [
  {
    method: 'POST',
    path: '/internal/bot/events',
    nonce: '0123456789abcdef0123456789abcdef',
    body: '{"kind":"ready","note":"é"}',
    expected: '1c3ec2cd0bf9aca01ad9f37a0db9df8297bbd6922e7f2fd935b368d0e0d8854f',
  },
  {
    method: 'GET',
    path: '/internal/bot/commands',
    nonce: 'fedcba9876543210fedcba9876543210',
    body: '',
    expected: '57953f1328d20423300ac735e2926cc581fca8e3faa47c6ac22bcf1843d6fd1b',
  },
];

function signedHeaders(signature: string, nonce: string, timestamp = String(NOW)) {
  return new Headers({
    'x-heritage-timestamp': timestamp,
    'x-heritage-nonce': nonce,
    'x-heritage-signature': signature,
  });
}

describe('signature du bot', () => {
  it.each(PYTHON_VECTORS)('reproduit le site Python pour $method $path', (vector) => {
    const signature = signBotRequest(
      SECRET,
      vector.method,
      vector.path,
      String(NOW),
      vector.nonce,
      encoder.encode(vector.body),
    );
    expect(signature).toBe(vector.expected);
  });

  it('accepte une requête signée par le bot', () => {
    const [vector] = PYTHON_VECTORS;
    const result = verifyBotRequest(
      SECRET,
      {
        method: vector!.method,
        path: vector!.path,
        headers: signedHeaders(vector!.expected, vector!.nonce),
        body: encoder.encode(vector!.body),
      },
      NOW,
    );
    expect(result).toEqual({ ok: true, nonce: vector!.nonce });
  });

  it('refuse un corps modifié', () => {
    const [vector] = PYTHON_VECTORS;
    const result = verifyBotRequest(
      SECRET,
      {
        method: vector!.method,
        path: vector!.path,
        headers: signedHeaders(vector!.expected, vector!.nonce),
        body: encoder.encode('{"kind":"ready"}'),
      },
      NOW,
    );
    expect(result).toEqual({ ok: false, reason: 'invalid' });
  });

  it('refuse une requête de plus de 60 secondes', () => {
    const [vector] = PYTHON_VECTORS;
    const result = verifyBotRequest(
      SECRET,
      {
        method: vector!.method,
        path: vector!.path,
        headers: signedHeaders(vector!.expected, vector!.nonce),
        body: encoder.encode(vector!.body),
      },
      NOW + 61,
    );
    expect(result).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuse des en-têtes mal formés et un secret trop court', () => {
    const request = {
      method: 'GET',
      path: '/internal/bot/commands',
      headers: signedHeaders('zz', 'nonce'),
      body: new Uint8Array(),
    };
    expect(verifyBotRequest(SECRET, request, NOW)).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyBotRequest('court', request, NOW)).toEqual({
      ok: false,
      reason: 'not_configured',
    });
  });
});
