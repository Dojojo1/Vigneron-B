# 0002 — Garder le bot Python et son protocole signé

Statut : remplacée par [0005](0005-bot-in-typescript.md) (2026-12-17).

## Contexte

Le bot `bot_blanchiment` (Python, environ 6 000 lignes) échange avec le site par HTTP signé :
`/internal/bot/events`, `commands`, `ack`, `resolve`, `coffre-alert`, protocoles `machines-v1` et
`business-v1`. Le réécrire en même temps que le site doublerait les risques.

## Décision

Le nouveau site reproduit exactement ce protocole : mêmes chemins, mêmes en-têtes
(`x-heritage-timestamp`, `x-heritage-nonce`, `x-heritage-signature`), même signature HMAC-SHA256,
même fenêtre de 60 s, même anti-rejeu. Des valeurs de test calculées par le code Python actuel
vérifient la compatibilité (`apps/website/src/server/bot-bridge/signature.test.ts`).

## Conséquences

À la bascule, il suffit de changer l'adresse du site dans la configuration du bot. Une réécriture du
bot en discord.js reste possible plus tard, comme projet séparé.
