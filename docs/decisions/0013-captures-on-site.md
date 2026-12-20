# 0013 — Captures du relevé gardées sur le site

Statut : acceptée (2026-12-20). Remplace la garde dans le navigateur de [0010](0010-statement-captures.md).

## Contexte

Les captures du relevé (page Déclaration) étaient gardées dans le navigateur (IndexedDB). Le
propriétaire les a perdues plusieurs fois : nettoyage du navigateur, autre navigateur ou autre PC.
Il a choisi de les garder sur le site.

## Décision

- Table `StatementCapture` : semaine (lundi « AAAA-MM-JJ »), ordre d'ajout, type et octets de
  l'image, auteur. Code dans `server/staff/capture-store.ts`, testé sur une base jetable.
- Envoi une capture à la fois par une action serveur (10 Mo au plus, 60 par semaine). Le site
  reconnaît l'image à ses premiers octets (PNG, JPG, WebP) et refuse le reste.
- Images servies par `/api/captures/[id]` à qui peut ouvrir la Déclaration ; liste par semaine
  par une action serveur. Aucune image dans les pages, ni dans le journal.
- « Effacer les captures » vide la semaine sur le site, avec une ligne au journal permanent.
- Les semaines de plus de 5 semaines sont effacées à chaque ajout.
- **Hors sauvegarde quotidienne** (`SKIPPED_TABLES`) : images lourdes et passagères, qui
  gonfleraient chaque sauvegarde complète. La déclaration elle-même reste sauvegardée.
- La lecture (tesseract.js) et le découpage des preuves restent dans le navigateur, comme avant.
- Les captures qu'un navigateur gardait déjà sont envoyées au site à la première ouverture de leur
  semaine, puis retirées du navigateur (code à retirer une fois inutile).

## Conséquences

- Les captures reviennent sur tout appareil connecté, et après un nettoyage du navigateur.
- Une base perdue fait perdre les captures (pas la déclaration) : il suffit de les recoller.
