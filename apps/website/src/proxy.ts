import { NextResponse, type NextRequest } from 'next/server';

import { readSessionPolicy, SESSION_COOKIE } from './server/session-policy';

/**
 * Avant chaque page :
 * - transmet l'adresse demandée au gabarit, qui en déduit les classes de <body> ;
 * - session glissante, comme le site actuel : tant que la personne revient, son cookie est reposé
 *   pour toute la durée. La vraie date de fin reste en base, prolongée par `checkSession` ; un
 *   cookie dont la session a été fermée ne vaut donc plus rien.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-heritage-path', request.nextUrl.pathname);
  const response = NextResponse.next({ request: { headers } });
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token && request.method === 'GET') {
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: readSessionPolicy().durationMs / 1000,
    });
  }
  return response;
}

export const config = {
  // Pages seulement : ni l'API du bot, ni la connexion (qui pose son propre cookie), ni les
  // fichiers statiques.
  matcher: ['/((?!api/|auth/|_next/|favicon.ico|icon.svg|entry-glass.svg|assets/).*)'],
};
