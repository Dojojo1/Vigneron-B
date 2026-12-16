# Architecture

## Vue d'ensemble

```mermaid
flowchart LR
  N[Navigateur] --> W[website : gestion, API /api, liaison /internal/bot]
  B[bot Python bot_blanchiment] -->|HTTP signé HMAC| W
  W --> D[(PostgreSQL)]
```

| Application    | Rôle                                                                    |
| -------------- | ----------------------------------------------------------------------- |
| `apps/website` | Next.js : pages de gestion, API, connexion Discord, liaison avec le bot |

| Package                              | Rôle                     |
| ------------------------------------ | ------------------------ |
| `config-eslint`, `config-typescript` | Configurations partagées |

Un package `database` (Prisma) sera ajouté en phase 2. Le bot reste un projet Python séparé.

## Règles

Reprises de Carter Family :

- Seul le code serveur du site (`apps/website/src/server`, routes `/api`) décide des permissions et
  touche la base. Le bot passe par la liaison signée.
- Server Components par défaut ; `use client` seulement si nécessaire. Aucun secret côté navigateur.
- Valider toutes les entrées aux frontières (Zod). Réessayer une écriture seulement avec une clé
  d'idempotence.
- Pas de code spéculatif : ajouter un package seulement quand il a plusieurs utilisateurs réels.

Propres à L’Héritage :

- Compatibilité stricte avec le bot Python actuel (ADR 0002).
- Une table par type de donnée, jamais de gros bloc JSON unique (ADR 0004).
- Journal permanent : aucune modification ni suppression possible, y compris par la base.
- Réactivité : temps réel et affichage optimiste (ADR 0003).

## Conventions

Code et fichiers en anglais, documentation en français. TypeScript strict. Prettier : 2 espaces,
guillemets simples, largeur 100, LF.
