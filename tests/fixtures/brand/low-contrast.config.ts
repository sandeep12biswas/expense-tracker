import type { Brand } from '../../../src/brand/types';

/**
 * Test fixture (US-007 AC3): the indigo brand with an unreadable `ink-3`, so building with
 * BRAND=tests/fixtures/brand/low-contrast.config.ts must fail and name the failing pairs.
 */
const brand: Brand = {
  id: 'low-contrast',
  name: 'Household Ledger',
  shortName: 'Ledger',
  description: 'A calm, private ledger for your family’s money.',
  assetsDir: 'src/brand/examples/indigo',
  logo: 'icon.svg',
  fonts: {
    sans: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
    display: "'IBM Plex Sans', system-ui, sans-serif",
    imports: [
      '@fontsource/ibm-plex-sans/400.css',
      '@fontsource/ibm-plex-sans/500.css',
      '@fontsource/ibm-plex-sans/600.css',
      '@fontsource/ibm-plex-sans/700.css',
    ],
  },
  palette: {
    light: {
      accent: '#4338ca',
      'ink-3': '#b0b0b0',
      'accent-hover': '#3730a3',
      'accent-soft': '#e0e7ff',
      'on-accent': '#ffffff',
      'need-text': '#3730a3',
      'need-bg': '#e0e7ff',
      'hero-fill': '#a5b4fc',
      hero: '#1e1b4b',
    },
    dark: {
      accent: '#a5b4fc',
      'accent-hover': '#c7d2fe',
      'accent-soft': '#26235a',
      'on-accent': '#13112e',
      'need-text': '#c7d2fe',
      'need-bg': '#26235a',
      hero: '#0c0a24',
    },
  },
  themeColor: '#4338ca',
  backgroundColor: '#ffffff',
};

export default brand;
