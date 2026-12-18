/**
 * Classes de <body> dont dépendent les styles du site actuel : `on-entry` sur l'accueil,
 * `dashboard-active` sur le tableau de bord.
 */
export function bodyClassFor(path: string) {
  if (path === '/') return 'on-entry';
  if (path === '/app/overview') return 'dashboard-active';
  return '';
}
