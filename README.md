# L’Héritage — nouvelle version

Nouvelle version du site de gestion du domaine L’Héritage (Next.js) et de son bot Discord
(discord.js), sur le modèle de Carter Family. **En construction** : le site `Vigneron-B` et le bot
`bot_blanchiment` (Python) restent en service, sans modification, jusqu'à la bascule.

## Branches du dépôt `Dojojo1/Vigneron-B`

`nextjs` est la branche principale : c'est le site Héritage, déployé par Coolify. L'ancien site
Python (branche `main`) a été retiré et sa branche supprimée de GitHub le 2026-12-19.

## Organisation

| Emplacement               | Contenu                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| `apps/website/src/app`    | Pages du site et routes de l'API (`/api/bot/*` pour le bot)        |
| `apps/website/src/server` | Code serveur : règles métier, permissions, base                    |
| `apps/discord-bot`        | Bot Discord : panneaux, rappels, synchronisation (passe par l'API) |
| `packages/contracts`      | Échanges bot ↔ site, vérifiés par Zod des deux côtés               |
| `packages/database`       | Schéma et migrations PostgreSQL (Prisma)                           |
| `packages/config-*`       | Réglages partagés (TypeScript, règles de code)                     |
| `tests/integration`       | Tests sur une base PostgreSQL jetable (`TEST_DATABASE_URL`)        |
| `docs/`                   | Plan, état du projet, architecture                                 |
| `docs/decisions/`         | Une fiche par choix important                                      |

## Documentation

- [Consignes](AGENTS.md)
- [Plan de migration](docs/PLAN.md) et [état du projet](docs/STATUS.md)
- [Architecture](docs/ARCHITECTURE.md) et [décisions](docs/decisions/README.md)

## Prérequis

Node 26.13.1 et pnpm 12.26.0.

## Commandes

| Commande                                             | Rôle                              |
| ---------------------------------------------------- | --------------------------------- |
| `pnpm install --frozen-lockfile`                     | Installation reproductible        |
| `pnpm dev`                                           | Site (port 3000) et bot en local  |
| `pnpm --filter @heritage/database db:local`          | Base PostgreSQL locale (Prisma)   |
| `pnpm --filter @heritage/database db:deploy`         | Appliquer les migrations          |
| `pnpm build`                                         | Compilation                       |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Types, règles de code, formatage  |
| `pnpm test`                                          | Tests Vitest (après `pnpm build`) |
