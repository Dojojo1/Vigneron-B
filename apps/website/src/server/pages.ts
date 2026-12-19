/**
 * Pages du site, dans l'ordre du menu du site actuel (`const pages` de `static/app.js`). Les droits
 * du Conseil des Accès portent sur ces identifiants : ils ne changent pas pendant la migration.
 * `title` : lignes du grand titre (le point final est ajouté à l'affichage), `icon` : icône du menu.
 */
export const PAGES = [
  {
    id: 'overview',
    label: 'Tableau de bord',
    kind: 'private',
    icon: 'home',
    title: ['L’HÉRITAGE'],
    subtitle: 'Tradition · Passion · Excellence',
  },
  {
    id: 'sales',
    label: 'Gestion Blanchiments',
    kind: 'private',
    icon: 'sales',
    title: ['Les dossiers', 'du domaine'],
    subtitle: 'Chaque affaire a son histoire. Gardons le fil.',
  },
  {
    id: 'machines',
    label: 'Gestion Machines',
    kind: 'private',
    icon: 'machines',
    title: ['Le temps fait', 'son œuvre'],
    subtitle: 'Un cycle de 4 h 45. Chaque récupération compte.',
  },
  {
    id: 'tombola',
    label: 'Véhicule tombola',
    kind: 'private',
    icon: 'tombola',
    title: ['Le goût', 'du privilège'],
    subtitle: 'Les véhicules du domaine. Des achats aux paiements.',
  },
  {
    id: 'history',
    label: 'Historique',
    kind: 'private',
    icon: 'history',
    title: ['La mémoire', 'des affaires'],
    subtitle: 'Les mouvements du domaine, dans les moindres détails.',
  },
  {
    id: 'stats',
    label: 'Statistiques',
    kind: 'private',
    icon: 'sales',
    title: ['Les chiffres', 'du domaine'],
    subtitle: 'L’organisation aujourd’hui. La liberté demain.',
  },
  {
    id: 'rankings',
    label: 'Classements',
    kind: 'private',
    icon: 'gain',
    title: ['Les artisans', 'du domaine'],
    subtitle: 'Les lancements de la semaine et du domaine.',
  },
  {
    id: 'journal',
    label: 'Journal permanent',
    kind: 'private',
    icon: 'history',
    title: ['La mémoire', 'du domaine'],
    subtitle: 'Les actions restent dans le registre.',
  },
  {
    id: 'logs',
    label: 'Logs',
    kind: 'private',
    icon: 'history',
    title: ['Les traces', 'du domaine'],
    subtitle: 'Les messages du bot seront conservés ici.',
  },
  {
    id: 'staff',
    label: 'Employés',
    kind: 'private',
    icon: 'team',
    title: ['Les gens', 'du domaine'],
    subtitle: 'Chaque employé, son grade, son parcours.',
  },
  {
    id: 'quotas',
    label: 'Quotas & grades',
    kind: 'private',
    icon: 'gain',
    title: ['Le travail', 'récompensé'],
    subtitle: 'Les quotas de la semaine et les montées de grade.',
  },
  {
    id: 'recruitment',
    label: 'Recrutements',
    kind: 'private',
    icon: 'team',
    title: ['La famille', 's’agrandit'],
    subtitle: 'Qui a recruté qui, et qui est resté.',
  },
  {
    id: 'accounting',
    label: 'Comptabilité',
    kind: 'private',
    icon: 'sales',
    title: ['Les comptes', 'du domaine'],
    subtitle: 'Ventes, factures, transferts et primes de la semaine.',
  },
  {
    id: 'declaration',
    label: 'Déclaration',
    kind: 'private',
    icon: 'history',
    title: ['La déclaration', 'de la semaine'],
    subtitle: 'Le relevé du compte, vérifié et prêt à coller.',
  },
  {
    id: 'grades',
    label: 'Réglages des grades',
    kind: 'private',
    icon: 'gain',
    title: ['Grades', 'et primes'],
    subtitle: 'Les quotas, les primes et les montées de chaque grade.',
  },
  {
    id: 'team',
    label: 'Équipe',
    kind: 'private',
    icon: 'team',
    title: ['Les visages', 'de la famille'],
    subtitle: 'La confiance se cultive. La loyauté se reconnaît.',
  },
  {
    id: 'profile',
    label: 'Mon Registre',
    kind: 'member',
    icon: 'team',
    title: ['Mon Registre'],
    subtitle: '',
  },
  {
    id: 'council',
    label: 'Le Conseil des Accès',
    kind: 'supreme',
    icon: 'machines',
    title: ['Le Conseil des Accès'],
    subtitle: '',
  },
] as const;

export type Page = (typeof PAGES)[number];
export type PageId = Page['id'];

const byId = new Map<string, Page>(PAGES.map((page) => [page.id, page]));

export function isPageId(value: string): value is PageId {
  return byId.has(value);
}

export function findPage(id: string): Page | undefined {
  return byId.get(id);
}
