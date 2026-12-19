# 0009 — Déclaration de la semaine depuis le relevé du compte

Statut : acceptée (2026-12-19).

## Contexte

Chaque semaine, le propriétaire remplit à la main un tableau de déclaration à cinq onglets :
Salariés, Factures & encaissements, Dépenses déductibles, Retraits, Subventions & dons. Les
transferts sortants, les retraits et les salaires ont un log dans le jeu, relayé par vinbot
(ADR 0008). L'argent qui rentre (virements reçus) n'a **aucun** log. Le relevé du compte entreprise,
que le jeu laisse copier (date, libellé, montant signé), contient en revanche tous les mouvements.

## Décision

- **Le relevé collé est la source.** Nouvelle page « Déclaration » (droit `declaration` dans le
  Conseil des Accès), semaine par semaine. Le propriétaire y colle le relevé ; il est gardé dans le
  réglage `declaration:<semaine>`, comme la fiche de compta de l'ADR 0008. Seules les lignes de la
  semaine affichée sont prises en compte.
- **Rangement par les règles du propriétaire** : montant positif → Factures & encaissements ;
  libellé « Subvention… » → Subventions & dons ; « Salaire/prime… » → Salaires (déjà dans la fiche de
  compta, hors déclaration) ; « #1 » devant → Dépenses déductibles ; « #2 », autre chose ou rien →
  Retraits.
- **Vérification avec les logs** : chaque sortie est rapprochée d'un log de transfert, de retrait ou
  de salaire de même montant, le même jour (ou à un jour près). Un log sert une fois. Les entrées sont
  rapprochées des factures d'entreprise. La page montre les sorties sans log et les logs absents du
  relevé.
- **Catégorie déductible** devinée d'après l'entreprise payée (donnée par le log) et les mots du
  libellé, parmi les 12 catégories du tableau, écrites à l'identique. Sinon « À choisir » : le choix
  est retenu pour l'entreprise et le libellé (réglage `declarationCategories`) et sert les semaines
  suivantes. Les pourcentages (50 %, 30 %, 75 %) restent calculés par le tableau du propriétaire.
- **Corrections** par ligne (onglet, catégorie, ligne retirée ou remise), gardées avec le relevé et
  rattachées à chaque ligne par son jour, son montant et son libellé : recoller le relevé ne les
  perd pas. Chaque correction est écrite au journal permanent.
- **« Tout copier » par onglet**, dans l'ordre des colonnes du tableau, montant en chiffres seuls,
  sans titres. La colonne « Preuve » (captures faites à la main) n'est pas remplie.

## Conséquences

- Plus de saisie des virements reçus : ils viennent du relevé.
- Le format du relevé copié dans le jeu doit rester « jj/mm/aaaa, libellé, montant » ; une ligne non
  reconnue est comptée à part, sans bloquer le reste.
- Le relevé et ses corrections sont des réglages JSON, comme la fiche de compta (ADR 0008) : ce sont
  des collages de semaine, pas des enregistrements suivis un par un (ADR 0004).
