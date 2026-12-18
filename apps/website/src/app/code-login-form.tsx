'use client';

import { useActionState } from 'react';

import { signInWithAccessCode, type CodeLoginState } from './auth-actions';

const initial: CodeLoginState = { error: null };

/** Connexion par code d'accès, pour les personnes extérieures au serveur Discord. */
export function CodeLoginForm() {
  const [state, action, pending] = useActionState(signInWithAccessCode, initial);
  return (
    <form action={action}>
      <label>
        Pseudo
        <input name="loginName" autoComplete="username" required minLength={3} maxLength={40} />
      </label>
      <label>
        Code d’accès
        <input
          name="accessCode"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? 'Connexion…' : 'Entrer avec un code'}
      </button>
      {state.error ? <p role="alert">{state.error}</p> : null}
    </form>
  );
}
