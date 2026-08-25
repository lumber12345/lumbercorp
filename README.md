# LumberCorp

A mobile-first Torn companion app: dashboard, timers, planner, travel margin watchlist, faction ops, encrypted local key vault, offline PWA, push backend scaffold, live Torn API proxy, live market refreshes, Capacitor mobile wrapper, and target/chain assist tools.

## Run

```bash
cd /home/user/lumbercorp
npm start
```

Open the preview on port `3000`.

## Upgraded features

### Core Torn dashboard

- Bars, cooldowns, travel, profile, cash/networth, chain timer, quick Torn links.
- Smart next-action planner for gym, crimes, travel, finance, faction, and war mode.
- Timer deck with local browser notifications and custom reminders.

### Real API widgets

- `/api/torn` proxy supports `user`, `faction`, `market`, `company`, `torn`, and `key` sections.
- User sync tries progressively safer user selections.
- Faction sync tries `basic,chain` then `basic` and populates faction cards when key permissions allow it.
- Market refresh queries `market/:itemId` with `itemmarket,bazaar` fallbacks for watchlist entries that include a Torn item ID.

### Encrypted key vault

- Browser-side AES-GCM key encryption.
- PBKDF2-SHA256 passphrase derivation with random salt and IV.
- The passphrase is never stored.
- Plaintext key storage can be disabled with **Remember plaintext key** off.

### Offline PWA

- `public/sw.js` caches the app shell.
- API calls degrade gracefully while offline.
- Manifest and icon included for install/add-to-home-screen flows.

### Push backend scaffold

- `/api/push/status`
- `/api/push/subscribe`
- `/api/push/test`

Remote Web Push requires the optional `web-push` dependency and VAPID keys:

```bash
npm install
npm run push:keys
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
npm start
```

Local browser timer alerts work without VAPID.

### Target/chain assist

- Target scoring board.
- Mark-hit rotation penalties.
- Copyable chain-saver calls.
- Chain cadence/hits-left logic.
- Faction war-mode integration.

### Mobile wrapper

- Capacitor config in `capacitor.config.json`.
- Mobile instructions in `mobile/README.md`.
- Scripts:

```bash
npm install
npm run cap:add:android
npm run cap:add:ios
npm run cap:sync
```

## Files

- `server.js` — static server, Torn API proxy, push backend endpoints.
- `public/index.html` — app shell.
- `public/styles.css` — responsive dark/wood UI.
- `public/app.js` — single-page app logic.
- `public/sw.js` — offline cache + push notification service worker.
- `public/manifest.webmanifest` and `public/icon.svg` — PWA metadata/icon.
- `capacitor.config.json` — Android/iOS wrapper config.
- `mobile/README.md` — native wrapper setup notes.
- `scripts/generate-vapid.js` — VAPID key generator.

## API key safety

Use the narrowest custom/limited Torn API key that supports the widgets you enable. LumberCorp does not perform gameplay actions; it only reads data and displays reminders/planning suggestions.
