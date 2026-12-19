# 0012 — Montée de grade groupée et annonce unique

Statut : acceptée (2026-12-19).

## Contexte

Chaque semaine, le propriétaire monte plusieurs employés de grade sur le serveur Discord de
l'entreprise. Pour chacun, il change les rôles, range le ticket perso dans la catégorie du nouveau
grade et met le bon emoji devant son nom. Puis il poste une seule annonce qui liste les promus par
grade. Le bouton « Monter de grade » du site ne traitait qu'une personne et postait un message par
personne.

## Décision

- Sur Quotas & grades, le bouton **« Tout monter de grade »** ouvre une fenêtre avec :
  - les promus proposés, tous cochés s'ils sont prêts ; une personne sans compte Discord, sans rôle
    de grade réglé ou déjà envoyée cette semaine est grisée ;
  - le message de l'annonce, modifiable ;
  - l'aperçu tel qu'il partira.
- Le message est un texte libre : `{promotions}` y est remplacé par la liste des promus. Ils sont
  groupés par nouveau grade, du plus haut au plus bas : « 🍷・Chef de Culture », puis une mention
  par ligne. Le dernier message envoyé est gardé (réglage `promotionMessage`). Le message proposé
  par défaut reprend le modèle du propriétaire : cadre, rappels et signature du Patron et du
  Co-Patron (noms de personnages du jeu, à sa demande).
- Chaque grade a, dans Réglages des grades :
  - une **catégorie de ticket**, choisie parmi celles envoyées par vinbot ;
  - un **emoji de ticket**. Vide, l'emoji est pris dans le nom de la catégorie, sinon du rôle
    Discord, sinon du grade.
- Le site crée une demande `promote` par personne, sans annonce individuelle. Chacune donne le
  rôle, la catégorie et l'emoji. Il crée ensuite une demande `announce` (salon, texte, membres
  mentionnés). vinbot les reçoit dans cet ordre et poste l'annonce après les montées du même
  passage :
  - il découpe l'annonce en messages de 2000 caractères aux fins de ligne ;
  - seuls les promus sont notifiés.
- vinbot renomme le ticket en gardant son séparateur et son nom : « 🧺┆milo-hart » devient
  « 🍷┆milo-hart ». Si le ticket est introuvable ou refusé, les rôles restent changés et l'erreur
  s'affiche sur le site.
- **« Annuler la montée »** : la demande passe au type `promote-cancelled`, en une instruction
  qui dit aussi si vinbot l'avait déjà prise. Pas encore prise : vinbot ne la recevra jamais (sa
  réservation revérifie le type, en une instruction elle aussi). Déjà prise ou faite : une nouvelle
  demande `promote` remet le grade actuel (rôles, catégorie et emoji du ticket), sans annonce. Elle
  vise le grade actuel, donc ne compte jamais comme la montée : la personne redevient proposée.
- Les règles (montée, montée groupée, annulation, demande à vinbot) sont dans
  `server/staff/promotion-store.ts` ; les actions du site ne font que vérifier le droit. Un clic en
  double est refusé dans la transaction.
- Le bouton individuel reste. Il range et renomme aussi le ticket, et garde son annonce
  individuelle.
- Les avertissements pour quota non fait ont été demandés, puis mis de côté par le propriétaire
  (2026-12-19).
