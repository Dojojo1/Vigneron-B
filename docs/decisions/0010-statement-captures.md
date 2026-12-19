# 0010 — Preuves découpées dans les captures du relevé

Statut : acceptée (2026-12-19).

## Contexte

Le tableau de déclaration demande une preuve (capture d'écran) par opération. Le propriétaire
faisait une capture par ligne, à la main, puis allait la chercher dans ses dossiers. Le relevé du
jeu tient sur quelques écrans : quelques captures montrent toutes les lignes de la semaine.

## Décision

- **Captures collées sur la page Déclaration** (Ctrl+V n'importe où sur la page, glisser-déposer
  ou choix de fichiers), plusieurs à la suite.
- **Lues dans le navigateur** avec tesseract.js (anglais, modèle LSTM). Les fichiers de lecture
  sont copiés depuis `node_modules` dans `public/ocr` au build (`scripts/copy-ocr.mjs`, hors du
  dépôt) et servis par le site : aucun service extérieur, aucune image envoyée ni enregistrée. Les
  captures disparaissent au rechargement de la page.
- **Rapprochement** (`server/staff/proof.ts`, testé) : même jour, même montant, libellé le plus
  ressemblant ; une ligne lue sert une fois. La lecture tolère les défauts connus (barres de date
  perdues ou lues comme un 1, « $ » lu comme « % », « S » ou « 5 »).
- **Preuve = bande de la capture d'origine** autour de la ligne, sous les titres des colonnes :
  copiée en image (Ctrl+V dans le tableau) ou téléchargée. Rien n'est redessiné : une ligne absente
  des captures reste « Pas sur les captures ».
- **Contrôle** : lignes du relevé absentes des captures, opérations des captures absentes du relevé.
  Le texte collé reste la source ; la lecture d'image n'est qu'un second contrôle.

## Conséquences

- Environ 15 Mo de fichiers de lecture servis par le site, chargés seulement à la première capture.
- La lecture peut se tromper sur un chiffre : une ligne signalée est à vérifier à l'œil.
