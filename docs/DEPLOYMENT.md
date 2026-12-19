# Mise en ligne (Coolify)

Le site et le bot sont construits par Coolify depuis la branche `nextjs`, avec
le `Dockerfile` à la racine (cible `website` par défaut, `discord-bot` pour le bot). Au démarrage, le site
applique d'abord les migrations de la base, puis se lance sur le port 3000.

## Ressources du projet « Heritage »

1. **PostgreSQL** : base `heritage`. Son adresse interne va dans `DATABASE_URL` du site.
2. **Site** : dépôt public `Dojojo1/Vigneron-B`, branche `nextjs`, construction par Dockerfile
   (`Dockerfile` à la racine, sans cible à choisir), port 3000, adresse
   `https://heritage.dojojo.be`, contrôle de santé `/api/health`.
3. **Bot** : même dépôt, même branche, construction par Dockerfile avec la cible `discord-bot`,
   sans port ni adresse publique.

Chaque application ne se reconstruit que pour ses fichiers (« Watch Paths » dans Configuration →
General) : `apps/website/**` pour le site, `apps/discord-bot/**` pour le bot, plus pour les deux
`packages/**`, `Dockerfile` et `pnpm-lock.yaml`. Une modification de la doc seule ne reconstruit rien.

## Variables du site

`DATABASE_URL`, `SITE_URL` (`https://heritage.dojojo.be`), `DISCORD_CLIENT_ID`,
`DISCORD_CLIENT_SECRET`, `DISCORD_GUILD_ID`, `DISCORD_EMPLOYEE_ROLE_ID`, `SITE_OWNER_DISCORD_ID`,
`HERITAGE_SESSION_DAYS` (30) et `API_SERVICE_CREDENTIAL` (au moins 32 caractères, la même valeur
que pour le bot).

## Variables du bot

`DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `API_BASE_URL` (`https://heritage.dojojo.be`),
`API_SERVICE_CREDENTIAL` (la même que le site) et, au premier démarrage seulement,
`SYNC_DISCORD_COMMANDS=1` pour enregistrer les commandes d'installation des panneaux.

Le bot actuel utilise le même token : il doit rester éteint quand le nouveau bot tourne.

Les valeurs se saisissent uniquement dans Coolify, jamais dans le dépôt (il est public).

Dans le portail Discord, l'application doit déclarer l'adresse de retour
`https://heritage.dojojo.be/auth/callback`.

## Transfert des données du site actuel

Une seule fois, sur la base en ligne déjà migrée (le site doit avoir démarré au moins une fois).

1. Sur le PC, depuis la sauvegarde (lecture seule) :
   `node scripts/import-old-site.mjs <heritage-test.sqlite3> <dossier avatars> <dossier data du bot> <transfert.sql>`.
   Le fichier produit contient des données réelles : il reste hors du dépôt et est supprimé après usage.
2. Le fichier est appliqué à `heritage-db` avec `psql` (une seule transaction : tout passe ou rien).
3. Chacun se reconnecte : les anciennes sessions ne sont pas reprises.

Repris : rôles et droits, membres (avec avatars), accès par code (mêmes codes), dossiers (nouveaux
numéros 1, 2, 3… dans l'ordre de création), archives de semaine, lots de machines, compteurs
hebdomadaires du bot, tombola, catalogue, historique, total de l'entreprise, feuilles Google Sheets
importées, logs et contrôles du coffre, cohorte de progression du bot, ordre du menu, journal
permanent (numéros négatifs pour rester avant les nouvelles lignes, sans le bruit technique).
Les fiches de tombola supprimées et les anciennes sessions ne sont pas reprises.

## Réglages et liens du bot actuel

Une seule fois, après le transfert du site et avant de lancer le nouveau bot. Le script lit la
sauvegarde en lecture seule et produit un fichier SQL (identifiants réels : jamais dans le dépôt) :

`node scripts/import-old-bot.mjs <heritage-test.sqlite3> <dossier bot_blanchiment> <liens.sql>`

Il reprend les salons et rôles du bot (réglage `botConfig`), les personnes et groupes des menus, la
dernière semaine archivée, le message du classement, le curseur du coffre, le salon et le fil
d'annonce de chaque dossier, et les avis de chaque lot. Les fiches sont retrouvées par leur message
Discord : le fichier peut être rejoué sans doublon. Le fichier est supprimé après usage.

## Sauvegarde quotidienne (ADR 0007)

1. Dépôt GitHub **privé** `heritage-save` (vide).
2. Jeton GitHub « Fine-grained token » : accès au seul dépôt `heritage-save`, permission
   **Contents : Read and write**, durée d'un an au plus.
3. Variables du site dans Coolify : `BACKUP_GITHUB_REPO=Dojojo1/heritage-save` et
   `BACKUP_GITHUB_TOKEN` (le jeton), puis redéployer. Le Conseil des Accès montre la dernière
   sauvegarde ; « Sauvegarder maintenant » en envoie une tout de suite.

Restaurer après la perte du serveur : nouvelle base PostgreSQL, site redéployé une fois (migrations
appliquées), puis sur un PC qui a le code :

`git clone <dépôt heritage-save>` puis
`DATABASE_URL=<adresse de la nouvelle base> pnpm db:restore <dossier cloné>`

La restauration refuse une base déjà utilisée. Essayée le 2026-12-18 sur une base neuve à partir de
la copie locale des données : toutes les tables identiques.

## Logs du jeu et gestion des employés (ADR 0008)

1. Créer une clé pour vinbot (au moins 32 caractères, au hasard), l'ajouter **au site**
   (`GAME_LOGS_API_TOKEN=<clé>`, verrouillée), puis redéployer **le site** (nouvelle migration
   appliquée au démarrage). Cette clé n'ouvre que les routes de vinbot (logs du jeu, grades) ; celle
   du bot Héritage (`API_SERVICE_CREDENTIAL`) n'est pas partagée.
2. Dans le Conseil des Accès, ouvrir aux rôles voulus les pages Employés, Quotas & grades,
   Recrutements et Comptabilité (l'Administrateur Suprême les voit déjà).
3. Dans **vinbot** (application Coolify à part), ajouter puis redéployer :

   ```
   SITE_URL=https://heritage.dojojo.be
   SITE_API_TOKEN=<même valeur que GAME_LOGS_API_TOKEN du site>
   SITE_RECRUITMENT_CHANNEL_ID=<salon Recrutements du serveur du jeu>
   SITE_SERVICE_CHANNEL_ID=<salon Prise de service>
   SITE_INVOICE_CHANNEL_ID=<salon Facture>
   SITE_COMPANY_CHANNEL_ID=<salon Compte entreprise>
   SITE_START_DATE=2026-11-01
   ```

   Optionnel : `SITE_RECRUITMENT_START_DATE=2024-03-01` relit tout le salon des recrutements depuis
   cette date (grades, embauches et départs plus anciens que `SITE_START_DATE`). Le site garde
   toujours l'information la plus récente : un vieux log ne remplace jamais un grade, une embauche ou
   un départ plus récents. Même principe pour les autres salons (`SITE_<SALON>_START_DATE`).

   Sans `SITE_URL` ou `SITE_API_TOKEN`, le relais reste éteint ; le Google Sheets n'est jamais
   touché. Au premier démarrage, vinbot rattrape l'historique depuis `SITE_START_DATE`.

4. Page « Réglages des grades » (propriétaire, ou rôle autorisé au Conseil des Accès) : grades du plus haut au plus bas, quotas, primes,
   paliers, rôles (envoyés par vinbot), salon d'annonce ; rôles mentionnés aux départs, salon de
   secours, catégorie des tickets après un départ, catégories rangées par ordre alphabétique. Sur
   le serveur de l'entreprise, vinbot doit avoir **Gérer les rôles** (rôle au-dessus des grades),
   **Gérer les salons** (déplacer et ranger les tickets) et voir les tickets perso. Pour voir les
   départs du serveur, activer **Server Members Intent** pour vinbot sur le portail des
   développeurs Discord, puis le redémarrer (sans cette option, il démarre quand même, sans
   suivre ces départs).
