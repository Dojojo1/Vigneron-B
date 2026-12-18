import { loginMessage } from '@/server/login-messages';

import { CodeLoginForm } from './code-login-form';

// Page provisoire : la direction artistique du site actuel (verre, nuit, animations) sera reprise à
// l'identique à l'étape suivante de la phase 2 (docs/PLAN.md). Ici, seule la connexion fonctionne.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ login_error?: string | string[] }>;
}) {
  const { login_error: reason } = await searchParams;
  const message = loginMessage(typeof reason === 'string' ? reason : undefined);
  return (
    <main>
      <h1>L’Héritage</h1>
      <p>Nouvelle version en construction. Le site actuel reste celui utilisé par le domaine.</p>
      {message ? <p role="alert">{message}</p> : null}
      <p>
        <a href="/auth/start">Se connecter avec Discord</a>
      </p>
      <CodeLoginForm />
    </main>
  );
}
