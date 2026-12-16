# 0004 — Une table par type de donnée

Statut : proposée (2026-12-16).

## Contexte

Le site actuel range dossiers, machines, tombola, catalogue et archives de semaine dans une seule
ligne JSON (`domain_store`). Chaque modification relit et réécrit tout le bloc, sous un verrou global.

## Décision

PostgreSQL avec une table par type de donnée (dossiers, machines, véhicules, paiements, semaines…),
des index sur les colonnes filtrées ou triées, et des transactions courtes. Le journal permanent et
l'historique déclaré restent protégés contre toute modification par des règles de la base.

## Conséquences

Lectures et écritures ciblées, donc plus rapides. Le transfert depuis SQLite passe par un script qui
découpe le bloc JSON ; il est testé sur une copie et ses totaux sont comparés à ceux du site actuel.
