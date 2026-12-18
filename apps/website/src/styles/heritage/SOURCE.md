# Apparence du site actuel

Copie **telle quelle** des feuilles de style et des images de `Vigneron-B-propre/static/`
(copie du 2026-12-18), pour garder l'apparence à l'identique : verre, nuit, animations.

- Ne pas reformater ces fichiers (ils sont exclus de Prettier) : ils restent comparables à l'original.
- Seul changement : les adresses `…svg?v=4` deviennent `…svg` (le site les met en cache lui-même).
- Ordre de chargement : celui de `static/index.html`, repris dans `src/app/layout.tsx`.
- Images non utilisées par les styles non copiées (drapeaux, fumée, bokeh).
- Les ajouts du nouveau site vont dans `src/styles/site.css`, chargé en dernier.
