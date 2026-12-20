import { Fragment } from 'react';

import type { Page } from '@/server/pages';

import { LightModeToggle, NavigationEditToggle } from './hero-toggles';

/** Bandeau du haut de chaque page (static/index.html, `.hero`), avec l'état du bot. */
export function Hero({
  page,
  bot,
}: {
  page: Page;
  bot: { enabled: boolean; online: boolean } | null;
}) {
  const status = !bot
    ? 'Vérification du bot…'
    : !bot.enabled
      ? 'État du bot indisponible'
      : bot.online
        ? 'Bot connecté'
        : 'Bot déconnecté';
  return (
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
          {page.id === 'overview' ? (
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
      <div className="hero-pills">
        <NavigationEditToggle />
        <LightModeToggle />
        <span
          id="overview-bot-status"
          role="status"
          title={status}
          data-connection={
            status === 'Bot connecté'
              ? 'online'
              : status === 'Bot déconnecté'
                ? 'offline'
                : 'unknown'
          }
        >
          {status}
        </span>
      </div>
    </section>
  );
}

/** Encart d'une page sans contenu (static/secure.js, `failPage`). */
export function PageMessage({ title, message }: { title: string; message: string }) {
  return (
    <section className="panel secure-message">
      <p className="eyebrow">LES AFFAIRES RESTENT EN FAMILLE</p>
      <h2>{title}</h2>
      <p>{message}</p>
    </section>
  );
}
