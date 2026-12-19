import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PROMOTION_MESSAGE,
  gradeLabel,
  leadingEmoji,
  promotionList,
  promotionMessage,
  ticketEmoji,
} from './promotion';

describe('grouped promotion', () => {
  it('reads the emoji in front of a role, category or grade name', () => {
    expect(leadingEmoji('🍷・Chef de Culture')).toBe('🍷');
    expect(leadingEmoji('🧺| Ouvrier Viticole')).toBe('🧺');
    expect(leadingEmoji('🕵️‍♂️ RH')).toBe('🕵️‍♂️');
    expect(leadingEmoji('Saisonnier')).toBeNull();
    expect(gradeLabel('🍷・Chef de Culture')).toBe('Chef de Culture');
    expect(ticketEmoji({ name: 'Saisonnier', ticketEmoji: '🍇' }, '🍷 x', '🧺 y')).toBe('🍇');
    expect(ticketEmoji({ name: 'Saisonnier' }, '🍷 x', '🧺 y')).toBe('🧺');
    expect(ticketEmoji({ name: 'Saisonnier' }, '🍷 x', 'Tickets')).toBe('🍷');
    expect(ticketEmoji({ name: '🍇 Saisonnier' }, null, null)).toBe('🍇');
  });

  it('groups the promoted people by new grade, highest first', () => {
    const list = promotionList(
      [
        { name: 'Zoé', discordId: '3', order: 1, grade: 'Ouvrier Viticole', emoji: '🧺' },
        { name: 'Pepe', discordId: '2', order: 0, grade: 'Chef de Culture', emoji: '🍷' },
        { name: 'Ana', discordId: '1', order: 0, grade: 'Chef de Culture', emoji: '🍷' },
      ],
      (person) => `<@${person.discordId}>`,
    );
    expect(list).toBe('🍷・Chef de Culture\n<@1>\n<@2>\n\n🧺・Ouvrier Viticole\n<@3>');
  });

  it('puts the list in place of {promotions}, or at the end', () => {
    expect(promotionMessage('Bonjour\n{promotions}\nFin', 'A')).toBe('Bonjour\nA\nFin');
    expect(promotionMessage('Bonjour', 'A')).toBe('Bonjour\n\nA');
    expect(promotionMessage('  ', 'A')).toBe(
      DEFAULT_PROMOTION_MESSAGE.replace('{promotions}', 'A'),
    );
  });
});
