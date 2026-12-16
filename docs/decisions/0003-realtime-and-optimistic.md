# 0003 — Temps réel et affichage optimiste

Statut : proposée (2026-12-16).

## Contexte

Le site actuel relit les données toutes les 15 à 30 s (et toutes les 2 à 3 s pour certains suivis),
ce qui crée du trafic inutile et retarde l'affichage des confirmations du bot.

## Décision

- Le serveur prévient les navigateurs ouverts d'un changement via Server-Sent Events (SSE). La page
  concernée se met à jour seule ; plus de relecture périodique.
- Les actions sont affichées tout de suite (`useOptimistic`), puis confirmées ou annulées avec un
  message clair.
- Chargement progressif (`Suspense`, `loading.tsx`) : le haut de la page s'affiche sans attendre les
  parties lentes.

## Conséquences

Un seul canal SSE par onglet, reconnecté automatiquement. Le site reste juste si le canal tombe : une
relecture a lieu à la reconnexion.
