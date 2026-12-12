import type { ManifestOptions } from 'vite-plugin-pwa';

export const APP_NAME = 'Family Expense Tracker';
export const APP_SHORT_NAME = 'Expenses';
/** `--accent` from docs/ui-mockups/tokens.css (light theme). */
export const THEME_COLOR = '#0F766E';
export const BACKGROUND_COLOR = '#FFFFFF';

/**
 * Web app manifest. `start_url` and `scope` are relative, so the same build works at the
 * root of localhost and under a sub-path such as GitHub Pages' `/expense-tracker/`.
 */
export const appManifest: Partial<ManifestOptions> = {
  id: './',
  name: APP_NAME,
  short_name: APP_SHORT_NAME,
  description: 'Private, offline-first expense tracking for your household.',
  lang: 'en-IN',
  dir: 'ltr',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'any',
  theme_color: THEME_COLOR,
  background_color: BACKGROUND_COLOR,
  categories: ['finance', 'productivity'],
  icons: [
    { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
    { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
