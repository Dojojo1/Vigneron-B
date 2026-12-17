# 0001 — Même technologie que Carter Family

Statut : acceptée (2026-12-17).

## Contexte

Le site actuel fonctionne (Python FastAPI, SQLite, JavaScript sans framework, 547 tests qui passent),
mais son interface est difficile à faire évoluer et dépend d'une adresse ngrok. Le propriétaire gère
aussi Carter Family, déjà construit en Next.js et déployé sur un VPS avec Coolify.

## Décision

Reprendre la structure de Carter Family : monorepo pnpm + Turborepo, Next.js 16 (App Router), React 19,
TypeScript strict, PostgreSQL avec Prisma, Vitest, Playwright, déploiement Docker sur Coolify.

## Conséquences

Une seule technologie à maîtriser pour les deux sites, et du code réutilisable (connexion Discord,
grades, sessions, sauvegardes). En contrepartie, c'est une réécriture complète, serveur compris :
elle se fait à côté du site actuel, qui reste en service jusqu'à la bascule.
