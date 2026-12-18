# 0006 — Panneaux du bot branchés sur les règles du site

Statut : acceptée (2026-12-18). Complète [0005](0005-bot-in-typescript.md).

## Contexte

Les panneaux Sales, Machines et Tombola du nouveau bot doivent remplacer ceux du bot actuel sans
casser les messages déjà publiés sur le serveur Vigneron, ni dupliquer les règles du site.

## Décision

- **Mêmes boutons** : le bot reprend les identifiants de boutons du bot actuel (`sale_waiting:42`,
  `machine_recovered`, `tombola_pay_v1:…`). Une fiche est retrouvée par son message Discord
  (`Sale.discordMessageId`, `Machine.discordMessageId` et `noticeMessageIds`,
  `TombolaRecord.discordMessageId`) : les anciens messages restent utilisables après la bascule.
- **Droits par page** : au clic, le bot envoie les rôles Discord de la personne ; le site décide avec
  les mêmes droits que pour le site (Conseil des Accès). Les listes de rôles propres au bot actuel
  disparaissent.
- **Réglages en base** : salons, nom du rôle à mentionner et relais du coffre dans le réglage
  `botConfig` ; personnes et groupes des menus dans `saleChoices`, partagés par le site et le bot.
  Aucun identifiant réel dans le dépôt (il est public).
- **Opérations** : toute opération Discord passe par `/api/bot/action`, puis par la même fonction que
  le site (clé d'envoi = identifiant de l'interaction Discord, journal, demande au bot).
- **Tâches du site** : le reset du lundi, les rappels dus et le curseur du coffre sont décidés par le
  site au passage régulier du bot (`/api/bot/poll`, toutes les 3 secondes). Le premier passage ne
  fait que poser le repère de la semaine.

## Conséquences

- Le bot ne garde aucun état durable à lui (seulement les brouillons de tombola en mémoire).
- Les liens des anciens messages (salons, fils d'annonce, avis des machines, classement de la
  semaine) doivent être repris par un script de transfert avant la bascule.
- Pas encore repris : alerte d'écart du coffre (le contrôle reste visible sur le site), mise à jour
  régulière des heures affichées sur les avis des machines.
