'use server';

import { redirect } from 'next/navigation';

import { landingPage } from '@/server/access';
import { endSession, signInWithCode } from '@/server/auth-store';
import { readSessionPolicy } from '@/server/session-policy';
import { loginThrottle } from '@/server/login-throttle';
import {
  clearSessionCookie,
  readSessionToken,
  requireDatabase,
  setSessionCookie,
} from '@/server/session';
import { readAccessRules } from '@/server/site-config';

export interface CodeLoginState {
  error: string | null;
}

const DENIED = 'Pseudo ou code d’accès incorrect, expiré ou révoqué.';

/** Connexion par code d'accès (formulaire de l'accueil). */
export async function signInWithAccessCode(
  _previous: CodeLoginState,
  form: FormData,
): Promise<CodeLoginState> {
  const loginName = String(form.get('loginName') ?? '').trim();
  const code = String(form.get('accessCode') ?? '').trim();
  if (loginThrottle.blocked(loginName)) {
    return { error: 'Trop de tentatives de connexion. Patiente avant de réessayer.' };
  }
  const session = await signInWithCode(
    requireDatabase(),
    loginName,
    code,
    readAccessRules(),
    readSessionPolicy(),
    { previousToken: await readSessionToken() },
  );
  if (!session) {
    loginThrottle.failed(loginName);
    return { error: DENIED };
  }
  loginThrottle.succeeded(loginName);
  await setSessionCookie(session);
  redirect(`/app/${landingPage(session.access)}`);
}

export async function signOut() {
  await endSession(requireDatabase(), await readSessionToken());
  await clearSessionCookie();
  redirect('/');
}
