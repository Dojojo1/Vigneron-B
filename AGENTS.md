# L’Héritage (Next.js) — consignes

Lire ce fichier, [docs/STATUS.md](docs/STATUS.md) et [docs/PLAN.md](docs/PLAN.md) avant d'intervenir.
Code en anglais, échanges et docs en français.

## Projets à ne pas confondre

- **Ce projet** (`heritage`) : nouvelle version Next.js, en construction.
- **Site actuel** (`Vigneron/Vigneron-B-propre`, dépôt `Dojojo1/Vigneron-B`) : en service. Lecture
  seule depuis ce projet. Le dossier `Vigneron/Vigneron-B` est une ancienne copie divergente, plus utilisée : ne jamais
  la pousser.
- **Bot** (`bot_blanchiment`, Python, PC Linux) : projet séparé, non modifié par ce plan.
- **Carter Family** : modèle technique ; ne pas le modifier depuis ce projet.

## Règles

- Aucun secret dans le code, les logs ou la doc. Le `.env` reste privé.
- Aucun envoi Discord réel, aucune connexion à la vraie base ni au site en ligne pour tester.
- Ne jamais modifier les données du site actuel ; le transfert passe par un script testé sur une copie.
- Un choix structurant = une fiche courte dans [docs/decisions](docs/decisions/README.md).
- Cocher une ligne de [PLAN.md](docs/PLAN.md) seulement après vérification.

## Avant de conclure

Lancer `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`. Ne jamais annoncer
un contrôle non exécuté. Mettre à jour [docs/STATUS.md](docs/STATUS.md) et
[docs/CHANGELOG.md](docs/CHANGELOG.md).
