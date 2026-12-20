# L’Héritage (Next.js) — consignes

Lire ce fichier, [docs/STATUS.md](docs/STATUS.md) et [docs/PLAN.md](docs/PLAN.md) avant d'intervenir.
Code en anglais, échanges et docs en français.

## Projets à ne pas confondre

- **Ce projet** (`heritage`) : le site Héritage en Next.js, en service sur heritage.dojojo.be. Il vit
  dans la branche `nextjs`, branche principale du dépôt `Dojojo1/Vigneron-B`, déployée par Coolify.
- **Ancien site Python** : retiré. Sa branche `main` a été supprimée de GitHub le 2026-12-19 ; son
  code ne reste que dans la sauvegarde du PC Linux.
- **Ancien bot** (`bot_blanchiment`, Python) : arrêté (confirmé le 2026-12-20), remplacé par
  `apps/discord-bot` (ADR 0005). Son code ne reste que dans la sauvegarde du PC Linux, en lecture.
  Seul le serveur Discord Vigneron est servi.
- **Carter Family** : modèle technique ; ne pas le modifier depuis ce projet.

## Règles

- Aucun secret dans le code, les logs ou la doc. Le `.env` reste privé.
- Aucun envoi Discord réel, aucune connexion à la vraie base ni au site en ligne pour tester.
- Aucune écriture Google Sheets : le nouveau système n'en fait plus ; l'import reste en lecture seule.
- Aucune donnée réelle (base, sauvegarde, export) dans le dépôt : il est public.
- Ne jamais modifier les données du site actuel ; le transfert passe par un script testé sur une copie.
- Un choix structurant = une fiche courte dans [docs/decisions](docs/decisions/README.md).
- Cocher une ligne de [PLAN.md](docs/PLAN.md) seulement après vérification.

## Avant de conclure

Lancer `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`. Ne jamais annoncer
un contrôle non exécuté. Mettre à jour [docs/STATUS.md](docs/STATUS.md) et
[docs/CHANGELOG.md](docs/CHANGELOG.md).
