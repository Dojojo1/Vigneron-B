import { timingSafeEqual } from 'node:crypto';

// Les valeurs manquantes/vides sont toujours refusées, jamais un mode permissif.
export function verifyServiceToken(provided: string | undefined, expected: string): boolean {
  if (!provided || expected.length < 32) return false;
  const actual = Buffer.from(provided);
  const target = Buffer.from(expected);
  return actual.length === target.length && timingSafeEqual(actual, target);
}
