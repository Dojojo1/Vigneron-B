# 0015 — Historique Factures depuis le salon Discord des factures

Statut : acceptée (2026-12-20), en pause depuis le 2026-12-21 (voir PLAN.md).

## Contexte

Les factures des fournisseurs (Benny's, Globe Oil, LS Custom, WorldWays…) sont postées sur le
serveur Discord de l'entreprise (932301610128912414), dans le salon 1489690685308407958, un fil par
semaine (« S45 », « S51 »…). Un message = une dépense : souvent un titre (« Benny's 50.800 $ ») et un
lien vers le salon du fournisseur, parfois seulement des images. Le propriétaire veut tout retrouver
sur le site, depuis le début, et que ces factures servent de preuve dans la Déclaration.

## Décision

- **vinbot** (déjà sur ce serveur, avec sa clé `GAME_LOGS_API_TOKEN`) lit le salon et ses fils,
  historique compris (fils archivés), télécharge les **fichiers d'origine** des images (les liens
  Discord expirent) et les envoie au site, un message à la fois, par `/api/bot/invoices`. Il demande
  d'abord au site quels messages il a déjà, pour ne rien renvoyer deux fois.
- Le site garde chaque facture (table `SupplierInvoice`) et ses images (`SupplierInvoiceImage`),
  **hors de la sauvegarde GitHub** (trop lourd). Semaine : celle du fil (« S51 » + année de création
  du fil), sinon celle du message.
- Titre : entreprise et montant lus dans le texte (« 6.240$ » = 6 240 $). Sinon, entreprise tirée du
  lien vers le salon du fournisseur (« Benny's | FlashBack FA » → « Benny's »).
- Lecture des images dans le navigateur (tesseract.js, comme les captures du relevé), image agrandie
  et contrastée : date, montant (net à payer / total), entreprise. Le résultat est gardé sur le site.
- **Date lue hors de la semaine du fil : avertissement sur le site, rien n'est changé.** Toute valeur
  peut être corrigée à la main ; la correction est gardée.
- Page **« Historique Factures »** dans le menu de gauche (droit `invoices`) : par semaine puis par
  date, recherche par nom sans tenir compte des majuscules, accents et apostrophes, totaux.
- Ensuite : rattachement aux lignes de la Déclaration par montant dans la même semaine (colonne
  Preuve : facture d'abord, capture du relevé en secours).

## Étapes (cocher dans PLAN.md)

1. Site : tables, contrat, route `/api/bot/invoices` (déjà connus + envoi), lecture du titre, tests.
2. vinbot : module qui lit le salon et ses fils, historique compris, et envoie au site ; tests.
3. Site : page « Historique Factures », images servies par `/api/invoices/[id]`, recherche.
4. Site : lecture des images (date, montant, nom), avertissement de date, corrections à la main.
5. Site : factures dans la colonne Preuve de la Déclaration.
