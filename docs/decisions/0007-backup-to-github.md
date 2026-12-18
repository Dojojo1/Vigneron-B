# 0007 — Sauvegarde quotidienne vers un dépôt GitHub privé

Statut : acceptée (2026-12-18). Reprise de Carter Family (son ADR 0021).

## Contexte

Toutes les données du domaine (dossiers, machines, tombola, journal, accès) ne vivent plus que dans
la base du serveur OVH. Aucune sauvegarde n'était programmée : la perte du serveur effacerait tout
depuis la mise en ligne. Le dépôt du code est public : il ne peut pas recevoir les données.

## Décision

- **Dépôt GitHub privé à part** (`heritage-save`), réservé aux sauvegardes. Le site y écrit avec un
  jeton « fine-grained » limité à ce seul dépôt (permission Contents en écriture).
- **Variables du site** : `BACKUP_GITHUB_REPO` (`propriétaire/nom`) et `BACKUP_GITHUB_TOKEN`. Une
  manquante ou invalide : sauvegarde désactivée, signalée dans le Conseil des Accès.
- **Contenu** : toutes les tables du domaine dans `sauvegardes/<date>.json.gz`, avec la dernière
  migration appliquée ; montants, dates et photos gardent leur type. Restent dehors les tables
  passagères (sessions, connexions Discord en cours, clés d'envoi, file du bot). Un test échoue si
  une nouvelle table n'est ni sauvegardée ni écartée.
- **Rythme** : chaque jour entre 7 h et 8 h (Paris) ; une sauvegarde manquée part au redémarrage.
  Bouton « Sauvegarder maintenant » dans le Conseil des Accès, avec la date de la dernière et
  l'erreur éventuelle.
- **Restauration** : `pnpm db:restore <dossier du dépôt cloné> [fichier]` remplit une base **neuve**
  (migrations appliquées, encore inutilisée), en une seule transaction.

## Conséquences

- Environ 1 Mo compressé par jour aujourd'hui : quelques centaines de Mo par an. On pourra ne garder
  que les 30 derniers jours et un par mois si le dépôt devient gros.
- Le dépôt contient des données réelles et les empreintes des codes d'accès : il reste privé, et le
  jeton se garde comme un mot de passe (Coolify seulement). Un jeton qui fuit n'ouvre que ce dépôt.
- Le jeton expire (au plus un an) : la sauvegarde échoue alors et le Conseil des Accès le montre.
