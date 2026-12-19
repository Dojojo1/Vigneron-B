// Montée de grade groupée (ADR 0012) : emoji du ticket perso et annonce unique des promus.
// Pur, sans base : utilisé par le serveur et par l'aperçu de la page Quotas & grades.

/** Emplacement de la liste des promus dans le message réglé par le propriétaire. */
export const PROMOTIONS_TAG = '{promotions}';

/** Message proposé tant que le propriétaire n'a pas enregistré le sien. */
export const DEFAULT_PROMOTION_MESSAGE = [
  '╔════════════════ 🍇 Marlowe Vineyard 🍷 ════════════════╗',
  '',
  '📢・ANNONCE DES PROMOTIONS',
  'Bonjour à tous,',
  '',
  'Voici les promotions de la semaine !',
  '',
  'Le vignoble évolue, et certains d’entre vous franchissent aujourd’hui une nouvelle étape grâce à leur investissement et à leur travail quotidien. 🌿',
  '',
  '━━━━━━━━━━━━━━━━━━━━',
  '',
  PROMOTIONS_TAG,
  '',
  '━━━━━━━━━━━━━━━━━━━━',
  '',
  '🎉 Félicitations à tous les promus !',
  'Continuez à faire vivre le vignoble avec sérieux, motivation et détermination.',
  '',
  '📌・RAPPELS IMPORTANTS',
  '',
  'Si vous ne souhaitez pas monter en grade, merci de me mentionner dans votre ticket personnel.',
  'Si vous pensez être éligible à une promotion et que votre nom ne figure pas dans cette annonce, merci également de me mentionner dans votre ticket.',
  'N’oubliez pas de récupérer vos bouteilles dans vos anciens conteneurs. Pensez à solliciter un responsable afin de vérifier qu’il ne vous reste aucun stock.',
  '',
  'Bon travail à tous ! 🍇',
  '',
  // Espaces réglés à l'œil sur Discord : chaque titre centré sous son nom.
  '   🍷 ・Erwan Valmora' + ' '.repeat(22) + '🍷 ・Mr Carter',
  'Patron | Marlowe Vineyard' + ' '.repeat(6) + 'Co-Patron | Marlowe Vineyard',
].join('\n');

const EMOJI =
  /^\s*((?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*)/u;

/** Emoji en tête d'un nom (« 🍷・Chef de Culture » → « 🍷 ») ; null : aucun. */
export function leadingEmoji(name: string | null | undefined): string | null {
  return EMOJI.exec(name ?? '')?.[1] ?? null;
}

/** Nom du grade sans emoji ni séparateur de tête (« 🍷・Chef de Culture » → « Chef de Culture »). */
export function gradeLabel(name: string): string {
  return name.replace(/^[^\p{L}\p{N}]+/u, '').trim() || name.trim();
}

/** Emoji du ticket d'un grade : réglé, sinon celui de sa catégorie, de son rôle ou de son nom. */
export function ticketEmoji(
  grade: { name: string; ticketEmoji?: string | null },
  roleName?: string | null,
  categoryName?: string | null,
): string | null {
  return (
    grade.ticketEmoji ||
    leadingEmoji(categoryName) ||
    leadingEmoji(roleName) ||
    leadingEmoji(grade.name)
  );
}

export interface PromotedPerson {
  name: string;
  discordId: string;
  /** Rang du nouveau grade (0 : le plus haut). */
  order: number;
  grade: string;
  emoji: string | null;
}

/**
 * Liste des promus, par nouveau grade, du plus haut au plus bas :
 * « 🍷・Chef de Culture » puis une mention par ligne. `mention` donne « <@id> » pour Discord,
 * « @Nom » pour l'aperçu.
 */
export function promotionList(
  people: PromotedPerson[],
  mention: (person: PromotedPerson) => string,
): string {
  const groups = new Map<number, PromotedPerson[]>();
  for (const person of people)
    groups.set(person.order, [...(groups.get(person.order) ?? []), person]);
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, members]) => {
      const first = members[0]!;
      const title = `${first.emoji ? `${first.emoji}・` : ''}${gradeLabel(first.grade)}`;
      const names = [...members]
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
        .map(mention);
      return [title, ...names].join('\n');
    })
    .join('\n\n');
}

/** Message final : la liste prend la place de {promotions}, ou se met à la fin s'il manque. */
export function promotionMessage(template: string, list: string): string {
  const text = template.trim() || DEFAULT_PROMOTION_MESSAGE;
  return text.includes(PROMOTIONS_TAG)
    ? text.split(PROMOTIONS_TAG).join(list)
    : `${text}\n\n${list}`;
}
