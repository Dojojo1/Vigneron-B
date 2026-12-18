#!/bin/sh
# Démarrage du site : met d'abord la base à jour, puis lance le site.
# Sans DATABASE_URL, le site démarre sans base (accueil seul). Une migration qui échoue arrête le démarrage.
set -e
if [ -n "$DATABASE_URL" ]; then
  echo "Applying database migrations."
  (cd /app/database && node node_modules/prisma/build/index.js migrate deploy)
fi
exec node apps/website/server.js
