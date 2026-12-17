# 0005 — Réécrire le bot en TypeScript dans ce projet

Statut : acceptée (2026-12-17). Remplace [0002](0002-keep-python-bot-protocol.md).

## Contexte

Le propriétaire veut aussi passer le bot `bot_blanchiment` en JavaScript. Le bot actuel (Python,
environ 11 200 lignes) tient trois panneaux Discord (Sales, Machines, Tombola), des rappels et des
tâches de fond, ses propres bases SQLite, une copie de chaque vente et machine dans Google Sheets, un
réglage `/setup` par serveur et une liaison HTTP signée avec le site.

Choix du propriétaire (2026-12-17) :

- **Site seul** : la base du site devient la seule référence. Le nouveau bot n'écrit plus dans Google
  Sheets. L'import des anciennes semaines depuis Google Sheets reste, en lecture seule, côté site.
- **Serveur Vigneron seul** : plus de `/setup`, plus d'outil de réglage web séparé (`bot_setup`). Les
  salons et rôles utilisés par le bot se règlent depuis le site (Conseil des Accès).

## Décision

- Nouveau bot `apps/discord-bot` (discord.js 14, TypeScript), sur le modèle de Carter Family.
- Le bot est une **interface Discord** : panneaux, fenêtres, boutons, rappels, relais. Toutes les règles
  métier (montants, cycles de 285 min, semaines, avancement, tombola) et toutes les données vivent dans
  le serveur du site. Le bot ne touche jamais la base.
- Bot → site : API du site sous `/api/bot/*`, protégée par une clé de service partagée. Les échanges
  sont décrits et validés par Zod dans `packages/contracts`, des deux côtés.
- Site → bot : le site enregistre des demandes (messages à poster, panneaux à rafraîchir) que le bot
  vient chercher et confirme, comme aujourd'hui et comme Carter Family ; un flux en direct pourra
  remplacer la relecture plus tard (ADR 0003).
- Le site actuel et le bot Python **ne sont pas modifiés** et restent en service ensemble. Le nouveau
  site et le nouveau bot basculent **ensemble** (phase 7) ; l'ancien couple reste prêt pour un retour
  arrière.

## Conséquences

- Le protocole HMAC du bot Python n'a plus d'utilité dans ce projet : le module de signature est retiré.
- Moins de code au total : plus de stockage propre au bot, plus de Google Sheets en écriture, plus de
  multi-serveurs, plus de double logique métier.
- Pendant la construction, aucun envoi sur le vrai serveur Discord : transports simulés dans les tests.
  Les essais en conditions réelles se feront avec une application Discord de test sur un serveur de
  test, fournie par le propriétaire.
- Le relais des journaux du coffre (publiés par vinbot) est repris par le nouveau bot ; vinbot lui-même
  n'est pas modifié.
