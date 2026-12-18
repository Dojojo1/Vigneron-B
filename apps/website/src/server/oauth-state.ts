import 'server-only';
import { cookies } from 'next/headers';

import { newToken, sameText, tokenHash } from './secrets';
import { requireDatabase } from './session';

/**
 * Jeton `state` de l'OAuth Discord, comme le site actuel : aléatoire, gardé 10 minutes dans un
 * cookie `httpOnly` limité à `/auth` et, en empreinte, dans la base. Au retour, il doit
 * correspondre aux deux et n'est utilisable qu'une fois.
 */
const STATE_COOKIE = 'heritage_oauth';
const STATE_PATH = '/auth';
const STATE_SECONDS = 600;

export async function issueOAuthState() {
  const state = newToken();
  const now = new Date();
  const prisma = requireDatabase();
  await prisma.$transaction([
    prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.oAuthState.create({
      data: { hash: tokenHash(state), expiresAt: new Date(now.getTime() + STATE_SECONDS * 1000) },
    }),
  ]);
  (await cookies()).set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: STATE_PATH,
    maxAge: STATE_SECONDS,
  });
  return state;
}

/** Vrai si `received` est l'état émis à ce navigateur et encore valable ; il est consommé. */
export async function consumeOAuthState(received: string | null) {
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value;
  jar.delete({ name: STATE_COOKIE, path: STATE_PATH });
  if (!expected || !received || received.length > 128 || !sameText(expected, received)) {
    return false;
  }
  const { count } = await requireDatabase().oAuthState.deleteMany({
    where: { hash: tokenHash(received), expiresAt: { gt: new Date() } },
  });
  return count === 1;
}
