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

## Google sign-in (Google Drive sync)

The app syncs through **your own Google Drive**. It signs in with Google Identity Services in the
browser (the OAuth _token_ flow), so there is no server and no client secret. It asks only for the
`drive.file` scope: it can see the files it creates or that you pick, nothing else in your Drive.

You need a free Google Cloud project with an OAuth client ID. One person (the household owner) does
this once:

1. **Create a project.** Open <https://console.cloud.google.com/>, then project menu → **New project**
   (for example "Family Expense Tracker") → **Create**.
2. **Enable the Google Drive API.** **APIs & Services → Library** → search "Google Drive API" →
   **Enable**.
3. **Configure the consent screen.** **APIs & Services → OAuth consent screen** (also called
   **Google Auth Platform → Branding / Audience**):
   - User type **External**, app name "Family Expense Tracker", your email as support and developer
     contact.
   - **Data access / Scopes → Add or remove scopes** → add
     `https://www.googleapis.com/auth/drive.file` (".../auth/drive.file").
   - **Audience → Test users → Add users**: add the Google account of **every family member** who
     will use the app. Leave the app in **Testing**; it allows up to 100 test users, which is plenty
     for a family. Google shows an "unverified app" notice at sign-in; choose **Continue**.
     If someone sees _"… has not completed the Google verification process … Error 403:
     access_denied"_, their account is not on this list yet: add it and try again.
4. **Create the OAuth client ID.** **APIs & Services → Credentials → Create credentials → OAuth
   client ID** → application type **Web application**. Under **Authorized JavaScript origins** add
   every address you open the app from (no path, no trailing slash):
   - `http://localhost:5173` (npm run dev) and `http://localhost:4173` (npm run start)
   - `https://<your-github-user>.github.io` (GitHub Pages)

   No redirect URIs are needed. Click **Create** and copy the **Client ID**
   (`1234…apps.googleusercontent.com`). There is no client secret to keep: the app doesn't use one.

5. **For joining a household: enable the Google Picker API** (**APIs & Services → Library** → "Google
   Picker API" → **Enable**) and, recommended, create an API key for it: **Credentials → Create
   credentials → API key**, then **Edit API key** → _Application restrictions_: **Websites** with
   the addresses above (for example `http://localhost:5173/*`), _API restrictions_: **Google Picker
   API** only. Like the client ID, the key is public by design; the restrictions are what protect it.
6. **Give the client ID (and API key) to the app.**
   - Locally: copy `.env.example` to `.env.local` and set `VITE_GOOGLE_CLIENT_ID=<client id>` (and
     `VITE_GOOGLE_API_KEY=<api key>`), then rebuild (`npm run build`) or restart `npm run dev`.
   - GitHub Pages: **Settings → Secrets and variables → Actions → Variables → New repository
     variable** `VITE_GOOGLE_CLIENT_ID` (and `VITE_GOOGLE_API_KEY`). They are public by design, so
     variables are right, not secrets.

Then open the app and click **Connect Google Drive**. Once you have signed in, the app shows
"Connected as <your email>". **Disconnect** forgets the account on that device and revokes access.

Access tokens last about an hour and are kept only in memory and the browser tab's session
storage, never in the database or in Drive.

### Create a household

After connecting, choose **Create household**. The app creates a folder in your Drive (named
`ExpenseTracker` unless you type another name) holding:

```
ExpenseTracker/
├─ household.json      the household manifest: name, id and devices
└─ devices/
   └─ <deviceId>/      this device's change files: 000001.json, 000002.json, …
```

Anything already recorded on the device is uploaded straight away, in files of up to 500 changes. A
change leaves the device's outbox only after Drive confirms it, so a failed or interrupted upload is
simply retried later, without duplicates.

### Join a household

1. The owner shares the household folder with each family member in Google Drive (right-click →
   **Share** → their Gmail address → **Editor**). Each member must also be a test user (step 3).
2. On the member's device: **Connect Google Drive** with their own account, then **Join existing
   household**. Google's folder picker opens; choose the shared folder (look under **Shared with
   me**).
3. The app checks the folder's `household.json`, creates `devices/<deviceId>/` for this device and
   downloads everything the other devices have written, so the totals match theirs.

If the device already has changes of its own, the app asks first: **add them to the household**
(uploaded after joining) or **discard them**. Picking a folder that isn't a household shows an error
and changes nothing.

> **To check with real accounts:** the app uses the narrow `drive.file` scope, and picking the
> folder in Google's picker is what grants access to it. If a member can join but sees no data,
> tell us: it means Drive didn't extend that access to the files inside the folder.

### Automatic sync

Once a device is in a household, the app syncs on its own while it is open: when it starts, when
the network comes back, 5 seconds after you change something, every 2 minutes while it's on screen,
and when you return to it. **Sync now** (in the Sync panel) syncs immediately. Each sync uploads this
device's changes, then downloads everyone else's; the newer edit wins, so every device ends with the
same data. Only one sync runs at a time, and after a failure the app retries after 30 s, 1 m, 2 m, 5 m
and then every 15 m.

**When two devices change the same thing** (for example both edit one expense while offline), the
change with the newer timestamp wins on every device, and a deletion follows the same rule. The
timestamps are hybrid logical clocks: a device that has seen another device's change always stamps
its next edit after it, even if its own clock is wrong. Different records never conflict.

There is no background sync: a closed app (and iOS, which doesn't allow it) syncs the next time it is
opened. Changes made meanwhile stay queued on the device.

**Offline:** changes you make without a network are saved on the device and queued; they upload by
themselves as soon as the network is back (no button to press). Closing the app in the middle of a
sync is safe: a change leaves the queue only after Drive confirms it, an upload that already reached
Drive is recognised and not repeated, and a download resumes where it stopped. With the app open in
several tabs, only one tab syncs at a time (a Web Lock), so nothing is uploaded twice.

**Sync status.** A badge in the header always shows one of: **Synced**, **Pending (n)** (changes
waiting to upload), **Syncing**, **Offline**, **Sign-in needed** or **Error** (**Not syncing** before
the device is in a household). Tap **Sign-in needed** to sign in to Google again: a Google sign-in
lasts about an hour, and changes keep queuing meanwhile. Tap **Error** to see what went wrong, when
the app will retry, and **Try again now**. Tap **Synced** or **Pending (n)** to sync now: the badge
shows **Syncing**, then the result (the same as **Sync now** in the Sync panel).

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
- **Default categories.** On first launch the app creates 19 categories and the keyword rules from
  the design (`src/db/seed.ts`). Every device creates exactly the same rows (fixed ids, the lowest
  possible sync timestamp), so a household never ends up with two sets, and any edit or deletion
  wins over the default on every device. A device seeds only once, so deleted defaults stay deleted.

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
| `npm run generate-pwa-assets`     | Regenerates the brand's PWA icons from its `icon.svg` (`BRAND=<id>` for others) |

## Project layout

```
src/
  brand/           brand config (name, icons, fonts, palette); examples/ holds a second brand.
                   Build another brand with BRAND=<id> npm run build. Its assets folder is the site root.
  styles/          design tokens (tokens.css) and WCAG contrast checks
  App.tsx          routes inside the responsive app shell
  components/      AppShell/ (sidebar, bottom nav, header, FAB) and feature components
  pages/           one component per route; placeholders until each screen's story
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
