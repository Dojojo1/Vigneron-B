/**
 * Pages du site, dans l'ordre du menu du site actuel (`const pages` de `static/app.js`). Les droits
 * du Conseil des Accès portent sur ces identifiants : ils ne changent pas pendant la migration.
 */
export const PAGES = [
  { id: 'overview', label: 'Tableau de bord', kind: 'private' },
  { id: 'sales', label: 'Gestion Blanchiments', kind: 'private' },
  { id: 'machines', label: 'Gestion Machines', kind: 'private' },
  { id: 'tombola', label: 'Véhicule tombola', kind: 'private' },
  { id: 'history', label: 'Historique', kind: 'private' },
  { id: 'stats', label: 'Statistiques', kind: 'private' },
  { id: 'rankings', label: 'Classements', kind: 'private' },
  { id: 'journal', label: 'Journal permanent', kind: 'private' },
  { id: 'logs', label: 'Logs', kind: 'private' },
  { id: 'team', label: 'Équipe', kind: 'private' },
  { id: 'profile', label: 'Mon Registre', kind: 'member' },
  { id: 'council', label: 'Le Conseil des Accès', kind: 'supreme' },
] as const;

export type PageId = (typeof PAGES)[number]['id'];

const ids = new Set<string>(PAGES.map((page) => page.id));

export function isPageId(value: string): value is PageId {
  return ids.has(value);
}
