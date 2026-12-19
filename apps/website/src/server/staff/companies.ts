import { nameKey } from './parse';
import type { DeductibleCategory } from './statement';

/**
 * Entreprises du serveur, d'après les salons Discord (liste validée par le propriétaire le
 * 2026-12-19). Sert à deviner la catégorie d'une dépense déductible quand le libellé ou le log nomme
 * l'entreprise payée. Sans catégorie : le propriétaire choisit ligne par ligne (le site retient).
 */
export interface Company {
  name: string;
  group: string;
  category: DeductibleCategory | null;
  /** Autres façons de l'écrire dans un libellé (déjà en minuscules, sans accents). */
  aliases?: readonly string[];
}

const ESSENCE: DeductibleCategory = 'Essence';
const FARM: DeductibleCategory = 'Achats produits Farm (dont frais de livraison)';
const MEALS: DeductibleCategory = 'Paniers repas / menus employés (50 %)';
const GARAGE: DeductibleCategory = 'Contrats Garage';

const group = (
  name: string,
  category: DeductibleCategory | null,
  names: readonly (string | [string, readonly string[]])[],
): Company[] =>
  names.map((entry) =>
    typeof entry === 'string'
      ? { name: entry, group: name, category }
      : { name: entry[0], group: name, category, aliases: entry[1] },
  );

export const COMPANIES: readonly Company[] = [
  ...group('LTD', ESSENCE, [
    'LTD Mirror Park',
    'LTD Sandy Shores',
    'LTD Paleto Bay',
    'LTD Cayo',
    'LTD Little Seoul',
    'LTD Grove Street',
    'LTD Strawberry',
    'LTD Roxwood',
  ]),
  ...group('Night', null, [
    'Bahama Mamas',
    'Cayo Beach',
    'Club 77',
    'Pacific Bluffs',
    'Hen House',
    'Unicorn',
    'Grapeseed Pub',
    'Yellow Jack',
    'Burning Bush',
  ]),
  ...group('Fast Food', MEALS, [
    ['Horny’s', ['horny', 'hornys']],
    'Burger Shot Nord',
    'Pizzeria',
    ['Umami Restaurant', ['umami']],
    ['Cayo Fish & Chips', ['fish chips', 'cayo fish']],
    'Linterna',
    'Casa del Gusto',
  ]),
  ...group('Artistique', null, [
    'Rockford Records',
    'Shashin Sutajio',
    'Weazel News',
    'YouRadio',
    'CNT',
    'Favelas Records',
    'Atelier Komori',
    'Cayo News',
    'News 24',
  ]),
  ...group('Automobile', GARAGE, [
    'Paleto Garage',
    'Cayo Garage',
    ['LS Custom', ['lsc', 'ls customs']],
    ['Benny’s', ['benny', 'bennys']],
    'Harmony Repairs',
    'Sandy Repairs',
  ]),
  ...group('Farm', FARM, [
    'Abattoir',
    'Ferme Cayo',
    'Ferme Paleto',
    'Ferme Roxwood',
    'Cayo Cigare',
    'Post-Op',
    'LD Organics',
    ['Bean Ice Cream', ['bean']],
    ['Loup Blanc Pressing', ['loup blanc']],
    ['Horizon & Biotech', ['horizon']],
    'Brat Industry',
    ['Rogers & Scrap', ['rogers']],
  ]),
  ...group('Farm', ESSENCE, ['Globe Oil', 'Oil Roxwood']),
  ...group('Farm', 'Matière première spécifique validée (ex. fleurs WWI Bella Flora)', [
    'Bella Flora',
  ]),
  ...group('Farm', null, ['Vigneron']),
  ...group('Gruppe 6', 'Formation Gruppe 6', [['Équipe G6', ['g6', 'gruppe 6']]]),
  ...group('Public', null, ['D.O.T.']),
  ...group('Service', null, [
    'Concessionnaire voiture',
    'Concessionnaire moto',
    'Concessionnaire bateau',
    'LS Avocat',
    'Agence Immobilière',
    'Elegance Déco',
    'Eclatéa Design',
    'Terra Home Déco',
    'Los Santos Events',
    'Nyrex Creative',
    'Salle Arcade',
    'Roxwood Network',
  ]),
  ...group('Service', "Police d'assurance", [['Safeguard Assurance', ['safeguard']]]),
];

/** Minuscules, sans accents ni ponctuation : « Horny’s » → « horny s ». */
export function companyWords(text: string) {
  return nameKey(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const KEYS = COMPANIES.map((company) => ({
  company,
  keys: [companyWords(company.name), ...(company.aliases ?? [])],
}));

/** Entreprise nommée dans un texte (libellé, entreprise du log), la plus précise d'abord. */
export function findCompany(text: string): Company | null {
  const words = ` ${companyWords(text)} `;
  let best: { company: Company; length: number } | null = null;
  for (const { company, keys } of KEYS) {
    for (const key of keys) {
      if (words.includes(` ${key} `) && (!best || key.length > best.length)) {
        best = { company, length: key.length };
      }
    }
  }
  return best?.company ?? null;
}
