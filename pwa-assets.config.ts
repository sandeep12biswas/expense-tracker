import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config';
import { loadBrand } from './vite-plugins/brand.ts';

// Generates the PWA icons for a brand from its icon.svg: BRAND=<id> npm run generate-pwa-assets
const brand = await loadBrand();

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...preset,
    maskable: { ...preset.maskable, resizeOptions: { background: brand.themeColor } },
    apple: { ...preset.apple, resizeOptions: { background: brand.themeColor } },
  },
  images: [`${brand.assetsDir}/icon.svg`],
});
