import { describe, expect, it } from 'vitest';

import {
  DECOY_CODE_HASH,
  hashAccessCode,
  newAccessCode,
  newToken,
  sameText,
  tokenHash,
  verifyAccessCode,
} from './secrets';

// Empreinte calculée par le site actuel (Python, hashlib.scrypt) pour un code factice.
const PYTHON_HASH =
  'scrypt$0123456789abcdef0123456789abcdef$4cf788e0504693f90d1d206757d85ef90b9ab0ab185dccb4c72f90e593f97a7c';

describe('access codes', () => {
  it('reads the fingerprints written by the current site', async () => {
    await expect(verifyAccessCode('HER-test-code', PYTHON_HASH)).resolves.toBe(true);
    await expect(verifyAccessCode('HER-other-code', PYTHON_HASH)).resolves.toBe(false);
  });

  it('writes the same format as the current site', async () => {
    const salt = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
    await expect(hashAccessCode('HER-test-code', salt)).resolves.toBe(PYTHON_HASH);
    const fresh = await hashAccessCode('HER-test-code');
    expect(fresh).not.toBe(PYTHON_HASH);
    await expect(verifyAccessCode('HER-test-code', fresh)).resolves.toBe(true);
  });

  it('never accepts the decoy or a malformed fingerprint', async () => {
    await expect(verifyAccessCode('', DECOY_CODE_HASH)).resolves.toBe(false);
    await expect(verifyAccessCode('x', 'bcrypt$00$00')).resolves.toBe(false);
    await expect(verifyAccessCode('x', 'scrypt$zz$00')).resolves.toBe(false);
  });

  it('creates codes like the current site', () => {
    expect(newAccessCode()).toMatch(/^HER-[A-Za-z0-9_-]{32}$/);
  });
});

describe('session tokens', () => {
  it('stores a SHA-256 fingerprint, never the token', () => {
    expect(tokenHash('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{54}$/);
    expect(newToken()).not.toBe(token);
  });

  it('compares texts of different lengths safely', () => {
    expect(sameText('abc', 'abc')).toBe(true);
    expect(sameText('abc', 'abcd')).toBe(false);
  });
});
