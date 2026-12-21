# Plan de migration — L’Héritage en Next.js

Dernière mise à jour : 2026-12-20. Statut : **terminé** : plan validé le 2026-12-17, nouveau site et
nouveau bot en service depuis le 2026-12-18. Ce fichier garde l'inventaire de départ ; la suite se
fait selon les demandes du propriétaire (voir [STATUS.md](STATUS.md)).

## But

Refaire le site de gestion L’Héritage **et son bot Discord** avec la même technologie que Carter
Family (Next.js, React, discord.js, PostgreSQL), en les rendant **plus réactifs**, **sans perdre une
donnée ni une règle** et **sans couper le site ni le bot actuels** pendant la construction.

L'ancien site (`Vigneron-B-propre`, Python FastAPI + SQLite) a servi de référence ; il est retiré
depuis la bascule. Le bot Python `bot_blanchiment` est arrêté ; son code reste une référence en
lecture (ADR 0005).

## Règles du chantier

1. Le site actuel, le bot actuel et leurs bases ne sont jamais modifiés par ce projet ; on les lit
   seulement.
2. Chaque page et chaque panneau du bot est refait, comparé à l’actuel, puis coché ci-dessous.
3. Toutes les règles métier vivent dans le serveur du site ; le bot n’est qu’une interface Discord et
   passe par l’API du site (ADR 0005).
4. Les données sont transférées par un script, testé d’abord sur une copie de la base (phase 6).
5. Aucun envoi sur le vrai serveur Discord pour tester : transports simulés et fausses données. Pas
   de serveur Discord de test (choix du propriétaire) ; un envoi réel seulement à sa demande.

## Inventaire du site actuel

### Connexion et accès

| Fonction                                                                               | Refaite |
| -------------------------------------------------------------------------------------- | :-----: |
| Connexion Discord (OAuth2), rôle « Employé » obligatoire                               |   ✅    |
| Grade = rôle Discord le plus haut ; rôles synchronisés depuis Discord                  |   ✅    |
| Droits par grade, page par page (Conseil des Accès)                                    |   ✅    |
| Administrateur Suprême (propriétaire) : accès total                                    |   ✅    |
| Accès individuels par code pour les personnes extérieures (pages choisies, expiration) |   ✅    |
| Blocage / déblocage d’un compte, nouveau code, suppression                             |   ✅    |
| Accès coupé quand le bot signale un changement de rôle ou un départ du serveur         |   ✅    |
| Sessions longues (30 jours), renouvelées à l’usage ; déconnexion                       |   ✅    |
| Ordre du menu choisi par le propriétaire                                               |   ✅    |
| Profil « Mon Registre » : nom affiché et photo personnalisés                           |   ✅    |

### Pages

| Page                                                             | Contenu et actions                                                                                                                                                          | Refaite |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: |
| Tableau de bord                                                  | Chiffres clés, état du bot, rappels des machines                                                                                                                            |   ✅    |
| Gestion Blanchiments (dossiers)                                  | Ajouter, compléter, terminer, mettre en attente, avancement, annuler un dossier ; références courtes par semaine ; clôture de la semaine et archives ; rapprochement coffre |   ✅    |
| Gestion Machines                                                 | Lancer (5 machines × 200 000, cycle 4 h 45), modifier l’heure, récupérer / annuler la récupération, annuler ; confirmées par le bot                                         |   ✅    |
| Véhicule tombola                                                 | Fiche de tombola, ajouter un véhicule, achat, paiements (un / tous / remise à zéro), suppression véhicule et semaine ; catalogue des véhicules                              |   ✅    |
| Historique                                                       | Mouvements du domaine, archives hebdomadaires importées de Google Sheets (import toujours utilisé)                                                                          |   ✅    |
| Statistiques                                                     | Totaux, historique déclaré de l’entreprise, totaux par semaine et par mois                                                                                                  |   ✅    |
| Classements                                                      | Lancements de la semaine et du domaine                                                                                                                                      |   ✅    |
| Journal permanent                                                | Toutes les actions, impossible à modifier ou supprimer ; filtres et détail                                                                                                  |   ✅    |
| Logs                                                             | Journaux du coffre relayés par le bot, exclusions                                                                                                                           |   ✅    |
| Équipe                                                           | Membres et photos                                                                                                                                                           |   ✅    |
| Conseil des Accès                                                | Droits, accès individuels, historique de l’entreprise, état de la liaison avec le bot                                                                                       |   ✅    |
| Employés, Quotas & grades, Recrutements, Comptabilité (ADR 0008) | Logs du jeu relayés par vinbot, liste des employés, quotas, montées de grade par le bot, primes                                                                             |   ✅    |

### Nouveau bot Discord (remplace `bot_blanchiment`, ADR 0005)

Le bot actuel est la référence (copie de lecture dans la sauvegarde du PC Linux). Seul le serveur
Vigneron est servi ; les salons et rôles se règlent sur le site. Plus d’écriture Google Sheets, plus
de `/setup` ni de `bot_setup`.

| Fonction du bot actuel                                                                                     | Refaite |
| ---------------------------------------------------------------------------------------------------------- | :-----: |
| Liaison bot → site : API `/api/bot/*`, clé de service, contrats Zod partagés                               |   ✅    |
| Demandes site → bot (messages, panneaux à rafraîchir), confirmées par le bot                               |   ✅    |
| Synchronisation des rôles et des membres ; accès coupé au départ ou au changement de rôle                  |   ✅    |
| **Panneau Sales** : nouveau dossier (montant, groupe, employé), terminer, modifier, annuler, statut, choix |   ✅    |
| Sales : fils d’annonce, messages de statut restaurés au redémarrage, expiration, remise à zéro du lundi    |   ✅    |
| Sales : avancement calculé à partir des machines récupérées                                                |   ✅    |
| **Panneau Machines** : lancer, relancer, modifier l’heure, récupérée / annuler, remises à zéro             |   ✅    |
| Machines : rappel à la fin du cycle, répété jusqu’à la récupération ; heures affichées tenues à jour       |   ✅    |
| Machines : salon statistiques, salon journal, alerte si un message public est supprimé                     |   ✅    |
| Machines : résolution administrative des anciennes machines bloquées                                       |   ✅    |
| **Panneau Tombola** : prix, véhicules (recherche catalogue, type, prix, semaine), achats, paiements        |   ✅    |
| Commandes d’installation des panneaux (`installer_sales`, `installer_machines`, `installer_tombola`)       |   ✅    |
| Relais des journaux du coffre (publiés par vinbot) vers le site ; alerte sur écart confirmé                |   ✅    |

### Données (base actuelle → PostgreSQL)

Dans le site actuel, toutes les données métier (dossiers, machines, tombola, catalogue, archives de
semaine) sont rangées **dans un seul gros bloc JSON** (`domain_store`). Chaque modification réécrit tout
le bloc. C’est une cause de lenteur et de risque. La nouvelle base aura **une table par type de
donnée** (ADR 0004).

| Données actuelles                                   | Nouvelle base                                  | Transférées |
| --------------------------------------------------- | ---------------------------------------------- | :---------: |
| Membres, rôles, droits, accès individuels, blocages | Tables membres, grades, droits, accès          |     ✅      |
| Dossiers de blanchiment, archives de semaine        | Tables dossiers, semaines                      |     ✅      |
| Machines, liens avec le bot                         | Table machines                                 |     ✅      |
| Tombola, véhicules, paiements, catalogue            | Tables tombola, véhicules, paiements           |     ✅      |
| Demandes au bot et confirmations                    | Tables demandes, confirmations                 |     ✅      |
| Journal permanent (≈ 63 000 lignes en novembre)     | Table journal, protégée contre la modification |     ✅      |
| Logs et contrôles du coffre                         | Tables coffre                                  |     ✅      |
| Historique déclaré de l’entreprise                  | Table historique, protégée                     |     ✅      |
| Photos de profil                                    | Stockées en base (comme Carter Family)         |     ✅      |

## Objectifs de vitesse

Mesurés comme dans l’audit du 10 novembre 2026, sur chaque page avant de la cocher :

- Affichage de la page : **au moins aussi rapide** que l’actuel (≈ 0,5 s sur l’accueil).
- Réponse d’une action : affichée **immédiatement** (affichage optimiste), confirmée ensuite.
- Confirmation du bot : visible **sans attendre de rechargement** (temps réel, ADR 0003), au lieu des
  relectures toutes les 15 à 30 s.
- JavaScript envoyé au navigateur : le minimum (Server Components par défaut).

## Phases

| Phase | Contenu                                                                                              | État    |
| ----- | ---------------------------------------------------------------------------------------------------- | ------- |
| 0     | Inventaire, plan, projet de base                                                                     | ✅ fait |
| 1     | Déménager le **site et le bot actuels** tels quels sur le VPS (disque du PC Linux défaillant)        | ✅ fait |
| 2     | Fondations : base PostgreSQL, contrats partagés, squelette du bot, connexion Discord, grades, droits | ✅ fait |
| 3     | Liaison bot ↔ site (API, demandes, synchronisation des rôles) et temps réel                          | ✅ fait |
| 4     | Machines, Dossiers, Tombola : page du site **et** panneau du bot ensemble, avec rappels et tâches    | ✅ fait |
| 5     | Tableau de bord, Historique, Stats, Classements, Journal, Logs et relais du coffre, Conseil, Équipe  | ✅ fait |
| 6     | Script de transfert des données, essais sur une copie, comparaison des totaux avec le site actuel    | ✅ fait |
| 7     | Mise en ligne sur le VPS, bascule commune site + bot, ancien couple gardé prêt quelques semaines     | ✅ fait |

Ajouts après le plan, faits à la demande du propriétaire : gestion des employés depuis les logs du
jeu (ADR 0008), Déclaration (ADR 0009, 0010, 0013), barème DOT (ADR 0011), montée de grade groupée
(ADR 0012), sauvegarde quotidienne (ADR 0007). Détail dans [CHANGELOG.md](CHANGELOG.md).

## Chantier en cours : Historique Factures (ADR 0015)

**En pause (2026-12-21, à la demande du propriétaire).** L'étape 1, presque finie et non poussée,
est gardée dans la remise git locale (`git stash list` : « Historique Factures — étape 1 en
cours ») : tables, contrat, routes `/api/bot/invoices`, lecture du titre et leurs tests, qui
passaient. Pour reprendre : `git stash pop`, puis contrôles complets et étape 2.

- [ ] 1. Site : tables `SupplierInvoice` / `SupplierInvoiceImage`, contrat, route `/api/bot/invoices`
      (déjà connus + envoi), lecture du titre, tests.
- [ ] 2. vinbot (dépôt privé `Dojojo1/vinbot`) : lecture du salon 1489690685308407958 et de ses fils,
      historique compris, envoi au site ; tests.
- [ ] 3. Site : page « Historique Factures » (menu de gauche), images, recherche par nom et semaine.
- [ ] 4. Site : lecture des images (date, montant, nom), avertissement de date, corrections.
- [ ] 5. Site : factures dans la colonne Preuve de la Déclaration.

## Questions ouvertes

Voir [STATUS.md](STATUS.md), section « Questions pour le propriétaire ».
