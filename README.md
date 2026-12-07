# Iftar Surplus Match

Extra iftar packs near you, tonight. A host (masjid, community kitchen, restaurant) posts surplus iftar packs with a pickup area and expiry; a nearby guest claims 1–4 packs with just a first name and gets a 4-digit pickup code. 1 pack = 1 person's iftar.

Built for BuildGood Ramadan Global Buildathon (Social Good) by Pintu Kumar. Guest-only: no accounts, no payments, no chat. Rolling demo listings keep the board alive for judges.

## Flow
Post surplus → board with live countdowns → claim → pickup code → host ticks off codes in host view. Packs decrement atomically (Netlify Blobs compare-and-swap); expired/sold-out listings close automatically.

## Stack
Vite + React + TypeScript SPA, Netlify Function API (`netlify/functions/api.mjs`), Netlify Blobs store. Pure store logic in `src/lib/store-logic.js` with node:test coverage.

## Develop
npm install && npm test && npm run build
