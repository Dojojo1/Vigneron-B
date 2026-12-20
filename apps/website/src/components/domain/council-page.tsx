'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';

import type { CouncilResult } from '@/app/app/council-actions';
import type { CouncilData } from '@/server/council';

import { Icon, type IconName } from '../heritage-icons';
import { useShell } from '../shell-context';
import { when } from './format';

export interface CouncilActions {
  saveAccess(
    selected: string[],
    permissions: Record<string, Record<string, boolean>>,
  ): Promise<CouncilResult>;
  createAccount(input: {
    loginName: string;
    displayName: string;
    pages: string[];
  }): Promise<CouncilResult>;
  updateAccount(id: string, pages: string[]): Promise<CouncilResult>;
  rotateCode(id: string): Promise<CouncilResult>;
  deleteAccount(id: string): Promise<CouncilResult>;
  hideMember(id: string): Promise<CouncilResult>;
  setSiteAccess(id: string, blocked: boolean): Promise<CouncilResult>;
  backupNow(): Promise<CouncilResult>;
}

const PAGE_ICONS: Record<string, IconName> = {
  overview: 'home',
  sales: 'funds',
  machines: 'machines',
  tombola: 'tombola',
  history: 'history',
  stats: 'gain',
  journal: 'sales',
  logs: 'history',
  team: 'team',
  staff: 'team',
  quotas: 'gain',
  recruitment: 'team',
  accounting: 'funds',
  declaration: 'funds',
  promote: 'gain',
};
const DESCRIPTIONS: Record<string, string> = {
  overview: 'Vue générale du domaine',
  sales: 'Suivi des dossiers et transactions',
  machines: 'Gestion des lots de machines',
  tombola: 'Véhicules, achats et paiements',
  history: 'Historique des opérations',
  stats: 'Analyses et rapports',
  journal: 'Registre des actions',
  logs: 'Logs du coffre envoyés par le bot',
  team: 'Les membres du domaine',
  staff: 'Liste des employés et leurs comptes',
  quotas: 'Quotas de la semaine et montées de grade',
  recruitment: 'Recrutements et recruteurs',
  accounting: 'Ventes, factures, transferts et primes',
  declaration: 'Relevé du compte et déclaration de la semaine',
  promote: 'Cliquer « Monter de grade » (avec Quotas & grades)',
};
const GENERAL = ['overview', 'sales', 'machines', 'tombola'];
const TRACKING = ['history', 'stats', 'journal', 'logs'];
const STAFF = ['staff', 'quotas', 'recruitment', 'accounting', 'declaration', 'promote'];

/** « ✦ · Nom » : le symbole du rôle à part (static/access-council.js, `roleHeading`). */
function RoleHeading({ name }: { name: string }) {
  const parts = /^(.+?)\s*[·•]\s*(.+)$/u.exec(name);
  return parts ? (
    <span className="access-role-heading">
      <span className="access-role-symbol" aria-hidden="true">
        {parts[1]!.trim()}
      </span>
      <span>{parts[2]}</span>
    </span>
  ) : (
    <span className="access-role-heading">{name}</span>
  );
}

type Matrix = Record<string, Record<string, boolean>>;

function initialMatrix(data: CouncilData): Matrix {
  return Object.fromEntries(
    data.roles.map((role) => [
      role.id,
      Object.fromEntries(data.pages.map((page) => [page.id, role.pages.includes(page.id)])),
    ]),
  );
}

function RolesAndPermissions({ data, actions }: { data: CouncilData; actions: CouncilActions }) {
  const { toast } = useShell();
  const router = useRouter();
  const roles = data.roles;
  const pages = data.pages;
  const saved = useMemo(
    () => new Set(roles.filter((role) => role.inDomain).map((role) => role.id)),
    [roles],
  );
  const [selected, setSelected] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const [permissions, setPermissions] = useState<Matrix>(() => initialMatrix(data));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('Configuration enregistrée');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | null>(null);

  const changed = draft.size !== selected.size || [...draft].some((id) => !selected.has(id));
  const visible = roles.filter((role) =>
    role.name.toLocaleLowerCase('fr').includes(query.trim().toLocaleLowerCase('fr')),
  );
  const retained = roles.filter((role) => selected.has(role.id));
  const role = retained.find((item) => item.id === active) ?? retained[0];
  const count = (id: string) => pages.filter((page) => permissions[id]?.[page.id]).length;

  const save = async (next: Set<string>) => {
    if (saving) return;
    setSaving(true);
    const ordered = roles.filter((item) => next.has(item.id)).map((item) => item.id);
    try {
      const result = await actions.saveAccess(
        ordered,
        Object.fromEntries(ordered.map((id) => [id, permissions[id] ?? {}])),
      );
      if (!result.ok) {
        setStatus('Enregistrement non effectué');
        toast(result.error);
        return;
      }
      // Un rôle retiré perd ses accès ; retenu de nouveau, il repart de zéro.
      setPermissions((current) => {
        const copy = { ...current };
        for (const id of selected)
          if (!next.has(id)) copy[id] = Object.fromEntries(pages.map((page) => [page.id, false]));
        return copy;
      });
      setSelected(new Set(ordered));
      setDraft(new Set(ordered));
      setStatus('Configuration enregistrée');
      toast('Les rôles et leurs autorisations sont enregistrés.');
      router.refresh();
    } catch {
      setStatus('Enregistrement non effectué');
      toast('L’enregistrement a échoué. Réessaie dans un instant.');
    } finally {
      setSaving(false);
    }
  };
  const toggle = (roleId: string, pageId: string, allowed: boolean) => {
    setPermissions((current) => ({
      ...current,
      [roleId]: { ...current[roleId], [pageId]: allowed },
    }));
    setStatus('Modifications à enregistrer');
  };
  const groups: { title: string; symbol: IconName; pages: typeof pages }[] = [
    {
      title: 'Accès généraux',
      symbol: 'home',
      pages: pages.filter((page) => GENERAL.includes(page.id)),
    },
    {
      title: 'Suivi & analyses',
      symbol: 'gain',
      pages: pages.filter((page) => TRACKING.includes(page.id)),
    },
    {
      title: 'Personnel & comptes',
      symbol: 'funds',
      pages: pages.filter((page) => STAFF.includes(page.id)),
    },
    {
      title: 'Autres accès',
      symbol: 'team',
      pages: pages.filter(
        (page) =>
          !GENERAL.includes(page.id) && !TRACKING.includes(page.id) && !STAFF.includes(page.id),
      ),
    },
  ];

  return (
    <>
      <section className="panel council-panel access-intro">
        <p className="eyebrow">RÉSERVÉ À L’ADMINISTRATEUR SUPRÊME</p>
        <h2>Le Conseil des Accès</h2>
        <p>
          Seul le rôle Discord le plus élevé du membre compte. Les accès des rôles inférieurs ne
          sont jamais cumulés.
        </p>
        <details className="domain-roles" open>
          <summary>
            Rôles du domaine{' '}
            <span id="role-selection-count">
              — {draft.size} retenu{draft.size > 1 ? 's' : ''} sur {roles.length}
            </span>
          </summary>
          <p>
            Sélectionne les rôles dont tu veux configurer les accès. Un rôle non retenu n’a aucun
            accès privé. Un nouveau rôle retenu commence sans autorisation.
          </p>
          <label className="field role-search">
            Rechercher un rôle
            <input
              id="role-search"
              type="search"
              placeholder="Nom du rôle Discord…"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div id="role-chips" className="role-chips" aria-label="Rôles Discord à retenir">
            {visible.map((item) => (
              <button
                key={item.id}
                type="button"
                className="role-chip"
                aria-pressed={draft.has(item.id)}
                disabled={saving}
                onClick={() =>
                  setDraft((current) => {
                    const next = new Set(current);
                    if (next.has(item.id)) next.delete(item.id);
                    else next.add(item.id);
                    return next;
                  })
                }
              >
                <span>{item.name}</span>
                <span className="role-chip-mark" aria-hidden="true">
                  {draft.has(item.id) ? '✓' : '+'}
                </span>
              </button>
            ))}
          </div>
          <p id="role-search-empty" className="form-note" hidden={visible.length > 0}>
            {roles.length
              ? 'Aucun rôle ne correspond à ta recherche.'
              : 'Aucun rôle reçu du bot pour le moment.'}
          </p>
          <div className="access-controls">
            <button
              id="apply-access-roles"
              className="button primary"
              type="button"
              disabled={saving || !changed}
              onClick={() => void save(new Set(draft))}
            >
              Appliquer les rôles →
            </button>
            <button
              id="restore-role-selection"
              className="button glass"
              type="button"
              disabled={saving || !changed}
              onClick={() => setDraft(new Set(selected))}
            >
              Annuler la sélection
            </button>
            <span id="role-selection-note" role="status" aria-live="polite">
              {changed ? 'Sélection à appliquer' : 'Sélection enregistrée'}
            </span>
          </div>
        </details>
      </section>
      <NavigationOrderPanel />
      <section className="panel council-panel access-matrix-panel">
        <div className="access-matrix-heading">
          <h2>Les autorisations du domaine</h2>
          <span id="access-save-status" role="status" aria-live="polite">
            {status}
          </span>
        </div>
        <form
          id="access-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(new Set(selected));
          }}
        >
          <div
            id="access-matrix"
            className="access-matrix-scroll"
            role="region"
            aria-label="Tableau des accès par page et par rôle"
            tabIndex={0}
          >
            {role ? (
              <div className="role-workspace">
                <aside className="role-directory" aria-label="Sélection du rôle">
                  <header>
                    <Icon name="machines" />
                    <div>
                      <h3>Sélection d’un rôle</h3>
                      <p>Choisis un rôle pour gérer ses accès</p>
                    </div>
                  </header>
                  <div className="role-directory-list">
                    {retained.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`role-directory-item${item.id === role.id ? ' is-selected' : ''}`}
                        aria-pressed={item.id === role.id}
                        disabled={saving}
                        onClick={() => setActive(item.id)}
                      >
                        <RoleHeading name={item.name} />
                        <small className="role-access-count">
                          {count(item.id)} / {pages.length} rubriques
                        </small>
                        <span className="role-directory-arrow" aria-hidden="true">
                          ›
                        </span>
                      </button>
                    ))}
                  </div>
                </aside>
                <section className="role-editor" aria-label="Autorisations du rôle">
                  <header className="role-editor-heading">
                    <div>
                      <p>Autorisations du rôle</p>
                      <h3>
                        <RoleHeading name={role.name} />
                      </h3>
                    </div>
                    <label className="role-retained">
                      <span>Rôle retenu</span>
                      <input
                        type="checkbox"
                        checked
                        disabled={saving}
                        aria-label={`Retenir ${role.name} dans les rôles du domaine`}
                        onChange={() => {
                          const next = new Set(selected);
                          next.delete(role.id);
                          void save(next);
                        }}
                      />
                    </label>
                  </header>
                  <div className="role-permission-groups">
                    {groups
                      .filter((group) => group.pages.length)
                      .map((group) => (
                        <section className="role-permission-group" key={group.title}>
                          <h4>
                            <Icon name={group.symbol} />
                            <span>{group.title}</span>
                          </h4>
                          {group.pages.map((page) => (
                            <label className="role-permission-row" key={page.id}>
                              <Icon name={PAGE_ICONS[page.id] ?? 'home'} />
                              <span>
                                <strong>{page.label}</strong>
                                <small>{DESCRIPTIONS[page.id] ?? 'Accès à cette rubrique'}</small>
                              </span>
                              <input
                                type="checkbox"
                                className="access-toggle"
                                name={page.id}
                                aria-label={`${page.label} — ${role.name}`}
                                checked={permissions[role.id]?.[page.id] ?? false}
                                disabled={saving}
                                onChange={(event) => toggle(role.id, page.id, event.target.checked)}
                              />
                            </label>
                          ))}
                          {group.symbol === 'team' ? (
                            <p className="role-protected-note">
                              Mon Registre reste accessible aux membres autorisés. La gestion des
                              accès reste réservée au propriétaire.
                            </p>
                          ) : null}
                        </section>
                      ))}
                  </div>
                  <div className="role-bulk-actions">
                    {[true, false].map((allow) => (
                      <button
                        key={String(allow)}
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setPermissions((current) => ({
                            ...current,
                            [role.id]: Object.fromEntries(pages.map((page) => [page.id, allow])),
                          }));
                          setStatus('Modifications à enregistrer');
                        }}
                      >
                        {allow ? 'Tout autoriser pour ce rôle' : 'Tout interdire'}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            ) : (
              <p className="access-empty">
                Aucun rôle retenu. Applique une sélection ci-dessus pour configurer ses accès.
              </p>
            )}
          </div>
          <p className="form-note">
            Choisis un rôle à gauche, modifie ses accès puis enregistre. Les changements restent
            conservés quand tu passes d’un rôle à un autre. Le Conseil reste réservé au
            propriétaire.
          </p>
          <div className="access-controls">
            <button className="button primary" type="submit" disabled={saving || !retained.length}>
              {saving ? 'Enregistrement…' : 'Enregistrer les autorisations →'}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

function NavigationOrderPanel() {
  const { navigationEdit, setNavigationEdit } = useShell();
  return (
    <section className="panel council-panel navigation-order-panel">
      <h2>Ordre du menu</h2>
      <p className="form-note">
        Active le déplacement, puis glisse les rubriques dans le menu de gauche ou utilise les
        flèches. L’ordre enregistré est visible par tout le domaine. Seul le propriétaire peut le
        modifier.
      </p>
      <button
        id="navigation-edit-toggle"
        className="button glass"
        type="button"
        aria-pressed={navigationEdit}
        onClick={() => setNavigationEdit(!navigationEdit)}
      >
        {navigationEdit ? 'Terminer le déplacement' : 'Déplacer les rubriques'}
      </button>
      <span id="navigation-edit-status" role="status">
        {navigationEdit ? 'Déplacement activé' : 'Ordre du menu verrouillé'}
      </span>
    </section>
  );
}

function PageChoices({
  pages,
  selected = [],
}: {
  pages: CouncilData['pages'];
  selected?: string[];
}) {
  return (
    <fieldset className="individual-pages">
      <legend>Catégories autorisées</legend>
      {pages.map((page) => (
        <label key={page.id}>
          <input
            type="checkbox"
            name="pages"
            value={page.id}
            defaultChecked={selected.includes(page.id)}
          />
          <span>{page.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Comptes du domaine (static/access-accounts.js) : codes affichés une seule fois. */
function IndividualAccess({ data, actions }: { data: CouncilData; actions: CouncilActions }) {
  const { toast } = useShell();
  const router = useRouter();
  const [revealed, setRevealed] = useState<{ loginName: string; code: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const accounts = data.accounts;
  const activeCount = accounts.filter((account) => !account.blocked).length;

  const run = async (work: () => Promise<CouncilResult>, success: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await work();
      if (!result.ok) {
        toast(result.error);
        return false;
      }
      if (result.access) setRevealed(result.access);
      toast(
        result.access && success === 'Accès enregistré.'
          ? 'Nouveau code créé. Les anciennes sessions sont coupées.'
          : success,
      );
      router.refresh();
      return true;
    } catch {
      toast('L’opération a échoué. Réessaie dans un instant.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const done = await run(
      () =>
        actions.createAccount({
          loginName: String(values.get('loginName') ?? ''),
          displayName: String(values.get('displayName') ?? ''),
          pages: values.getAll('pages').map(String),
        }),
      'Accès créé. Copie le code avant de quitter cette page.',
    );
    if (done) form.reset();
  };

  return (
    <section className="panel council-panel" id="individual-access">
      <p className="eyebrow">ACCÈS PROPRES AU SITE</p>
      <h2>Les comptes du domaine</h2>
      <p>
        Révoquer un compte coupe ses sessions et bloque ses prochaines connexions au site. Ses rôles
        Discord et son historique restent conservés.
      </p>
      <details className="individual-create">
        <summary>Créer un accès par pseudo et code</summary>
        <form id="individual-create-form" onSubmit={(event) => void create(event)}>
          <div className="individual-fields">
            <label className="field">
              Pseudo de connexion
              <input
                name="loginName"
                required
                minLength={3}
                maxLength={40}
                pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,39}"
                autoComplete="off"
                placeholder="Ex. tom.kerrigan"
              />
            </label>
            <label className="field">
              Nom affiché
              <input name="displayName" required maxLength={60} placeholder="Ex. Tom Kerrigan" />
            </label>
          </div>
          <PageChoices pages={data.pages} />
          <p className="form-note">
            Sans catégorie cochée, seul Mon Registre est accessible. Ce compte fonctionne sans
            Discord et ne peut jamais administrer les accès.
          </p>
          <button className="button primary" type="submit" disabled={busy}>
            Créer l’accès individuel →
          </button>
        </form>
      </details>
      <section
        id="individual-code"
        className="individual-code"
        hidden={!revealed}
        aria-label="Nouvel accès individuel"
      >
        <h3>À transmettre uniquement à cette personne</h3>
        <p>
          Le code s’affiche une seule fois. Si tu le perds, génère un nouveau code depuis son
          compte.
        </p>
        <label className="field">
          Pseudo
          <input
            id="individual-login-value"
            readOnly
            autoComplete="off"
            value={revealed?.loginName ?? ''}
          />
        </label>
        <label className="field">
          Code d’accès
          <input
            id="individual-code-value"
            readOnly
            autoComplete="off"
            spellCheck={false}
            value={revealed?.code ?? ''}
          />
        </label>
        <div className="register-actions">
          <button
            className="button primary"
            type="button"
            id="individual-copy"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `Pseudo : ${revealed?.loginName ?? ''}\nCode : ${revealed?.code ?? ''}`,
                );
                toast('Accès copié. Transmets-le en privé à la personne concernée.');
              } catch {
                document.querySelector<HTMLInputElement>('#individual-code-value')?.select();
                toast('Sélectionne les champs pour les copier manuellement.');
              }
            }}
          >
            Copier le pseudo et le code
          </button>
          <button
            className="button glass"
            type="button"
            id="individual-hide-code"
            onClick={() => setRevealed(null)}
          >
            Masquer le code
          </button>
        </div>
      </section>
      <div id="individual-users" className="individual-users">
        <div className="individual-list-heading">
          <h3>Accès enregistrés</h3>
          <span>
            {activeCount} actif{activeCount > 1 ? 's' : ''} · {accounts.length} compte
            {accounts.length > 1 ? 's' : ''}
          </span>
        </div>
        <div className="individual-list">
          {accounts.length ? (
            accounts.map((account) => {
              const status = account.blocked
                ? 'Révoqué'
                : account.protected
                  ? 'Propriétaire protégé'
                  : !account.code && !account.inGuild
                    ? 'Hors du serveur'
                    : 'Actif';
              return (
                <article
                  className={`individual-account${account.blocked ? ' is-revoked' : ''}`}
                  key={account.id}
                >
                  <div className="individual-identity">
                    <span className="individual-monogram" aria-hidden="true">
                      {account.name.trim().slice(0, 1).toLocaleUpperCase('fr')}
                    </span>
                    <div>
                      <h4>{account.name}</h4>
                      <span className="individual-handle">
                        {account.code ? account.loginName : account.id}
                      </span>
                      <span className="individual-provider">
                        {account.code ? 'Compte du site' : 'Compte Discord'}
                      </span>
                    </div>
                  </div>
                  <div className="individual-account-info">
                    <div>
                      <span className="individual-field-label">Connexion et rôles</span>
                      <p>
                        {account.code
                          ? 'Connexion par pseudo et code'
                          : account.roles.join(' · ') || '@everyone'}
                      </p>
                    </div>
                    <div>
                      <span className="individual-field-label">Dernière connexion</span>
                      <p>{when(account.lastLoginAt)}</p>
                    </div>
                    {account.expiresAt ? (
                      <div>
                        <span className="individual-field-label">Expiration</span>
                        <p>{when(account.expiresAt)}</p>
                      </div>
                    ) : null}
                  </div>
                  <div className="individual-account-manage">
                    <span className={`individual-status${account.blocked ? ' is-blocked' : ''}`}>
                      {status}
                    </span>
                    {account.protected ? (
                      <span className="individual-protected">Compte protégé</span>
                    ) : (
                      <button
                        className="button glass"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const blocked = !account.blocked;
                          if (
                            !confirm(
                              `${blocked ? 'Révoquer' : 'Réactiver'} l’accès au site de ${account.name} ?${blocked ? ' Ses sessions seront coupées. Ses rôles Discord restent conservés.' : ''}`,
                            )
                          )
                            return;
                          void run(
                            () => actions.setSiteAccess(account.id, blocked),
                            'Accès enregistré.',
                          );
                        }}
                      >
                        {account.blocked ? 'Réactiver l’accès' : 'Révoquer l’accès'}
                      </button>
                    )}
                    {account.code ? (
                      <>
                        <details className="individual-edit">
                          <summary>Catégories et code</summary>
                          <form
                            className="individual-edit-form"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const pages = new FormData(event.currentTarget)
                                .getAll('pages')
                                .map(String);
                              void run(
                                () => actions.updateAccount(account.id, pages),
                                'Accès enregistré.',
                              );
                            }}
                          >
                            <PageChoices
                              pages={data.pages}
                              selected={account.pages}
                              key={account.pages.join()}
                            />
                            <button className="button primary" type="submit" disabled={busy}>
                              Enregistrer
                            </button>
                            <button
                              className="button glass"
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (
                                  !confirm(
                                    'Générer un nouveau code ? L’ancien code et toutes les sessions de cette personne seront invalidés.',
                                  )
                                )
                                  return;
                                setRevealed(null);
                                void run(() => actions.rotateCode(account.id), 'Accès enregistré.');
                              }}
                            >
                              Générer un nouveau code
                            </button>
                          </form>
                        </details>
                        <button
                          className="button glass danger"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (
                              !confirm(
                                `Supprimer définitivement le compte de ${account.name} ? Son code et ses sessions seront invalidés. Cette action ne peut pas être annulée.`,
                              )
                            )
                              return;
                            setRevealed(null);
                            void run(() => actions.deleteAccount(account.id), 'Accès enregistré.');
                          }}
                        >
                          Supprimer ce compte
                        </button>
                      </>
                    ) : account.protected ? null : (
                      <button
                        className="button glass danger"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (
                            !confirm(
                              account.blocked
                                ? `Retirer ${account.name} de la liste ? Son accès reste révoqué : il ne pourra pas se reconnecter.`
                                : `Retirer ${account.name} de la liste ? Ses sessions seront coupées. S'il a encore le rôle Employé, il reviendra dans la liste à sa prochaine connexion (révoque d'abord son accès pour l'en empêcher).`,
                            )
                          )
                            return;
                          void run(
                            () => actions.hideMember(account.id),
                            'Compte retiré de la liste.',
                          );
                        }}
                      >
                        Retirer de la liste
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          ) : (
            <p className="empty">Aucun compte à afficher.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Sauvegarde quotidienne des données vers un dépôt GitHub privé (ADR 0007). */
function BackupPanel({ data, actions }: { data: CouncilData; actions: CouncilActions }) {
  const { toast } = useShell();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { backup } = data;
  return (
    <section className="panel council-panel" id="backup">
      <h2>Sauvegarde des données</h2>
      <p className="form-note">
        Chaque jour vers 7 h, toutes les données du domaine (dossiers, machines, tombola, journal,
        accès) sont copiées dans un dépôt GitHub privé, hors du serveur.
      </p>
      {backup.repo ? (
        <p className="form-note">
          Dépôt : <strong>{backup.repo}</strong>
          <br />
          Dernière sauvegarde réussie :{' '}
          <strong>{backup.lastAt ? when(new Date(backup.lastAt)) : 'aucune pour l’instant'}</strong>
          {backup.lastError && (!backup.lastAt || backup.lastError.at > backup.lastAt) ? (
            <>
              <br />
              Dernier échec ({when(new Date(backup.lastError.at))}) : {backup.lastError.message}
            </>
          ) : null}
        </p>
      ) : (
        <p className="form-note">
          Sauvegarde désactivée : ajoute <code>BACKUP_GITHUB_REPO</code> et{' '}
          <code>BACKUP_GITHUB_TOKEN</code> au site dans Coolify.
        </p>
      )}
      <button
        className="button glass"
        type="button"
        disabled={!backup.repo || busy}
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const result = await actions.backupNow();
            toast(result.ok ? 'Sauvegarde envoyée sur GitHub.' : result.error);
            router.refresh();
          } catch {
            toast('La sauvegarde a échoué. Réessaie dans un instant.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Sauvegarde en cours…' : 'Sauvegarder maintenant'}
      </button>
    </section>
  );
}

/** Le Conseil des Accès (static/access-council.js). */
export function CouncilPage({ data, actions }: { data: CouncilData; actions: CouncilActions }) {
  return (
    <>
      {/* Nouvelles données du serveur (enregistrement, autre onglet) : le tableau repart d'elles. */}
      <RolesAndPermissions
        key={JSON.stringify(data.roles.map((role) => [role.id, role.inDomain, role.pages]))}
        data={data}
        actions={actions}
      />
      <IndividualAccess data={data} actions={actions} />
      <BackupPanel data={data} actions={actions} />
      <section className="panel council-panel">
        <h2>Journal permanent</h2>
        <p className="form-note">
          Toutes les actions et leurs valeurs avant/après sont conservées dans le journal.
        </p>
        <Link className="button glass" href="/app/journal">
          Consulter le journal →
        </Link>
      </section>
    </>
  );
}
