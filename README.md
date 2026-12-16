# L’Héritage — nouvelle version

Nouvelle version du site de gestion du domaine L’Héritage, en Next.js, sur le modèle de Carter Family.
**En construction** : le site en service reste `Vigneron-B` (Python) jusqu'à la bascule.

## Branches du dépôt `Dojojo1/Vigneron-B`

| Branche  | Contenu                                                                 |
| -------- | ----------------------------------------------------------------------- |
| `main`   | Site actuel en Python, publié par GitHub Pages : **ne pas y toucher**   |
| `nextjs` | Ce projet, la nouvelle version en construction : sans effet sur le site |

À la bascule, l'ancienne version reçoit l'étiquette `ancien-site-python`, puis `nextjs` remplace
`main` ([PLAN.md](docs/PLAN.md), phase 7).

## Organisation

| Emplacement               | Contenu                                               |
| ------------------------- | ----------------------------------------------------- |
| `apps/website/src/app`    | Pages du site et routes de l'API                      |
| `apps/website/src/server` | Code serveur : permissions, base, liaison avec le bot |
| `packages/config-*`       | Réglages partagés (TypeScript, règles de code)        |
| `docs/`                   | Plan, état du projet, architecture                    |
| `docs/decisions/`         | Une fiche par choix important                         |

## Documentation

- [Consignes](AGENTS.md)
- [Plan de migration](docs/PLAN.md) et [état du projet](docs/STATUS.md)
- [Architecture](docs/ARCHITECTURE.md) et [décisions](docs/decisions/README.md)

## Prérequis

Node 26.13.1 et pnpm 12.26.0.

## Commandes

| Commande                                             | Rôle                             |
| ---------------------------------------------------- | -------------------------------- |
| `pnpm install --frozen-lockfile`                     | Installation reproductible       |
| `pnpm dev`                                           | Site local sur le port 3000      |
| `pnpm build`                                         | Compilation                      |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Types, règles de code, formatage |
| `pnpm test`                                          | Tests Vitest                     |
