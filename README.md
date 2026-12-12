# Family Expense Tracker

A private, offline-first expense tracker for a household. It runs entirely in the browser as an
installable Progressive Web App (PWA). There is no backend: data stays on your devices and, once
sync is set up, in your own Google Drive.

## Requirements

- Node.js 20 or later
- npm 9 or later

## Run it

```bash
npm install
npm run dev          # development server with hot reload: http://localhost:5173
```

The service worker is only active in a production build. To try the installed, offline app:

```bash
npm run build        # type-checks and writes static files to dist/
npm run start        # serves dist/ at http://localhost:4173 (Node.js only)
```

`localhost` counts as a secure origin, so the app can be installed from there on a laptop.

## Hosting

The app is **static files only**: `npm run build` writes HTML, JS, CSS, icons and a service worker to
`dist/`. There is no server code and no server-side secret; Google sign-in (when connected) uses the
browser-only OAuth token flow with a public client ID. `npm run check:static` verifies the build.

### On your own computer

`npm run start` serves `dist/` with `scripts/serve.mjs`, a small server that needs nothing but
Node.js 20+:

```bash
node scripts/serve.mjs --root dist --port 4173              # http://localhost:4173/
node scripts/serve.mjs --root dist --base /expense-tracker/  # imitate GitHub Pages' path
```

Any static server works, provided it serves `index.html` for unknown in-app paths.

### On GitHub Pages

`.github/workflows/pages.yml` builds with `BASE_PATH=/<repo>/` and deploys on every push to `main`.
One-time setup by the repository owner:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.** This publishes the app at
   `https://<user>.github.io/<repo>/`. Only app code is published; no data ever leaves your devices
   except to your own Google Drive.
2. Optional, once Google sign-in is set up: **Settings → Secrets and variables → Actions →
   Variables → `VITE_GOOGLE_CLIENT_ID`**. A client ID is public, so it is a variable, not a secret.

To build for a sub-path yourself: `BASE_PATH=/expense-tracker/ npm run build`. The manifest uses a
relative `start_url` and `scope`, so the same files work at any path.

### Other static hosts

Netlify, Cloudflare Pages, Vercel, S3 or Azure Static Web Apps: upload `dist/` and configure a
fallback from unknown paths to `index.html` (or copy it to `404.html`).

### Configuration

Copy `.env.example` to `.env.local`. Every `VITE_*` value is compiled into the public app, so never
put a secret there; the app needs none.

### Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on pushes to `develop` and `main`:
`npm audit` (high severity), lint, type check, format check, unit tests with coverage, build,
`check:static`, and the Playwright tests in Chrome, including a GitHub Pages sub-path build.

## Install the app

| Device                            | How                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| Laptop (Chrome / Edge)            | Open the app, then click the install icon in the address bar, or menu → **Install app**. |
| Android (Chrome)                  | Open the hosted HTTPS URL, then menu → **Install app** / **Add to Home screen**.         |
| iPhone / iPad (Safari, iOS 16.4+) | Open the hosted HTTPS URL, tap **Share** → **Add to Home Screen**.                       |

Phones need the HTTPS URL (for example GitHub Pages), because browsers only install apps from a
secure origin and a phone can't reach your laptop's `localhost`.

After the first load the app starts with no network. When a new version is published, the app shows
**"A new version is available"** with a **Reload** button.

## Data storage

All data lives on the device in IndexedDB (through [Dexie](https://dexie.org)):

- **Persistent storage:** on first launch the app asks the browser not to clear its data
  (`navigator.storage.persist()`). It asks only once; the result is shown under **This device →
  Storage**. Chrome grants it automatically to installed apps and frequently used sites.
- **Money is integer paise.** ₹1,234.50 is stored as `123450`. Amounts are parsed from text with
  integer arithmetic (`src/lib/money.ts`), and the write path refuses any `…Paise` field that isn't a
  whole number.
- **One write path.** `src/db/repo.ts` saves each change and an outbox entry in the same IndexedDB
  transaction, so every change is queued for sync and survives the app being closed. The outbox is
  cleared only after the sync upload is confirmed.

## Performance budget

`npm run test:perf` runs `tests/e2e/perf.spec.ts` in Chrome with the CPU slowed 4× (Lighthouse's
mid-range phone setting), against 20,000 generated transactions (`tests/perf/generate.ts`):

| Budget (NFR-06)                                   | Enforced now                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Dashboard renders 20,000 transactions in < 300 ms | Data half: reading and totalling the month in < 150 ms. Rendering is added with the dashboard (US-501). |
| 500-row statement parsed and shown in < 3 s       | Added with the statement import (US-301 / US-306).                                                      |

It runs in CI as part of `npm run test:e2e`.

## Scripts

| Script                            | What it does                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                     | Vite development server                                                         |
| `npm run build`                   | Type-check and build the static site into `dist/`                               |
| `npm run start`                   | Serve `dist/` on port 4173 with the dependency-free Node server                 |
| `npm run preview`                 | Serve `dist/` with Vite's preview server                                        |
| `npm run check:static`            | Check that `dist/` holds only static files and no secrets                       |
| `npm test`                        | Unit tests (Vitest)                                                             |
| `npm run test:coverage`           | Unit tests with a coverage report                                               |
| `npm run test:e2e`                | Builds, serves and runs the Playwright PWA tests in the installed Google Chrome |
| `npm run test:perf`               | Performance budget tests only (Chrome, CPU slowed 4×)                           |
| `npm run lint`                    | ESLint                                                                          |
| `npm run typecheck`               | TypeScript, strict mode                                                         |
| `npm run format` / `format:check` | Prettier                                                                        |
| `npm run generate-pwa-assets`     | Regenerates the app icons in `public/` from `public/icon.svg`                   |

## Project layout

```
public/            icon source (icon.svg) and generated PWA icons
src/
  App.tsx          app shell (placeholder until the full layout lands)
  db/              IndexedDB schema, the write path (repo), device identity, storage persistence
  lib/             pure helpers (money in paise)
  sync/            hybrid logical clock
  pwa/             web app manifest and service worker registration
  hooks/           React hooks (online / offline status)
  components/      UI components (update prompt, device storage panel)
tests/
  unit/            Vitest unit tests
  e2e/             Playwright tests: installability, offline start, durable storage
```
