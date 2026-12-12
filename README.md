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
npm run start        # serves dist/ at http://localhost:4173
```

`localhost` counts as a secure origin, so the app can be installed from there on a laptop.

### Deploying under a sub-path

GitHub Pages serves a project at `https://<user>.github.io/<repo>/`. Build with the base path set:

```bash
BASE_PATH=/expense-tracker/ npm run build
```

The manifest uses relative `start_url` and `scope`, so the same files work at any path.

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

## Scripts

| Script                              | What it does                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                       | Vite development server                                                         |
| `npm run build`                     | Type-check and build the static site into `dist/`                               |
| `npm run start` / `npm run preview` | Serve `dist/` on port 4173                                                      |
| `npm test`                          | Unit tests (Vitest)                                                             |
| `npm run test:coverage`             | Unit tests with a coverage report                                               |
| `npm run test:e2e`                  | Builds, serves and runs the Playwright PWA tests in the installed Google Chrome |
| `npm run lint`                      | ESLint                                                                          |
| `npm run typecheck`                 | TypeScript, strict mode                                                         |
| `npm run format` / `format:check`   | Prettier                                                                        |
| `npm run generate-pwa-assets`       | Regenerates the app icons in `public/` from `public/icon.svg`                   |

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
