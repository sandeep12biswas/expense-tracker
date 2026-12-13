import { defineConfig, devices } from '@playwright/test';

const port = 4173;
/** Serves a build made for GitHub Pages' project path, to prove sub-path hosting (US-002). */
const pagesPort = 4174;
/** Serves the performance harness (tests/perf) for the budget tests (US-005). */
const perfPort = 4175;
/** Serves a build of the sample second brand (US-007 AC2): BRAND=indigo. */
const brandPort = 4176;
export const PAGES_BASE = '/expense-tracker/';
export const E2E_GOOGLE_CLIENT_ID = '000000000000-e2etest.apps.googleusercontent.com';

export default defineConfig({
  testDir: 'tests/e2e',
  expect: {
    // Screenshot tests (US-010): small tolerance for anti-aliasing differences between machines.
    toHaveScreenshot: { maxDiffPixelRatio: 0.0005, animations: 'disabled', caret: 'hide' },
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  // Uses the installed Google Chrome (also preinstalled on GitHub's Ubuntu runners).
  projects: [
    {
      name: 'chromium',
      testIgnore: /(pages|perf|brand|visual)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    },
    {
      name: 'mobile-chrome',
      testIgnore: /(pages|perf|brand|visual)\.spec\.ts/,
      use: { ...devices['Pixel 7'], channel: 'chrome' },
    },
    {
      name: 'github-pages',
      testMatch: /pages\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        channel: 'chrome',
        baseURL: `http://localhost:${pagesPort}`,
      },
    },
    {
      name: 'brand',
      testMatch: /brand\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        baseURL: `http://localhost:${brandPort}`,
      },
    },
    // US-010 AC3: screenshots of the shell and every base component (viewports set per test).
    {
      name: 'visual',
      testMatch: /visual\.spec\.ts/,
      // Fixed locale and time zone so native controls (e.g. date inputs) render the same everywhere.
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        locale: 'en-IN',
        timezoneId: 'Asia/Kolkata',
      },
    },
    {
      name: 'visual-brand',
      testMatch: /visual\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        locale: 'en-IN',
        timezoneId: 'Asia/Kolkata',
        baseURL: `http://localhost:${brandPort}`,
      },
    },
    {
      name: 'perf',
      testMatch: /perf\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        baseURL: `http://localhost:${perfPort}`,
      },
    },
  ],
  // Service workers only behave like production in a production build, served by the
  // dependency-free Node server that `npm run start` uses.
  webServer: [
    {
      command: `npm run build && node scripts/serve.mjs --port ${port}`,
      // A dummy public client ID so "Connect Google Drive" is enabled; Google is stubbed in tests.
      // VITE_GALLERY adds the component gallery the screenshot tests use (US-010).
      env: { VITE_GOOGLE_CLIENT_ID: E2E_GOOGLE_CLIENT_ID, VITE_GALLERY: 'true' },
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --outDir dist-pages && node scripts/serve.mjs --root dist-pages --base ${PAGES_BASE} --port ${pagesPort}`,
      env: { BASE_PATH: PAGES_BASE },
      url: `http://localhost:${pagesPort}${PAGES_BASE}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --config vite.perf.config.ts && node scripts/serve.mjs --root dist-perf --port ${perfPort}`,
      url: `http://localhost:${perfPort}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --outDir dist-brand && node scripts/serve.mjs --root dist-brand --port ${brandPort}`,
      env: { BRAND: 'indigo', VITE_GALLERY: 'true' },
      url: `http://localhost:${brandPort}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
