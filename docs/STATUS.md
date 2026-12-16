# État du projet

Dernière mise à jour : 2026-12-16.

## Où on en est

Phase 0 terminée (voir [PLAN.md](PLAN.md)) :

- Inventaire complet du site actuel (`Vigneron-B-propre`) : pages, actions, accès, échanges avec le bot,
  données.
- Projet créé sur le modèle de Carter Family : monorepo pnpm + Turborepo, Next.js 16, React 19,
  TypeScript strict, ESLint, Prettier, Vitest.
- Première brique réelle : la signature des échanges avec le bot Python, avec des valeurs de test
  calculées par le code Python du site actuel. Le nouveau site et le bot parlent donc le même langage.

Sauvegardé sur GitHub dans la branche `nextjs` du dépôt `Dojojo1/Vigneron-B`. La branche `main`
(site actuel, GitHub Pages) n'est pas modifiée.

## Dernières vérifications (2026-12-16)

`pnpm test` (6 tests), `pnpm lint`, `pnpm typecheck`, `pnpm build` et `pnpm format:check` : tous réussis.

## Questions pour le propriétaire

1. **Dossiers et tombola via le bot** : réponse attendue à la lecture du code du bot, que le
   propriétaire va fournir.
2. **VPS** : le même VPS que Carter Family (Coolify) ? Avec quel nom de domaine ?
3. **Apparence** : on garde exactement la direction artistique actuelle (verre, nuit, animations) ?

## Réponses reçues

- 2026-12-16 : dépôt GitHub `Dojojo1/Vigneron-B` (public) réutilisé ; ce projet vit dans la branche
  `nextjs` jusqu'à la bascule. L'ancienne copie locale `Vigneron/Vigneron-B` a été supprimée à la
  demande du propriétaire.
- 2026-12-16 : l'import des anciennes semaines depuis Google Sheets **sert encore** ; il est conservé
  dans le plan (page Historique et Conseil des Accès).

## Limites connues

- Avertissement `pnpm peers check` sur `eslint` (même situation que Carter Family) : sans effet.
