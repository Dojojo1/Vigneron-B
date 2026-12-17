const snowflake = /^\d{17,20}$/;

/** Règles d'accès lues dans la configuration privée du site (comme le site actuel). */
export interface AccessRules {
  /** Rôle Discord exigé pour se connecter (« Employé ») ; sans lui, aucun accès n'est retiré. */
  employeeRoleId: string | null;
  /** Administrateur Suprême (propriétaire) : accès total, jamais coupé. */
  ownerId: string | null;
}

export function readAccessRules(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): AccessRules {
  const read = (name: string) => {
    const value = environment[name]?.trim() ?? '';
    return snowflake.test(value) ? value : null;
  };
  return {
    employeeRoleId: read('DISCORD_EMPLOYEE_ROLE_ID'),
    ownerId: read('SITE_OWNER_DISCORD_ID'),
  };
}
