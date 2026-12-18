import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { canOpen, landingPage } from './access';
import { checkSession, type OpenedSession } from './auth-store';
import { readSessionPolicy, SESSION_COOKIE } from './session-policy';
import { getDatabase } from './database';
import type { PageId } from './pages';
import { readAccessRules } from './site-config';

export function requireDatabase() {
  const database = getDatabase();
  if (!database) throw new Error('DATABASE_URL is not configured');
  return database.prisma;
}

export async function readSessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Pose le cookie de session (jamais lisible par la page : `httpOnly`). */
export async function setSessionCookie(session: OpenedSession) {
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: readSessionPolicy().durationMs / 1000,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete({ name: SESSION_COOKIE, path: '/' });
}

/** Membre connecté, relu en base une fois par requête. */
export const currentSession = cache(async () =>
  checkSession(requireDatabase(), await readSessionToken(), readAccessRules(), readSessionPolicy()),
);

/** Session de la requête, ou `null` (base absente comprise) : pour l'accueil, jamais bloquant. */
export async function optionalSession() {
  if (!getDatabase()) return null;
  const session = await currentSession();
  return session.member ? session : null;
}

/** À appeler en tête de chaque page et action protégée. */
export async function requireMember(page?: PageId) {
  const session = await currentSession();
  if (!session.member) {
    // Jamais connecté : simple retour à l'accueil, sans message d'erreur.
    redirect((await readSessionToken()) ? `/?login_error=${session.reason}` : '/');
  }
  if (page && !canOpen(session.access, page)) {
    redirect(`/app/${landingPage(session.access)}?refus=1`);
  }
  return session;
}
