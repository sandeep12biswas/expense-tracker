import type { ManifestOptions } from 'vite-plugin-pwa';
import type { Brand } from '../brand/types';

/**
 * Web app manifest for a brand (US-007). `start_url` and `scope` are relative, so the same
 * build works at the root of localhost and under a sub-path such as GitHub Pages'
 * `/expense-tracker/`. Icon files come from the brand's assets folder (the site root).
 */
export function buildManifest(brand: Brand): Partial<ManifestOptions> {
  return {
    id: './',
    name: brand.name,
    short_name: brand.shortName,
    description: brand.description,
    lang: 'en-IN',
    dir: 'ltr',
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    theme_color: brand.themeColor,
    background_color: brand.backgroundColor,
    categories: ['finance', 'productivity'],
    icons: [
      { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
