import 'server-only';
import type { Database } from '@heritage/database';

import { weekDeclaration } from './declaration-store';
import { declarationText, STATEMENT_TABS, type StatementEdit } from './statement';
import { weekBounds } from './views';

/** Page Déclaration (ADR 0009) : relevé du compte collé, vérifié avec les logs, prêt à coller. */

export {
  CATEGORY_MEMORY_KEY,
  declarationKey,
  readCategoryMemory,
  readDeclaration,
  writeCategoryMemory,
  writeDeclaration,
  type StoredDeclaration,
} from './declaration-store';

export async function declarationPage(
  db: Database,
  requested: string | undefined,
  now = new Date(),
) {
  const week = weekBounds(requested, now);
  const { stored, savedAt, rows, lines, missing, inWeek } = await weekDeclaration(db, week);
  const tabs = Object.fromEntries(
    STATEMENT_TABS.map((tab) => [tab, declarationText(tab, lines)]),
  ) as Record<(typeof STATEMENT_TABS)[number], string>;
  return {
    week,
    savedAt: savedAt?.getTime() ?? null,
    outside: stored.rows.length - rows.length,
    lines,
    copy: tabs,
    // Seuls les mouvements de la semaine elle-même manquent vraiment au relevé.
    missing: missing
      .filter((log) => inWeek(log.day))
      .map((log) => ({
        id: log.id,
        day: log.day,
        kind: log.kind,
        amount: log.amount,
        party: log.party,
        text: log.text,
        sourceUrl: log.sourceUrl,
      })),
  };
}
export type DeclarationView = Awaited<ReturnType<typeof declarationPage>>;
export type { StatementEdit };
