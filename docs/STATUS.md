# État du projet

Dernière mise à jour : 2026-12-17.

## Où on en est

Plan validé par le propriétaire le 2026-12-17, avec la réécriture du bot en TypeScript (ADR 0005).
Phase 0 terminée, **phase 2 en cours** (voir [PLAN.md](PLAN.md)).

Fait le 2026-12-17 :

- `packages/database` : premières tables PostgreSQL (membres, rôles Discord, droits par page, accès
  par code, blocages, sessions, réglages, clés d'idempotence, journal permanent). Le journal refuse
  toute modification, suppression ou remise à zéro, au niveau de la base elle-même.
- `packages/contracts` : échanges bot → site pour les rôles et les membres, vérifiés par Zod.
- `apps/discord-bot` : squelette du nouveau bot (configuration, journal sans secrets, client de l'API
  du site). Il envoie au site les rôles du serveur et les membres avec leurs rôles, à la connexion
  puis à chaque changement. Sans token, il démarre hors ligne.
- Site : routes `/api/bot/roles` et `/api/bot/members`, protégées par la clé de service. Qui quitte
  le serveur ou perd le rôle Employé voit ses sessions fermées, sauf l'Administrateur Suprême, comme
  dans le site actuel.
- Le module de signature HMAC du bot Python est retiré : le nouveau bot passe par l'API (ADR 0005).

Pas encore essayé avec un vrai serveur Discord : il faudra une application Discord de test.

## Dernières vérifications (2026-12-17)

- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` : réussis.
- `pnpm test` : 25 tests réussis, 3 sautés sans base de test ; avec `TEST_DATABASE_URL` sur une base
  locale jetable (`prisma dev`, instance `heritage-dev`) : 28 tests réussis.
- Essai réel en local : `/api/bot/roles` refuse sans clé (401), refuse un envoi mal formé (400),
  enregistre les rôles avec la clé ; le bot démarre hors ligne sans erreur.

## Questions pour le propriétaire

1. **VPS** : le même VPS que Carter Family (Coolify) ? Avec quel nom de domaine ? Urgent : le disque
   du PC Linux lâche (phase 1).
2. **Apparence** : on garde exactement la direction artistique actuelle (verre, nuit, animations) ?
3. **Essais Discord** : une application Discord de test et un serveur de test, pour essayer le
   nouveau bot sans toucher au serveur Vigneron.

## Réponses reçues

- 2026-12-16 : dépôt GitHub `Dojojo1/Vigneron-B` (public) réutilisé ; ce projet vit dans la branche
  `nextjs` jusqu'à la bascule. L'ancienne copie locale `Vigneron/Vigneron-B` a été supprimée à la
  demande du propriétaire.
- 2026-12-16 : l'import des anciennes semaines depuis Google Sheets **sert encore** ; il est conservé
  dans le plan (page Historique et Conseil des Accès), en lecture seule.
- 2026-12-17 : plan validé ; le bot est aussi réécrit en JavaScript. Le nouveau bot n'écrit plus dans
  Google Sheets (le site devient la seule référence) et ne sert que le serveur Vigneron, réglé depuis
  le site. Le bot actuel n'est pas modifié (ADR 0005).

## Limites connues

- Avertissement `pnpm peers check` sur `eslint` (même situation que Carter Family) : sans effet.
- Le bot utilise les types de Node 25 : ceux de Node 26 ne sont pas encore compatibles avec
  discord.js (même choix que Carter Family).
- Base locale `prisma dev` : `prisma migrate dev` y applique les migrations en double ; utiliser
  `db:deploy` pour appliquer et une base neuve pour essayer une nouvelle migration.
