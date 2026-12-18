import 'server-only';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

/** Photo de profil : 10 Mo au plus, comme le site actuel. */
export const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

/** Formats acceptés, reconnus à leurs premiers octets (jamais au nom ni au type annoncé). */
export function sniffImage(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const at = (i: number) => bytes[i];
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'image/png';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Photo de profil en PNG de 512 px au plus, orientée et sans métadonnées (`backend/app.py`,
 * `upload_avatar`). `null` si ce n'est pas une véritable image JPG, PNG ou WebP.
 */
export async function processAvatar(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_AVATAR_BYTES || !sniffImage(bytes)) return null;
  try {
    const png = await sharp(bytes, { limitInputPixels: 16_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
    return {
      bytes: new Uint8Array(png),
      type: 'image/png',
      hash: createHash('sha256').update(png).digest('hex').slice(0, 16),
    };
  } catch {
    return null;
  }
}
