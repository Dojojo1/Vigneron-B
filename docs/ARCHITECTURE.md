# Architecture

## Vue d'ensemble

```mermaid
flowchart LR
  N[Navigateur] --> W[website : pages, API /api, connexion Discord]
  B[discord-bot : panneaux, rappels, relais] -->|API /api/bot, clé de service| W
  D[Discord, serveur Vigneron] <--> B
  W --> P[(PostgreSQL)]
```

| Application        | Rôle                                                                             |
| ------------------ | -------------------------------------------------------------------------------- |
| `apps/website`     | Next.js : pages de gestion, API, connexion Discord, toutes les règles métier     |
| `apps/discord-bot` | discord.js : panneaux Sales, Machines, Tombola, rappels, synchronisation, relais |

| Package                              | Rôle                                                            |
| ------------------------------------ | --------------------------------------------------------------- |
| `contracts`                          | Échanges bot ↔ site décrits et validés par Zod (des deux côtés) |
| `database`                           | Schéma PostgreSQL (Prisma) ; utilisé par le site seulement      |
| `config-eslint`, `config-typescript` | Configurations partagées                                        |

## Règles

Reprises de Carter Family :

- Seul le code serveur du site (`apps/website/src/server`, routes `/api`) décide des permissions et
  touche la base. Le bot passe par l'API du site, jamais par la base.
- Server Components par défaut ; `use client` seulement si nécessaire. Aucun secret côté navigateur.
- Valider toutes les entrées aux frontières (Zod). Réessayer une écriture seulement avec une clé
  d'idempotence.
- Pas de code spéculatif : ajouter un package seulement quand il a plusieurs utilisateurs réels.

Propres à L’Héritage :

- Le bot est une interface Discord : aucune règle métier dans le bot (ADR 0005). Un seul serveur
  Discord (Vigneron) ; salons et rôles réglés depuis le site.
- Une table par type de donnée, jamais de gros bloc JSON unique (ADR 0004).
- Journal permanent : aucune modification ni suppression possible, y compris par la base.
- Réactivité : temps réel et affichage optimiste (ADR 0003).

## Conventions

Code et fichiers en anglais, documentation en français. TypeScript strict. Prettier : 2 espaces,
guillemets simples, largeur 100, LF.
