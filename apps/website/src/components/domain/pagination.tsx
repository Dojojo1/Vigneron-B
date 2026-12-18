'use client';

import type { Pagination } from '@/server/domain/views';

import { useQueryUpdate } from './use-query';

/** Pagination du site actuel (static/app.js, `pagination`), gardée dans l'adresse. */
export function ListPagination({ page, param = 'offset' }: { page: Pagination; param?: string }) {
  const update = useQueryUpdate();
  if (page.total <= page.limit) return null;
  return (
    <div className="list-pagination" aria-label="Pagination">
      <span>
        {page.offset + 1}–{Math.min(page.offset + page.limit, page.total)} sur {page.total}
      </span>
      <button
        className="button glass"
        type="button"
        disabled={!page.offset}
        onClick={() => update({ [param]: String(Math.max(0, page.offset - page.limit)) })}
      >
        ← Précédent
      </button>
      <button
        className="button glass"
        type="button"
        disabled={!page.hasMore}
        onClick={() => update({ [param]: String(page.offset + page.limit) })}
      >
        Suivant →
      </button>
    </div>
  );
}
