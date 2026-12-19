'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { signOut } from '@/app/auth-actions';
import { saveNavigationOrder } from '@/app/app/shell-actions';

import { useNow } from './browser-state';
import { Icon, type IconName } from './heritage-icons';
import { LiveUpdates } from './live-updates';
import { ShellContext, type ShellTools, type ShellViewer } from './shell-context';

export interface ShellPage {
  id: string;
  label: string;
  icon: IconName;
}

export interface ShellMember extends ShellViewer {
  roleLabel: string;
  /** Texte sous le menu du profil : Discord ou accès individuel. */
  providerNote: string;
}

const dateFormatter = new Intl.DateTimeFormat('fr-BE', {
  dateStyle: 'full',
  timeZone: 'Europe/Brussels',
});
const clockFormatter = new Intl.DateTimeFormat('fr-BE', {
  timeStyle: 'medium',
  timeZone: 'Europe/Brussels',
});

/** Comparaison sans accents ni majuscules, pour la recherche. */
const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

type Panel = 'search' | 'notifications' | 'profile' | null;

/**
 * Cadre de l'espace connecté du site actuel (static/index.html) : menu latéral, barre du haut,
 * pied de page. Les classes et identifiants sont ceux du site actuel : ses styles s'appliquent
 * tels quels.
 */
export function DomainShell({
  member,
  pages,
  reminders,
  children,
}: {
  member: ShellMember;
  pages: readonly ShellPage[];
  /** Lot en cours (rappel quand il est à récupérer) ; `null` sans accès aux machines. */
  reminders: { id: string; finishAt: number } | false | null;
  children: ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const active = path.split('/')[2] ?? '';
  const activePage = pages.find((page) => page.id === active);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState('');
  const [shownPath, setShownPath] = useState(path);
  // Horloge du domaine (heure de Bruxelles), calculée dans le navigateur.
  const now = useNow();
  const controls = useRef<HTMLDivElement>(null);
  const refused = params.get('refus') === '1';
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null);
  const [navigationEdit, setNavigationEdit] = useState(false);
  const [order, setOrder] = useState<readonly ShellPage[] | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const shown = order ?? pages;

  const toast = useCallback((text: string) => setMessage({ text, key: Date.now() }), []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4200);
    return () => clearTimeout(timer);
  }, [message]);
  const tools = useMemo<ShellTools>(
    () => ({ viewer: member, toast, navigationEdit, setNavigationEdit }),
    [member, toast, navigationEdit],
  );

  // Ordre du menu (propriétaire) : enregistré tout de suite, visible par tout le domaine.
  const move = async (next: ShellPage[]) => {
    setOrder(next);
    const known = new Set(next.map((page) => page.id));
    const result = await saveNavigationOrder([
      ...next.map((page) => page.id),
      ...ALL_PAGES.filter((id) => !known.has(id)),
    ]);
    toast(result.ok ? 'Ordre du menu enregistré.' : (result.error ?? 'Enregistrement impossible.'));
    if (result.ok) router.refresh();
    else setOrder(null);
  };
  const shift = (index: number, offset: number) => {
    const target = index + offset;
    if (target < 0 || target >= shown.length) return;
    const next = [...shown];
    [next[index], next[target]] = [next[target]!, next[index]!];
    void move(next);
  };
  const drop = (id: string) => {
    const from = shown.findIndex((page) => page.id === dragged);
    const to = shown.findIndex((page) => page.id === id);
    setDragged(null);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...shown];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    void move(next);
  };
  // Le serveur renvoie le nouvel ordre : l'ordre provisoire n'est plus utile.
  const [shownPages, setShownPages] = useState(pages);
  if (shownPages !== pages) {
    setShownPages(pages);
    setOrder(null);
  }
  const ready = reminders && reminders.finishAt <= (now ?? 0) ? reminders : null;

  // Un changement de page referme le menu mobile et les panneaux.
  if (shownPath !== path) {
    setShownPath(path);
    setMenuOpen(false);
    setPanel(null);
  }

  // Menu qui défile : la page ouverte reste visible dans la liste.
  useEffect(() => {
    document
      .querySelector<HTMLElement>('#navigation a[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // Page refusée : même message que le site actuel, puis l'adresse est nettoyée (le message part).
  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => router.replace(path, { scroll: false }), 4200);
    return () => clearTimeout(timer);
  }, [refused, path, router]);

  // Clic en dehors ou Échap : les panneaux se referment (amélioration).
  useEffect(() => {
    if (!panel && !menuOpen) return;
    const outside = (event: PointerEvent) => {
      if (panel && !controls.current?.contains(event.target as Node)) setPanel(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPanel(null);
      setMenuOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [panel, menuOpen]);

  useEffect(() => {
    document.title = `${activePage?.label ?? 'Le domaine'} — L’Héritage`;
  }, [activePage]);

  const results = query.trim()
    ? pages.filter((page) => fold(page.label).includes(fold(query.trim())))
    : [];

  // Reflet qui suit le pointeur dans le menu, et onde au clic (static/sidebar-motion.js).
  const light = (event: React.PointerEvent<HTMLElement>, ripple: boolean) => {
    if (event.pointerType === 'touch' && !ripple) return;
    const item = (event.target as Element).closest<HTMLElement>('#navigation a');
    if (!item) return;
    const rect = item.getBoundingClientRect();
    item.style.setProperty('--nav-light-x', `${event.clientX - rect.left}px`);
    item.style.setProperty('--nav-light-y', `${event.clientY - rect.top}px`);
    if (!ripple) return;
    item.classList.remove('nav-ripple');
    void item.offsetWidth;
    item.classList.add('nav-ripple');
  };

  return (
    <ShellContext.Provider value={tools}>
      <LiveUpdates />
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'} id="sidebar">
        <Link className="brand midnight-brand" href="/app" aria-label="L’Héritage, accueil">
          <span className="midnight-monogram" aria-hidden="true">
            H
          </span>
          <strong>L’HÉRITAGE</strong>
          <small>APRÈS MINUIT</small>
        </Link>
        <nav
          aria-label="Navigation principale"
          id="navigation"
          onPointerMove={(event) => light(event, false)}
          onPointerDown={(event) => light(event, true)}
          onAnimationEnd={(event) => {
            if (event.animationName === 'heritage-nav-ripple') {
              (event.target as Element).classList.remove('nav-ripple');
            }
          }}
        >
          {navigationEdit && member.supreme ? (
            <p className="navigation-edit-hint">
              Déplace les rubriques, puis termine dans le Conseil des Accès.
            </p>
          ) : null}
          {shown.map((page, index) => {
            const link = (
              <Link
                key={page.id}
                href={`/app/${page.id}`}
                data-page={page.id}
                className={page.id === active ? 'active' : undefined}
                aria-current={page.id === active ? 'page' : undefined}
                draggable={false}
              >
                <Icon name={page.icon} />
                <span>{page.label}</span>
              </Link>
            );
            if (!navigationEdit || !member.supreme) return link;
            return (
              <div
                key={page.id}
                className="navigation-edit-item"
                data-navigation-item={page.id}
                draggable
                onDragStart={(event) => {
                  setDragged(page.id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', page.id);
                }}
                onDragOver={(event) => {
                  if (dragged) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  drop(page.id);
                }}
                onDragEnd={() => setDragged(null)}
              >
                {link}
                <span className="navigation-edit-actions">
                  <button
                    type="button"
                    aria-label={`Monter ${page.label}`}
                    disabled={!index}
                    onClick={() => shift(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Descendre ${page.label}`}
                    disabled={index === shown.length - 1}
                    onClick={() => shift(index, 1)}
                  >
                    ↓
                  </button>
                </span>
              </div>
            );
          })}
        </nav>
      </aside>
      <div
        className={menuOpen ? 'scrim visible' : 'scrim'}
        id="scrim"
        onClick={() => setMenuOpen(false)}
      />
      <main>
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            id="menu-toggle"
            type="button"
            aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={menuOpen}
            aria-controls="sidebar"
            onClick={() => setMenuOpen((open) => !open)}
          >
            ☰
          </button>
          <div className="breadcrumb">
            <span id="home-icon">
              <Icon name="home" />
            </span>{' '}
            Le domaine <span className="slash">/</span>{' '}
            <strong id="breadcrumb">{activePage?.label ?? 'Le domaine'}</strong>
          </div>
          <div className="account-controls" ref={controls}>
            <div className="account-upper">
              <div className="global-search">
                <label>
                  <span aria-hidden="true">⌕</span>
                  <input
                    id="global-search"
                    type="search"
                    placeholder="Rechercher…"
                    aria-label="Rechercher sur le site"
                    autoComplete="off"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setPanel(event.target.value.trim() ? 'search' : null);
                    }}
                    onFocus={() => query.trim() && setPanel('search')}
                  />
                </label>
                <div id="search-results" className="account-popover" hidden={panel !== 'search'}>
                  {results.length > 0 ? (
                    results.map((page) => (
                      <Link
                        key={page.id}
                        className="notification-item"
                        href={`/app/${page.id}`}
                        onClick={() => setQuery('')}
                      >
                        {page.label}
                      </Link>
                    ))
                  ) : (
                    <p>Aucun espace accessible ne correspond.</p>
                  )}
                </div>
              </div>
              <div className="notification-wrap">
                <button
                  id="notifications-toggle"
                  className="account-icon"
                  type="button"
                  aria-label="Notifications"
                  aria-expanded={panel === 'notifications'}
                  onClick={() => setPanel(panel === 'notifications' ? null : 'notifications')}
                >
                  ♧<span id="notification-count">{ready ? '1' : ''}</span>
                </button>
                <section
                  id="notifications-panel"
                  className="account-popover"
                  aria-label="Notifications"
                  hidden={panel !== 'notifications'}
                >
                  {reminders === null ? (
                    <p>Aucun rappel accessible.</p>
                  ) : (
                    <>
                      <h3>Rappels des machines</h3>
                      {ready ? (
                        <Link className="notification-item" href="/app/machines">
                          Lot #{ready.id} à récupérer
                        </Link>
                      ) : (
                        <p>Aucun lot à récupérer pour le moment.</p>
                      )}
                    </>
                  )}
                </section>
              </div>
              <div className="account-wrap">
                <button
                  id="profile-toggle"
                  className="profile-toggle"
                  type="button"
                  aria-expanded={panel === 'profile'}
                  aria-controls="profile-menu"
                  onClick={() => setPanel(panel === 'profile' ? null : 'profile')}
                >
                  <span id="profile-avatar" className="avatar">
                    {member.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- image Discord
                      <img src={member.avatarUrl} alt="" />
                    ) : (
                      initials(member.name)
                    )}
                  </span>
                  <span>
                    <strong id="profile-name">{member.name}</strong>
                    <small id="profile-role">{member.roleLabel}</small>
                  </span>
                  <span className="profile-chevron">⌄</span>
                </button>
                <div id="profile-menu" className="account-popover" hidden={panel !== 'profile'}>
                  <button
                    id="edit-profile"
                    type="button"
                    onClick={() => router.push('/app/profile')}
                  >
                    Mon Registre
                  </button>
                  <form action={signOut}>
                    <button id="logout" type="submit">
                      Se déconnecter
                    </button>
                  </form>
                  <Link href="/">Revenir à l’accueil</Link>
                  <p>{member.providerNote}</p>
                </div>
              </div>
            </div>
            <div className="account-lower">
              <time id="estate-date" className="estate-date" suppressHydrationWarning>
                {now ? dateFormatter.format(now) : ''}
              </time>
              <time id="estate-clock" suppressHydrationWarning>
                {now ? clockFormatter.format(now) : ''}
              </time>
              <button
                id="profile-settings"
                className="account-icon"
                type="button"
                aria-label="Paramètres du profil"
                onClick={() => router.push('/app/profile')}
              >
                ⚙
              </button>
            </div>
          </div>
        </header>
        {children}
        <footer>
          <span>
            L’HÉRITAGE <i>✦</i> LES AFFAIRES RESTENT EN FAMILLE.
          </span>
          <span>Espace privé · données partagées</span>
        </footer>
      </main>
      <div id="toast" role="status" className={refused || message ? 'show' : undefined}>
        {message?.text ?? (refused ? 'Ton rôle prioritaire ne permet pas cet accès.' : null)}
      </div>
    </ShellContext.Provider>
  );
}

const ALL_PAGES = [
  'overview',
  'sales',
  'machines',
  'tombola',
  'history',
  'stats',
  'rankings',
  'journal',
  'logs',
  'staff',
  'quotas',
  'recruitment',
  'accounting',
  'declaration',
  'grades',
  'team',
  'profile',
  'council',
];

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'H'
  );
}
