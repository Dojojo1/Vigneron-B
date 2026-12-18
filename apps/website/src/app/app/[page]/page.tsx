import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Fragment } from 'react';

import { findPage, isPageId } from '@/server/pages';
import { requireMember } from '@/server/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>;
}): Promise<Metadata> {
  const page = findPage((await params).page);
  return { title: `${page?.label ?? 'Le domaine'} — L’Héritage` };
}

/**
 * Une page du domaine : bandeau du haut (static/index.html, `.hero`) puis contenu. Les contenus
 * arrivent page par page (phases 4 et 5) ; d'ici là, un encart l'annonce.
 */
export default async function DomainPage({ params }: { params: Promise<{ page: string }> }) {
  const id = (await params).page;
  if (!isPageId(id)) notFound();
  await requireMember(id);
  const page = findPage(id)!;

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">
            DOMAINE
            <br />
            ALLIANCES
            <br />
            RÉCUPÉRATION
            <br />
            INFLUENCE
          </p>
          <h1 id="page-title">
            {id === 'overview' ? (
              <>
                L’HÉRITAGE<span className="domain-subtitle">— LE DOMAINE —</span>
              </>
            ) : page.title.length > 1 ? (
              <>
                {page.title.map((line, index) => (
                  <Fragment key={line}>
                    {index > 0 ? <br /> : null}
                    {line}
                  </Fragment>
                ))}
                <span>.</span>
              </>
            ) : (
              page.title[0]
            )}
          </h1>
          <p className="hero-subtitle" id="page-subtitle">
            {page.subtitle}
          </p>
        </div>
        <span className="hero-caption">
          03 — Après minuit <span>—</span>
        </span>
      </section>
      <div id="page-announcement" className="visually-hidden" role="status" aria-live="polite">
        Page ouverte : {page.label}
      </div>
      <section id="content" className="content">
        <div className="night-section-heading">
          <h2>{page.label}</h2>
        </div>
        <section className="panel">
          <p className="empty">
            Cette page arrive bientôt dans la nouvelle version du site.
            <br />
            Le site actuel reste celui utilisé par le domaine.
          </p>
        </section>
      </section>
    </>
  );
}
