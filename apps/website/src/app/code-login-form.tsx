'use client';

import { useActionState } from 'react';

import { signInWithAccessCode, type CodeLoginState } from './auth-actions';

const initial: CodeLoginState = { error: null };

/** Connexion par code d'accès (même formulaire que le site actuel). */
export function CodeLoginForm() {
  const [state, action, pending] = useActionState(signInWithAccessCode, initial);
  return (
    <form id="access-code-login-form" action={action}>
      <label className="field">
        Pseudo de connexion
        <input
          name="loginName"
          required
          minLength={3}
          maxLength={40}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label className="field">
        Code d’accès
        <input
          name="accessCode"
          type="password"
          required
          maxLength={128}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <p id="access-code-login-status" role="alert" hidden={!state.error}>
        {state.error}
      </p>
      <button className="button primary" type="submit" disabled={pending} aria-busy={pending}>
        {pending ? 'Connexion…' : 'Se connecter →'}
      </button>
    </form>
  );
}
