import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { buildManifest } from './src/pwa/manifest.ts';
import { brandPlugin, loadBrand } from './vite-plugins/brand.ts';

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  version: string;
};

// Build-time brand (US-007): BRAND=<id> or a path to a brand config; default otherwise.
const brand = await loadBrand();

export default defineConfig({
  // GitHub Pages serves the app under /<repo>/; set BASE_PATH there. Defaults to the root.
  base: process.env.BASE_PATH ?? '/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  plugins: [
    brandPlugin(brand),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      // Registration is done by src/pwa/registerServiceWorker.ts so the app controls updates.
      injectRegister: false,
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: buildManifest(brand),
      workbox: {
        // Self-hosted brand fonts render offline (US-007 AC4). Only the Latin subsets are
        // precached (Latin-ext has ₹ and the true minus); others load on demand when online.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}', '**/*-latin-*.woff2'],
        // Any in-app URL opened offline gets the cached app shell.
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  preview: {
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // The gallery is test scaffolding for the screenshot tests (US-010).
      exclude: ['src/main.tsx', 'src/vite-env.d.ts', 'src/pages/GalleryPage.tsx'],
      reporter: ['text', 'text-summary'],
    },
  },
});
