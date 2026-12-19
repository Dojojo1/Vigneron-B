# 0008 — Gestion des employés depuis les logs du jeu

Statut : acceptée (2026-12-19).

## Contexte

Le propriétaire veut suivre ses employés sans saisie : quota de bouteilles de la semaine, montées de
grade, recrutements (qui a recruté qui), heures de service, factures des vendeurs, transferts du
compte entreprise avec leur raison, et primes. Le jeu publie tout cela dans des salons Discord de son
serveur, que vinbot (« Quota-Automatique ») lit déjà pour les ventes de vin et le coffre. Les
employés n'ont pas accès au site : ils consultent le Google Sheets tenu par vinbot.

## Décision

- **vinbot relaie, le site décide.** vinbot garde son écriture dans le Google Sheets (ventes, top 5,
  remise à zéro du lundi) et envoie **en plus** chaque ligne lue au site, telle quelle (titre, texte,
  champs, date), par `POST /api/bot/game-logs` avec la clé de service. Une panne d'un côté ne bloque
  pas l'autre.
- **Une table de logs typée** (`GameLog`) plutôt qu'une table par sorte : le texte d'origine est
  gardé, le site en tire le type (vente, embauche, grade, départ, service, facture, transfert),
  l'auteur, la cible, les montants. Une ligne inconnue reste « unknown » et visible. Une ligne déjà
  reçue (`messageId:rang`) est ignorée : vinbot peut renvoyer un lot sans rien doubler.
- **Employés** (`Employee`) connus par leur ID en jeu, créés et complétés par les logs : l'ID Discord
  est présent dans les logs de recrutement et de service ; une vente de vin, qui ne donne que le nom,
  retrouve son vendeur par le nom (sans accents ni casse). Le propriétaire complète à la main ce qui
  manque, une fois.
- **Règles réglables** (grades avec quota minimum et palier, montants de prime, salon d'annonce) dans
  le réglage `staffRules`, validé par `staffRulesSchema`. Corrections de prime par semaine dans
  `BonusAdjustment`.
- **Grade d'un employé** : son grade en jeu (logs « Modification du grade »), relié au rôle Discord
  du même nom (lettres seules, sans accents ni casse) ; à défaut, son rôle Discord de grade.
- **Montée de grade** : proposée par le site, validée d'un clic, inscrite au journal permanent,
  puis exécutée par **vinbot** et annoncée dans le salon réglé. Les employés et leurs rôles de
  grade sont sur le serveur Discord de l'entreprise, où le bot Héritage n'est pas : vinbot envoie au
  site les rôles de ce serveur (`GameRole`) et, toutes les heures, ceux des employés actifs sans
  grade en jeu connu (lus un par un par leur ID, sans intent privilégié), et récupère les montées (`BotRequest` `promote`, route `/api/bot/game-staff`,
  même clé que les logs). Le bot Héritage ne traite plus ces demandes.

## Conséquences

- Les données réelles (liste des employés, logs) restent dans la base, sauvegardée chaque jour
  (ADR 0007) ; jamais dans le dépôt public.
- Un nouveau format de log du jeu n'est pas perdu : il apparaît « à vérifier » jusqu'à ce que le
  lecteur (`apps/website/src/server/staff/parse.ts`) l'apprenne, puis les anciennes lignes peuvent
  être relues.
