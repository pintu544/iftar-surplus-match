# Iftar Surplus Match

Extra iftar packs near you, tonight. A host (masjid, community kitchen, restaurant) posts surplus iftar packs with a pickup area and expiry; a nearby guest claims 1–4 packs with just a first name and gets a 4-digit pickup code. 1 pack = 1 person's iftar.

Built for BuildGood Ramadan Global Buildathon (Social Good) by Pintu Kumar. Guest-only: no accounts, no payments, no chat. Rolling demo listings keep the board alive for judges.

## Flow
Post surplus → board with live countdowns → claim → pickup code → host ticks off codes in host view. Packs decrement atomically (compare-and-swap store); expired/sold-out listings close automatically.

## Stack
Live: https://iftar-surplus-match.azurewebsites.net (Azure App Service, Free F1). Vite + React + TypeScript SPA; shared API in `netlify/functions/api.mjs` served on Azure by `server/server.mjs` with a persistent file-backed CAS store (`server/file-store.mjs`, state under /home/site/data). Netlify Blobs deployment also supported. Pure store logic in `src/lib/store-logic.js` with node:test coverage.

## Develop
npm install && npm test && npm run build
