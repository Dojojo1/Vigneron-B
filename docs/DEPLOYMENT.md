# Mise en ligne (Coolify)

Le site et le bot sont construits par Coolify depuis la branche `nextjs`, avec
le `Dockerfile` à la racine (cible `website` par défaut, `discord-bot` pour le bot). Au démarrage, le site
applique d'abord les migrations de la base, puis se lance sur le port 3000.

## Ressources du projet « Heritage »

1. **PostgreSQL** : base `heritage`. Son adresse interne va dans `DATABASE_URL` du site.
2. **Site** : dépôt public `Dojojo1/Vigneron-B`, branche `nextjs`, construction par Dockerfile
   (`Dockerfile` à la racine, sans cible à choisir), port 3000, adresse
   `https://heritage.dojojo.be`, contrôle de santé `/api/health`.
3. **Bot** : même dépôt et Dockerfile, cible `discord-bot` (plus tard).

## Variables du site

`DATABASE_URL`, `SITE_URL` (`https://heritage.dojojo.be`), `DISCORD_CLIENT_ID`,
`DISCORD_CLIENT_SECRET`, `DISCORD_GUILD_ID`, `DISCORD_EMPLOYEE_ROLE_ID`, `SITE_OWNER_DISCORD_ID`,
`HERITAGE_SESSION_DAYS` (30) et, quand le bot sera branché, `API_SERVICE_CREDENTIAL`.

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
