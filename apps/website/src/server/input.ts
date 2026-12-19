/** Texte reçu d'un formulaire (action du site) : nettoyé et coupé à `max` ; autre chose : vide. */
export const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
