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

Rien n’est encore publié : le dépôt git est local, sans dépôt GitHub associé.

## Dernières vérifications (2026-12-16)

`pnpm test` (6 tests), `pnpm lint`, `pnpm typecheck`, `pnpm build` et `pnpm format:check` : tous réussis.

## Questions pour le propriétaire

1. **Dossiers et tombola via le bot** : sur le site en ligne, `HERITAGE_BUSINESS_COMMANDS_ENABLED`
   est-il à `1` ? Autrement dit, le bot exécute-t-il déjà les dossiers et la tombola, ou seulement les
   machines ?
2. **VPS** : le même VPS que Carter Family (Coolify) ? Avec quel nom de domaine ?
3. **Apparence** : on garde exactement la direction artistique actuelle (verre, nuit, animations) ?
4. **Archives Google Sheets** : l’import des anciennes semaines sert-il encore, ou est-il terminé ?
5. **Dépôt GitHub** : créer un dépôt privé `heritage` (comme `Carter-Family`) quand tu le souhaites.

## Limites connues

- Avertissement `pnpm peers check` sur `eslint` (même situation que Carter Family) : sans effet.
