# État du projet

Dernière mise à jour : 2026-12-19.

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

Fait le 2026-12-18 :

- **Connexion Discord** sur le site, avec les mêmes règles que le site actuel : rôle Employé exigé
  (sauf l'Administrateur Suprême), compte bloqué refusé, sessions de 30 jours prolongées à l'usage,
  seule l'empreinte du jeton en base. L'adresse de retour reste `/auth/callback`.
- **Droits par page** : le rôle le plus haut décide, et seulement s'il est un rôle du domaine.
  Classements suit Statistiques ; le Conseil des Accès reste réservé au propriétaire.
- **Accès par code** : connexion avec pseudo et code, pages choisies, date de fin. Les codes du site
  actuel restent valables (même format, vérifié par un test).
- **Apparence du site actuel reprise à l'identique** pour l'accueil et le cadre de l'espace connecté
  (menu, barre du haut, bandeau), avec ses animations. Les styles et images sont copiés tels quels
  dans `apps/website/src/styles/heritage/`. Captures comparées avec le site actuel (ordinateur et
  téléphone) : identiques. Chaque page a son adresse (`/app/overview`, `/app/sales`…).
- **Pages du domaine** : toutes, Conseil des Accès compris (voir CHANGELOG). Données métier en base
  (dossiers, lots, tombola, historique, total de l'entreprise, logs du coffre, demandes au bot).
  Mises à jour en direct par SSE.

- **Transfert des données** : script prêt (`scripts/import-old-site.mjs`, voir DEPLOYMENT.md),
  essayé sur une base vide séparée puis appliqué à la base en ligne le 2026-12-18 (mêmes nombres :
  70 dossiers, 341 lots, 21 fiches, 8 membres, 2 accès par code, 294 logs, 546 véhicules).

- **Nouveau bot branché** (ADR 0006) : panneaux Sales, Machines et Tombola, mêmes boutons que le
  bot actuel, droits décidés par le site, rappels, reset du lundi, relais du coffre. Testé
  automatiquement (site avec une base jetable, bot sans Discord). Réglages et liens du bot actuel
  repris sur la base en ligne le 2026-12-18 (69 salons, 45 fils, 321 lots avec avis) ; nouveau bot
  lancé dans Coolify le même jour, il contacte bien le site.

Fait le 2026-12-19 :

- **Logs du jeu en service** : vinbot relaie ventes, services, factures et compte entreprise depuis
  le 1er novembre. Ventes rattachées aux vendeurs par leur nom, paie versée lue, historique relu
  automatiquement si la lecture change. Le salon Recrutements configuré était celui des tickets : à
  remplacer par le salon des logs de recrutement du jeu (fait : 1219050262644133940). Montées de grade
  confiées à vinbot (serveur de l'entreprise) : il lui faut « Gérer les rôles », rôle au-dessus des
  grades. Fiche de compta du jeu : à coller sur la page Comptabilité, rendue
  avec quota, prime et montant à verser, employés manquants ajoutés, prête à copier. Primes réglables
  par grade et par recrutement.
- **Gestion des employés** (ADR 0008) : vinbot relaie au site les logs du jeu (ventes de vin,
  recrutements, grades, services, factures, transferts du compte entreprise), en plus de son Google
  Sheets inchangé. Quatre pages : **Employés** (liste, compte Discord, recruteur), **Quotas &
  grades** (quota de la semaine, « pas de service » = quota non fait, montée de grade validée d'un
  clic puis faite par le bot et annoncée), **Recrutements**, **Comptabilité** (transferts avec
  raison, factures, primes calculées et corrigeables). Essayé dans un navigateur sur de fausses
  données (version de production) : affichage, montée de grade, réglages, correction de prime,
  modification d'un employé, journal permanent. En ligne avec vinbot. Un compte Discord choisi à la
  main sur la fiche d'un employé n'est plus remplacé par celui des logs (joueur avec un autre compte
  en jeu que sur le serveur). Un compte absent du serveur est signalé dans le ticket perso (rôles
  prévenus réglables) et en bandeau sur la page Employés.
  La Comptabilité est rangée en onglets (une partie à la fois) ; essayé dans un navigateur sur de
  fausses données (ordinateur et téléphone, clavier, rechargement).
  Textes de l'espace connecté agrandis et éclaircis (tableaux 16 px, rien sous 12 px), photo du survol
  retirée des grands cadres ; vérifié sur les 17 pages (ordinateur et téléphone), aucune ne déborde.

- **Sauvegarde quotidienne** vers le dépôt privé `heritage-save` (ADR 0007) : **active**
  (`BACKUP_GITHUB_REPO` et `BACKUP_GITHUB_TOKEN` réglés dans Coolify ; dernière sauvegarde vue le
  2026-12-19 à 06:23 UTC). Restauration essayée sur une base neuve.
- **Coolify** : chemins surveillés réglés (voir DEPLOYMENT.md) ; une modification de la doc seule ne
  relance plus aucun déploiement (vérifié par le propriétaire).
- **Ancien site Python** retiré ; ancien dossier local `Desktop\GitHub\Vigneron` supprimé.

Fait le 2026-12-19 (suite) :

- **Déclaration de la semaine** (ADR 0009) : page « Déclaration » où le propriétaire colle le relevé
  du compte ; rangement dans les onglets de son tableau, vérification avec les logs, catégories
  déductibles devinées puis retenues, corrections par ligne, « Tout copier » par onglet. Essayé dans
  un navigateur sur de fausses données. Droit `declaration` à donner dans le Conseil des Accès pour
  d'autres rôles que le propriétaire.
- **Preuves de la Déclaration** (ADR 0010) : captures collées (Ctrl+V), lues dans le navigateur,
  preuve découpée par ligne. Essayé sur une fausse capture : 10 lignes sur 10 retrouvées.
- **Classement par grade** partout (Patron, Co-Patron, DRH, RH, puis les Réglages des grades).
- **Liste des entreprises** pour deviner la catégorie déductible (validée par le propriétaire).
- **Fiche de compta plus lisible** : montants alignés à droite, zéros atténués, fond uni avec une
  ligne sur deux, « À verser » en doré.
- **Salaire fixe par grade** : réglé dans Réglages des grades, copié dans la colonne Salaire du
  tableau de paie à la place de la part employé. **À régler par le propriétaire** pour chaque grade.
- **Salaire et prime du Patron et du Co-Patron** par le barème DOT 2026 (ADR 0011), calculés
  chaque semaine.
- **Montée de grade groupée** (ADR 0012) : bouton « Tout monter de grade » sur Quotas & grades
  (rôles, ticket rangé et renommé, annonce unique), et « Annuler la montée » pour revenir en arrière. **À régler par le propriétaire** : ID du salon
  d'annonce dans Réglages des grades, puis catégorie (et emoji si besoin) du ticket pour chaque grade.
  Demande à vinbot la permission « Gérer les salons » sur les tickets. Avertissements pour quota non
  fait : mis de côté.
- **Fiche de compta** : en tête, seulement le numéro de la semaine de l'année (« Semaine 51 »).
- **Recrue du jeudi ou après** : quota non exigé ; prime entière si elle s'est mise en service.
- **Onglet « À verser »** (Comptabilité) : salaire + prime, nom et montant copiés d'un clic, case
  « Versé » enregistrée sur le site ; rang « - » sur la fiche = démission à 0 %.
- **Captures gardées après F5** (navigateur seulement).
- **Tour visuel** (en cours) : menu de gauche qui défile sur petit écran, Conseil des Accès et petits
  textes agrandis, noms triés naturellement. Pages vues dans un navigateur sur de fausses données.

## Dernières vérifications (2026-12-20)

- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` : réussis.
- 2026-12-20 : les 6 pages du personnel (Employés, Comptabilité, Grades, Recrutements, Déclaration,
  Quotas) s'ouvrent en local sans erreur après la revue du code. Réglages des grades : changement enregistré puis rechargé, alerte
  « pas encore enregistrés » ; Déclaration : capture retrouvée après rechargement.
- `pnpm test` avec `TEST_DATABASE_URL` sur la base locale jetable : 171 tests réussis.
- vinbot : 52 tests réussis (`npm test`). Les règles
  métier ont leurs tests : primes (grade, bouteilles, recrutements, part des factures, moitié à
  85 %), démission à 0 %, montées de grade, fiche de compta et « Tout copier », comptes Discord
  choisis à la main, employé supprimé, réembauche, départs signalés, historique rattrapé, découpage
  des semaines à Bruxelles (changements d'heure compris).
- vinbot (dépôt à part) : 48 tests réussis (`npm test`), départs, fiches récap et tickets compris.
- Image Docker du bot pas construite sur ce PC (Docker absent) : Coolify la construit.
- 2026-12-18 : essai des pages du domaine en local avec de fausses données, dans un vrai navigateur : les 11
  pages s'ouvrent sans erreur ; un clic « Paiement en attente » sur la tombola est bien enregistré
  (base, journal, demande au bot) et la page se met à jour seule. Conseil des Accès essayé en
  propriétaire : rôle retenu, droit enregistré, compte par code créé puis révoqué, sans erreur.
- 2026-12-18 : essai réel en local avec de fausses valeurs Discord (aucun appel à Discord), dans un vrai
  navigateur : captures de l'accueil et de l'espace connecté comparées à celles du site actuel ;
  menu du profil, recherche, Échap, page refusée (message du site actuel), page inconnue (404),
  menu mobile et bouton de l'accueil une fois connecté vérifiés.

## Prochaine étape

Tout est en service (site, bot Héritage, vinbot, sauvegarde) et testé. Rien en attente : suite selon
les demandes du propriétaire.

## Questions pour le propriétaire

Aucune pour le moment.

## Réponses reçues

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
