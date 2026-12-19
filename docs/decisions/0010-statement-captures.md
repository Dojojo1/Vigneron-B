# 0010 — Preuves découpées dans les captures du relevé

Statut : acceptée (2026-12-19).

## Contexte

Le tableau de déclaration demande une preuve (capture d'écran) par opération. Le propriétaire
faisait une capture par ligne, à la main, puis allait la chercher dans ses dossiers. Le relevé du
jeu tient sur quelques écrans : quelques captures montrent toutes les lignes de la semaine.

## Décision

- **Captures ajoutées dans une fenêtre** (bouton « Ajouter des captures ») : Ctrl+V, clic sur le
  cadre pour choisir des images, ou glisser-déposer, plusieurs à la suite. Le collage n'est écouté
  que tant que la fenêtre est ouverte.
- **Lues dans le navigateur** avec tesseract.js (anglais, modèle LSTM). Les fichiers de lecture
  sont copiés depuis `node_modules` dans `public/ocr` au build (`scripts/copy-ocr.mjs`, hors du
  dépôt) et servis par le site : aucun service extérieur, aucune image envoyée au site. Les
  captures sont gardées dans le navigateur (IndexedDB, une liste par semaine,
  `components/domain/capture-store.ts`) : elles reviennent après un rechargement (F5), jusqu'à
  « Effacer les captures » (2026-12-19, à la demande du propriétaire).
- **Rapprochement** (`server/staff/proof.ts`, testé) : même jour, même montant, libellé le plus
  ressemblant ; une ligne lue sert une fois. La lecture tolère les défauts connus (barres de date
  perdues ou lues comme un 1, « $ » lu comme « % » ou comme un chiffre collé au dernier groupe,
  mot à une ou deux lettres près). Le montant est lu dans la dernière colonne, repérée par l'écart
  entre les mots.
- **Preuve = la ligne seule**, découpée sans retouche dans la capture d'origine (de la moitié de
  l'écart avec la ligne du dessus à celle du dessous). Copiée en image, téléchargée, ou agrandie
  dans la page d'un clic. Rien n'est redessiné : une ligne absente des captures reste « Pas sur les
  captures ».
- **« Tout copier »** met dans le presse-papiers le texte habituel et, s'il y a des preuves, le
  même tableau en HTML avec l'image en dernière colonne : un tableur qui accepte les images collées
  les reçoit, sinon le texte seul est collé. Le tableau de la DOT ne les prend pas : il veut une
  image par case. D'où « Copier la preuve N » : une preuve après l'autre, dans l'ordre des lignes,
  la ligne en cours surlignée.
- **Contrôle** : lignes du relevé absentes des captures, opérations des captures absentes du relevé.
  Le texte collé reste la source ; la lecture d'image n'est qu'un second contrôle.

## Conséquences

- Environ 15 Mo de fichiers de lecture servis par le site, chargés seulement à la première capture.
- La lecture peut se tromper sur un chiffre : une ligne signalée est à vérifier à l'œil.
