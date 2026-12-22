# État du projet

Dernière mise à jour : 2026-12-22.

## Où on en est

Le plan de migration est **terminé** ([PLAN.md](PLAN.md)) ; le détail jour par jour est dans
[CHANGELOG.md](CHANGELOG.md). Tout tourne sur le VPS OVH (Coolify), à heritage.dojojo.be.

**En service :**

- **Site** (`apps/website`, branche `nextjs`) : connexion Discord ou accès par code, droits par page
  réglés au Conseil des Accès (tout se donne sauf le Conseil ; Classements suit Statistiques).
  Pages du domaine (dossiers, machines, tombola, historique, statistiques, classements, journal
  permanent, logs, équipe) mises à jour en direct.
- **Gestion du personnel** depuis les logs du jeu relayés par vinbot (ADR 0008) : Employés, Quotas &
  grades (montée seule ou groupée avec annonce unique, annulation, ADR 0012), Recrutements,
  Comptabilité (fiche de compta du jeu, collée ou modifiée dans le tableau, primes, barème DOT du Patron et du Co-Patron, onglet « À
  verser », ADR 0011), Réglages des grades (rôle, quotas, paie, prime versée en salaire sous le
  plafond, heures minimum pour le salaire, jusqu'à 3 catégories de ticket).
- **Déclaration**, dans la Comptabilité (ADR 0009, 0010, 0013, 0014) : relevé collé, rangé et vérifié ; captures gardées sur
  le site 5 semaines, preuve découpée par ligne.
- **Bot Héritage** (`apps/discord-bot`, ADR 0005, 0006) : panneaux Sales, Machines et Tombola sur le
  serveur Héritage, règles décidées par le site.
- **vinbot** (dépôt privé à part) sur le serveur de l'entreprise : logs du jeu, montées de grade,
  départs, tickets rangés, Google Sheets inchangé.
- **Sauvegarde quotidienne** vers le dépôt privé `heritage-save` (ADR 0007), restauration essayée.
  Les captures de la Déclaration n'y sont pas (ADR 0013).

Réglages des grades, catégories Saisonnier et Conseil des Accès : réglés par le propriétaire le
2026-12-20 (accès par code « claude » supprimé).

## Dernières vérifications (2026-12-20)

- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` : réussis.
- `pnpm test` avec `TEST_DATABASE_URL` sur la base locale jetable : 197 tests réussis (règles de
  paie et de primes, montées de grade, déclaration, captures, droits, sauvegarde, semaines à
  Bruxelles…). Nouvelle migration appliquée sur une base jetable, sans écart avec le schéma.
- vinbot : 56 tests réussis (`npm test`).
- Dans un navigateur, sur de fausses données : capture ajoutée puis retrouvée après rechargement et
  dans un autre navigateur ; ancienne capture du navigateur envoyée au site. Réglages des grades :
  enregistrement, refus affiché, alerte « pas encore enregistrés ». Conseil des Accès : compte
  Discord révoqué retiré de la liste, toujours absent après rechargement.
- Sur le vrai site, à la demande du propriétaire, avec un accès par code : Réglages des grades
  enregistrés, rechargés, puis valeur remise à l'origine. Rien d'autre touché.
- Image Docker du bot pas construite sur ce PC (Docker absent) : Coolify la construit.

## Vérifications du 2026-12-22 (prime en salaire, report annulable, reste sur le compte, quota d'heures)

- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` : réussis.
- `pnpm test` sans base de test : 159 tests réussis, 48 sautés (ceux qui demandent
  `TEST_DATABASE_URL`) ; 10 nouveaux tests (prime passée en salaire, reste en prime plafonné et
  reporté, autres grades inchangés, report annulé à la main, reste sur le compte avec et sans
  solde, paies déjà versées non retirées, montant tapé, quota d'heures dans la semaine et dans la
  fiche).
- Pas essayé dans un navigateur.

## Prochaine étape

Rien en attente : suite selon les demandes du propriétaire. Avertissements pour quota non fait :
**non** (gérés sur un autre site).

## Questions pour le propriétaire

Aucune pour le moment.

## Réponses reçues

- 2026-12-20 : l'ancien bot Python `bot_blanchiment` **ne tourne plus** sur le PC Linux.
- 2026-12-16 : dépôt GitHub `Dojojo1/Vigneron-B` (public) réutilisé ; ce projet vit dans la branche
  `nextjs` jusqu'à la bascule. L'ancienne copie locale `Vigneron/Vigneron-B` a été supprimée à la
  demande du propriétaire.
- 2026-12-16 : l'import des anciennes semaines depuis Google Sheets **sert encore** ; il est conservé
  dans le plan (page Historique et Conseil des Accès), en lecture seule.
- 2026-12-17 : plan validé ; le bot est aussi réécrit en JavaScript. Le nouveau bot n'écrit plus dans
  Google Sheets (le site devient la seule référence) et ne sert que le serveur Vigneron, réglé depuis
  le site. Le bot actuel n'est pas modifié (ADR 0005).
- 2026-12-18 : **apparence conservée** à l'identique (verre, nuit, animations). Le VPS **n'est pas**
  celui de Carter Family : le propriétaire vient d'en changer (détails à recevoir). Application
  Discord de test : plus tard.
- 2026-12-19 : site, bot Héritage et vinbot sur le VPS OVH (Coolify), à heritage.dojojo.be.
  **Pas de serveur Discord de test** : le propriétaire n'en veut pas.

## Limites connues

- Avertissement `pnpm peers check` sur `eslint` (même situation que Carter Family) : sans effet.
- Le bot utilise les types de Node 25 : ceux de Node 26 ne sont pas encore compatibles avec
  discord.js (même choix que Carter Family).
- Base locale `prisma dev` : `prisma migrate dev` y applique les migrations en double ; utiliser
  `db:deploy` pour appliquer et une base neuve pour essayer une nouvelle migration.
- Base locale `prisma dev` : elle supporte mal plusieurs connexions à la fois. Les tests
  d'intégration n'en ouvrent qu'une (le site partage celle du test avec `shareTestDatabase`). Si
  elle se bloque quand même (« Server has closed the connection ») :
  `npx prisma dev stop heritage-test`, puis `npx prisma dev -d --name heritage-test`.
- Les tests n'appliquent pas les migrations : après une nouvelle migration, lancer
  `DATABASE_URL=<base jetable> npx prisma migrate deploy` dans `packages/database`.
