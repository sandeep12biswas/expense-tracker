import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config';

const brandBackground = '#0F766E';

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...preset,
    maskable: { ...preset.maskable, resizeOptions: { background: brandBackground } },
    apple: { ...preset.apple, resizeOptions: { background: brandBackground } },
  },
  images: ['public/icon.svg'],
});
