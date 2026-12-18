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
