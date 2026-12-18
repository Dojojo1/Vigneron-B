import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * Jetons et codes d'accès. Formats identiques au site actuel : les sessions et les codes pourront
 * être repris tels quels par le script de transfert (phase 6).
 */

/** Jeton de session ou d'état OAuth : aléatoire, envoyé une seule fois au navigateur. */
export function newToken(bytes = 40) {
  return randomBytes(bytes).toString('base64url');
}

/** Empreinte gardée en base à la place du jeton (SHA-256 en hexadécimal). */
export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/** Comparaison en temps constant de deux textes. */
export function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// scrypt : environ 16 Mio de mémoire, sel individuel (mêmes réglages que le site actuel).
const SCRYPT = { N: 2 ** 14, r: 8, p: 5, maxmem: 64 * 1024 * 1024 } as const;
const KEY_LENGTH = 32;

function derive(code: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(code, salt, KEY_LENGTH, SCRYPT, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** Empreinte d'un code d'accès : `scrypt$<sel hex>$<empreinte hex>`. */
export async function hashAccessCode(code: string, salt = randomBytes(16)) {
  return `scrypt$${salt.toString('hex')}$${(await derive(code, salt)).toString('hex')}`;
}

/** Empreinte factice : vérifiée quand le nom n'existe pas, pour ne pas répondre plus vite. */
export const DECOY_CODE_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(32)}`;

export async function verifyAccessCode(code: string, encoded: string) {
  const [scheme, salt, digest] = encoded.split('$');
  if (scheme !== 'scrypt' || !salt || !digest || !/^[0-9a-f]+$/.test(salt + digest)) return false;
  const key = await derive(code, Buffer.from(salt, 'hex'));
  const expected = Buffer.from(digest, 'hex');
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Nouveau code d'accès, montré une seule fois à l'administrateur. */
export function newAccessCode() {
  return `HER-${randomBytes(24).toString('base64url')}`;
}
