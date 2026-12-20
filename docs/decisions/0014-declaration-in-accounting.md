# 0014 — Déclaration rangée dans la Comptabilité

Statut : acceptée (2026-12-20).

## Contexte

Le propriétaire passait d'une page à l'autre : la Comptabilité calcule le bénéfice et les impôts
avec le relevé de la Déclaration. Il a demandé une seule page, avec les onglets de la Déclaration
sous les chiffres DOT et un récapitulatif à l'arrivée.

## Décision

- La page Comptabilité montre, de haut en bas : les cinq chiffres DOT (CA brut, dépenses
  déductibles, bénéfice, impôts, reste), la barre du relevé et des captures, puis les onglets en
  trois rangées : **Comptes** (Fiche de compta, Récapitulatif, À verser, Primes, Barème DOT),
  **Déclaration** (Factures & encaissements, Dépenses déductibles, Retraits, Subventions & dons,
  Salaires, Contrôle) et **Logs du jeu** (Transferts, Factures, À vérifier).
- La page s'ouvre sur « Fiche de compta ». « Récapitulatif » (onglet à part) : paie, contrôle du
  compte, marge avant la tranche suivante, meilleurs vendeurs et points à régler, chacun menant à
  son onglet. La barre du relevé, compacte, n'apparaît que dans les onglets de la Déclaration.
- « Paie versée » est fusionnée dans « À verser » : les versements du jeu cochent les lignes
  qu'ils couvrent (`server/staff/payments.ts`, testé).
- Les droits ne changent pas : la partie Déclaration n'apparaît qu'à qui a le droit `declaration`.
  Pour lui, `/app/declaration` renvoie vers la Comptabilité et l'entrée du menu disparaît. Qui a
  la Déclaration sans la Comptabilité garde la page seule.
- Code : `DeclarationPart` (declaration-page.tsx) est posée dans la Comptabilité ; les onglets
  groupés viennent de `useTabs` (`list(label, groups)`).

## Conséquences

- L'onglet « Contrôle » de la Déclaration a pour adresse `?tab=control` (avant `check`, pris par
  « À vérifier » de la Comptabilité).
- Les captures restent chargées en passant d'un onglet à l'autre de la page.
