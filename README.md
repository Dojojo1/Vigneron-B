# L’Héritage — nouvelle version

Nouvelle version du site de gestion du domaine L’Héritage, en Next.js, sur le modèle de Carter Family.
**En construction** : le site en service reste `Vigneron-B` (Python) jusqu'à la bascule.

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
