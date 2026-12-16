# Plan de migration — L’Héritage en Next.js

Dernière mise à jour : 2026-12-16. Statut : **à valider par le propriétaire**.

## But

Refaire le site de gestion L’Héritage avec la même technologie que Carter Family (Next.js, React,
PostgreSQL), en le rendant **plus réactif**, **sans perdre une donnée ni une règle** et **sans couper le
site actuel** pendant la construction.

Le site actuel (`Vigneron-B-propre`, Python FastAPI + SQLite, interface sur GitHub Pages) reste la
référence et reste en service jusqu’à la bascule. Le bot Python (`bot_blanchiment`) n’est pas modifié.

## Règles du chantier

1. Le site actuel et sa base ne sont jamais modifiés par ce projet ; on les lit seulement.
2. Chaque page est refaite, comparée à l’actuelle, puis cochée ci-dessous. Pas de page suivante avant.
3. Le bot Python continue de fonctionner sans changement : même signatures, mêmes messages (ADR 0002).
4. Les données sont transférées par un script, testé d’abord sur une copie de la base (phase 6).
5. Un seul gros chantier à la fois : la réécriture du bot en JavaScript est hors de ce plan.

## Inventaire du site actuel

### Connexion et accès

| Fonction                                                                               | Refaite |
| -------------------------------------------------------------------------------------- | :-----: |
| Connexion Discord (OAuth2), rôle « Employé » obligatoire                               |    ☐    |
| Grade = rôle Discord le plus haut ; rôles synchronisés depuis Discord                  |    ☐    |
| Droits par grade, page par page (Conseil des Accès)                                    |    ☐    |
| Administrateur Suprême (propriétaire) : accès total                                    |    ☐    |
| Accès individuels par code pour les personnes extérieures (pages choisies, expiration) |    ☐    |
| Blocage / déblocage d’un compte, nouveau code, suppression                             |    ☐    |
| Accès coupé quand le bot signale un changement de rôle ou un départ du serveur         |    ☐    |
| Sessions longues (30 jours), renouvelées à l’usage ; déconnexion                       |    ☐    |
| Ordre du menu choisi par le propriétaire                                               |    ☐    |
| Profil « Mon Registre » : nom affiché et photo personnalisés                           |    ☐    |

### Pages

| Page                            | Contenu et actions                                                                                                                                                          | Refaite |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: |
| Tableau de bord                 | Chiffres clés, état du bot, rappels des machines                                                                                                                            |    ☐    |
| Gestion Blanchiments (dossiers) | Ajouter, compléter, terminer, mettre en attente, avancement, annuler un dossier ; références courtes par semaine ; clôture de la semaine et archives ; rapprochement coffre |    ☐    |
| Gestion Machines                | Lancer (5 machines × 200 000, cycle 4 h 45), modifier l’heure, récupérer / annuler la récupération, annuler ; confirmées par le bot                                         |    ☐    |
| Véhicule tombola                | Fiche de tombola, ajouter un véhicule, achat, paiements (un / tous / remise à zéro), suppression véhicule et semaine ; catalogue des véhicules                              |    ☐    |
| Historique                      | Mouvements du domaine, archives hebdomadaires importées de Google Sheets (import toujours utilisé)                                                                          |    ☐    |
| Statistiques                    | Totaux, historique déclaré de l’entreprise, totaux par semaine et par mois                                                                                                  |    ☐    |
| Classements                     | Lancements de la semaine et du domaine                                                                                                                                      |    ☐    |
| Journal permanent               | Toutes les actions, impossible à modifier ou supprimer ; filtres et détail                                                                                                  |    ☐    |
| Logs                            | Journaux du coffre relayés par le bot, exclusions                                                                                                                           |    ☐    |
| Équipe                          | Membres et photos                                                                                                                                                           |    ☐    |
| Conseil des Accès               | Droits, accès individuels, historique de l’entreprise, état de la liaison avec le bot                                                                                       |    ☐    |

### Liaison avec le bot Python

| Échange                          | Rôle                                                                                      | Refait |
| -------------------------------- | ----------------------------------------------------------------------------------------- | :----: |
| Signature HMAC                   | Même format que le site actuel ; **compatibilité prouvée par test** (`signature.test.ts`) |   ☑    |
| `POST /internal/bot/events`      | Bot prêt, changement de rôles, de membre, départ, actions                                 |   ☐    |
| `GET /internal/bot/commands`     | Le bot vient chercher les demandes du site (machines-v1, business-v1)                     |   ☐    |
| `POST /internal/bot/ack`         | Le bot confirme le résultat d’une demande                                                 |   ☐    |
| `POST /internal/bot/resolve`     | Résolution administrative d’une demande bloquée                                           |   ☐    |
| `GET /internal/bot/coffre-alert` | Le bot demande s’il faut alerter sur un écart du coffre                                   |   ☐    |
| Anti-rejeu                       | Chaque requête du bot n’est acceptée qu’une fois (nonce, 120 s)                           |   ☐    |

### Données (base actuelle → PostgreSQL)

Dans le site actuel, toutes les données métier (dossiers, machines, tombola, catalogue, archives de
semaine) sont rangées **dans un seul gros bloc JSON** (`domain_store`). Chaque modification réécrit tout
le bloc. C’est une cause de lenteur et de risque. La nouvelle base aura **une table par type de
donnée** (ADR 0004).

| Données actuelles                                   | Nouvelle base                                  | Transférées |
| --------------------------------------------------- | ---------------------------------------------- | :---------: |
| Membres, rôles, droits, accès individuels, blocages | Tables membres, grades, droits, accès          |      ☐      |
| Dossiers de blanchiment, archives de semaine        | Tables dossiers, semaines                      |      ☐      |
| Machines, liens avec le bot                         | Table machines                                 |      ☐      |
| Tombola, véhicules, paiements, catalogue            | Tables tombola, véhicules, paiements           |      ☐      |
| Demandes au bot et confirmations                    | Tables demandes, confirmations                 |      ☐      |
| Journal permanent (≈ 63 000 lignes en novembre)     | Table journal, protégée contre la modification |      ☐      |
| Logs et contrôles du coffre                         | Tables coffre                                  |      ☐      |
| Historique déclaré de l’entreprise                  | Table historique, protégée                     |      ☐      |
| Photos de profil                                    | Stockées en base (comme Carter Family)         |      ☐      |

## Objectifs de vitesse

Mesurés comme dans l’audit du 10 novembre 2026, sur chaque page avant de la cocher :

- Affichage de la page : **au moins aussi rapide** que l’actuel (≈ 0,5 s sur l’accueil).
- Réponse d’une action : affichée **immédiatement** (affichage optimiste), confirmée ensuite.
- Confirmation du bot : visible **sans attendre de rechargement** (temps réel, ADR 0003), au lieu des
  relectures toutes les 15 à 30 s.
- JavaScript envoyé au navigateur : le minimum (Server Components par défaut).

## Phases

| Phase | Contenu                                                                                                 | État    |
| ----- | ------------------------------------------------------------------------------------------------------- | ------- |
| 0     | Inventaire, plan, projet de base, compatibilité des signatures du bot                                   | ✅ fait |
| 1     | Déménager le **site actuel** tel quel sur le VPS (adresse fixe, fin de ngrok, sauvegardes)              | à faire |
| 2     | Fondations : base PostgreSQL, connexion Discord, grades, droits, sessions, accès par code, mise en page | à faire |
| 3     | Liaison avec le bot Python (tous les échanges ci-dessus) et temps réel                                  | à faire |
| 4     | Pages une par une : Machines, Dossiers, Tombola, puis Tableau de bord, Historique, Stats, Classements…  | à faire |
| 5     | Journal permanent, Logs, Conseil des Accès, Équipe, Profil                                              | à faire |
| 6     | Script de transfert des données, essais sur une copie, comparaison des totaux avec le site actuel       | à faire |
| 7     | Mise en ligne sur le VPS à côté de l’ancien, bascule, ancien site gardé prêt pendant quelques semaines  | à faire |

La phase 1 concerne le site actuel, pas ce projet. Elle est recommandée en premier : elle règle la
dépendance à ngrok et donne un point de départ stable.

## Questions ouvertes

Voir [STATUS.md](STATUS.md), section « Questions pour le propriétaire ».
