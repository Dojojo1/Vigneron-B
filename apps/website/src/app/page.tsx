import { EntryScreen } from '@/components/entry-screen';
import { landingPage } from '@/server/access';
import { loginMessage } from '@/server/login-messages';
import { optionalSession } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Accueil : connexion Discord ou par code, avec l'apparence du site actuel. */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ login_error?: string | string[] }>;
}) {
  const { login_error: reason } = await searchParams;
  const session = await optionalSession();
  // Déjà connecté : le bouton ouvre le domaine, avec le texte du site actuel.
  const enter = session
    ? landingPage(session.access) === 'overview'
      ? 'ACCÉDER AU TABLEAU DE BORD'
      : 'RETROUVER MON REGISTRE'
    : null;
  return (
    <EntryScreen
      message={loginMessage(typeof reason === 'string' ? reason : undefined)}
      enterLabel={enter}
    />
  );
}
