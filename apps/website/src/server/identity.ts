/**
 * Nom affiché (`backend/identity.py`) : un membre Discord garde son pseudo du serveur ; seul un
 * accès par code peut choisir son nom dans « Mon Registre ».
 */
export function customNameAllowed(member: { id: string; loginName?: string | null }) {
  return member.id.startsWith('guest-') || Boolean(member.loginName);
}

export function memberName(member: {
  id: string;
  username: string;
  displayName: string | null;
  loginName?: string | null;
}) {
  return (customNameAllowed(member) ? member.displayName : null) || member.username;
}
