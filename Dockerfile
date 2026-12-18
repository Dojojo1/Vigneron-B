# syntax=docker/dockerfile:1
# Contexte : racine du dépôt. Cibles : website (par défaut, dernière étape) et discord-bot.
FROM node:26.13.1-slim AS dependencies
WORKDIR /workspace
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.26.0
COPY . .
RUN pnpm install --frozen-lockfile

FROM dependencies AS website-build
RUN pnpm exec turbo run build --filter=@heritage/website...
RUN mkdir -p apps/website/public

# Outil Prisma et migrations, pour mettre la base à jour au démarrage du site.
FROM dependencies AS database-tools
RUN pnpm --filter @heritage/database deploy /database

FROM dependencies AS discord-bot-build
RUN pnpm exec turbo run build --filter=@heritage/discord-bot...
RUN pnpm --filter @heritage/discord-bot deploy --prod /out

FROM node:26.13.1-slim AS discord-bot
WORKDIR /app
ENV NODE_ENV=production
COPY --from=discord-bot-build --chown=node:node /out ./
USER node
# Connects to Discord only when DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are set.
CMD ["node", "dist/index.js"]

# Site : dernière étape, construite quand aucune cible n'est choisie (réglage par défaut de Coolify).
FROM node:26.13.1-slim AS website
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# OpenSSL : requis par le moteur de migration de Prisma.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=website-build --chown=node:node /workspace/apps/website/.next/standalone ./
COPY --from=website-build --chown=node:node /workspace/apps/website/.next/static ./apps/website/.next/static
COPY --from=website-build --chown=node:node /workspace/apps/website/public ./apps/website/public
COPY --from=database-tools --chown=node:node /database ./database
COPY --chown=node:node infrastructure/docker/website-start.sh ./start.sh
USER node
EXPOSE 3000
CMD ["sh", "./start.sh"]
