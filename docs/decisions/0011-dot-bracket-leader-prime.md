# 0011 — Prime du Patron et du Co-Patron par le barème DOT

Statut : acceptée (2026-12-19).

## Contexte

La DOT fixe pour 2026 un barème par tranche de bénéfice de la semaine (LS Nord) : taux, salaire
maximal et prime maximale, pour les employés et pour le patron. Le propriétaire calculait la prime
du Patron et du Co-Patron à la main en fin de semaine.

## Décision

- Le barème est écrit dans le code (`server/staff/tax.ts`, testé) : 13 tranches de 100 $ à
  99 000 000 $, plafond déductible de 2 000 000 $. Un nouveau barème = une modification de ce
  fichier.
- **Bénéfice = CA brut − dépenses déductibles**, d'après le propriétaire :
  - CA brut : colonne « Total entreprise » de la fiche du jeu + onglet « Factures &
    encaissements » de la Déclaration ;
  - déductible : onglet « Dépenses déductibles » de la Déclaration, à la part de sa catégorie
    (dons 30 %, paniers repas 50 %, réinsertion 75 %), + salaire fixe de chaque employé (Réglages
    des grades), sans les primes ; le tout plafonné à 2 000 000 $.
- Le **Patron** reçoit le salaire et la prime « max patron » de la tranche, le **Co-Patron**
  (compté comme employé) ceux « max employé » (décision du propriétaire, 2026-12-19). Ils remplacent
  le salaire fixe et la prime de leur grade, sans condition de quota ; corrections et départ (0 %)
  s'appliquent comme pour tous. Sous 100 $ de bénéfice : ni salaire ni prime du barème.
- Leur salaire dépend de la tranche mais il est lui-même déduit du bénéfice : le site retient la
  **tranche la plus haute qui tient encore une fois leurs salaires déduits** (testé).
- **Impôts** = bénéfice × taux de sa tranche, sans impôt sous 100 $ (testé). Les primes ne sont
  pas déductibles : **reste après primes** = bénéfice − impôts − primes de la semaine.
- **Contrôle du compte** (règle de la DOT, donnée par le propriétaire le 2026-12-20) : solde attendu
  de la semaine = solde réel de la semaine passée + CA total − dépenses déductibles (montant payé)
  − primes − salaires ¼ h (colonne de la fiche du jeu) − salaires (colonne « Salaire », aussi
  déduits du bénéfice, versés depuis le compte) − retraits « #2 » ; les subventions n'y
  entrent pas (la DOT les connaît). Les retraits sont hors bénéfice mais sortent du compte. Le
  solde réel n'est pas lu en direct : le propriétaire le saisit chaque semaine, gardé sur le site
  (réglage `dotWeek:<semaine>`, avec la note pour le DOT). L'écart avec l'attendu est normal
  (blanchiment) : il est montré, jamais corrigé (`server/staff/dot-week.ts`, testé).
- Le calcul est refait à chaque affichage de la Comptabilité, détaillé dans l'onglet « Fiche de compta »
  (le barème seul dans « Barème DOT »)
  (bandeau des chiffres, calcul détaillé repliable, barème avec la tranche de la semaine
  surlignée) :
  il suit la fiche et la Déclaration collées pour la semaine.
- La lecture de la Déclaration enregistrée passe par `server/staff/declaration-store.ts`, partagé
  par la page Déclaration et la Comptabilité.

- **Paie plafonnée par le barème** (décision du propriétaire, 2026-12-20) : chaque employé touche
  au plus le salaire et la prime maximum de la tranche de la semaine (« patron » pour le Patron,
  « employé » pour tous les autres). Le surplus est **reporté à la semaine suivante, dans la même
  case** (salaire en salaire, prime en prime), plafonné à nouveau ; premier report : S51 → S52.
  Sous le barème, rien n'est versé et tout est reporté. Comme les salaires plafonnés sont déduits
  du bénéfice, la tranche retenue est la plus haute qui tient une fois ces salaires déduits.
- **Recrutements = salaire**, pour tous les grades (plus de la prime) : dus même sans quota, sauf
  au départ ; déduits du bénéfice et plafonnés avec le salaire.
- Un employé **parti avec un report** en attente le touche, dans la limite du barème, et sa ligne
  est en rouge dans la fiche pour que le propriétaire décide.
- Le report est recalculé à chaque affichage depuis la S51 (`server/staff/payroll.ts`, testé).
- Un **salaire ou une prime fixés à la main** pour une semaine (Fiche de compta, réglages
  `salaryFix:<lundi>` et `primeFix:<lundi>`) remplacent le montant calculé de la ligne, 0 compris
  (la prime fixée remplace aussi la prime d'office de la direction et l'ancienne correction) ;
  plafond et report s'appliquent toujours. Une part versée n'est jamais négative.
- La paie d'une semaine est **versée la semaine suivante** (lundi ou mardi) : la page d'une
  semaine compte les salaires et primes versés du lundi qui suit au lundi d'après (`payBounds`).

## Conséquences

- La prime n'est juste qu'une fois la fiche du jeu et le relevé de la semaine collés.
- Le salaire fixe réglé pour les grades Patron et Co-Patron n'est plus utilisé.
- Corriger la fiche ou les primes d'une semaine passée change les reports des semaines suivantes.
- Chaque page recalcule les semaines depuis la S51 : à surveiller si elle ralentit au fil des
  mois (il faudrait alors figer le report de chaque semaine close).
