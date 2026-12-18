/** Messages de l'accueil après un échec de connexion (textes du site actuel, `secure.js`). */
const MESSAGES: Record<string, string> = {
  site_access_revoked: 'Ton accès au site a été révoqué par le propriétaire.',
  configuration: 'Connexion Discord en attente de configuration.',
  authorization_expired:
    'L’autorisation Discord a expiré ou a déjà été utilisée. Clique à nouveau sur « Se connecter avec Discord ».',
  membership: 'Ton compte doit appartenir au serveur Discord de L’Héritage pour se connecter.',
  employee_required:
    'La connexion est réservée aux membres qui possèdent le rôle Employé du domaine.',
  roles_pending:
    'Les rôles du serveur ne sont pas encore synchronisés par le bot. Réessaie dans quelques instants.',
  discord_unavailable: 'Discord n’a pas pu être vérifié. Réessaie dans quelques instants.',
  cancelled: 'Connexion annulée. Tu peux recommencer quand tu le souhaites.',
  expired: 'Ton accès individuel a expiré.',
  session: 'Ta session a expiré ou a été révoquée. Connecte-toi à nouveau.',
};

export function loginMessage(reason: string | undefined) {
  if (!reason) return null;
  return MESSAGES[reason] ?? 'Connexion non terminée. Recommence depuis cet accueil.';
}
