import type { Brand } from './types';

/**
 * Default brand: the design in docs/04-ui-design.md (teal accent, Inter + Space Grotesk).
 * Copy this file to rebrand, or add one under src/brand/examples/ and build with BRAND=<id>.
 */
const brand: Brand = {
  id: 'default',
  name: 'Family Expense Tracker',
  shortName: 'Family Expenses',
  description: 'Private, offline-first expense tracking for your household.',
  assetsDir: 'src/brand/assets/default',
  logo: 'icon.svg',
  fonts: {
    sans: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",
    display: "'Space Grotesk', Inter, system-ui, sans-serif",
    imports: [
      '@fontsource/inter/400.css',
      '@fontsource/inter/500.css',
      '@fontsource/inter/600.css',
      '@fontsource/inter/700.css',
      '@fontsource/space-grotesk/500.css',
      '@fontsource/space-grotesk/600.css',
      '@fontsource/space-grotesk/700.css',
    ],
  },
  palette: {
    light: {
      accent: '#0f766e',
      'accent-hover': '#115e59',
      'accent-soft': '#e0f2ef',
      'on-accent': '#ffffff',
      'need-text': '#0f5e57',
      'need-bg': '#e0f2ef',
      'hero-fill': '#5eead4',
    },
    dark: {
      accent: '#2dd4bf',
      'accent-hover': '#5eead4',
      'accent-soft': '#123a35',
      'on-accent': '#0f1513',
      'need-text': '#99f6e4',
      'need-bg': '#123a35',
    },
  },
  themeColor: '#0f766e',
  backgroundColor: '#ffffff',
};

export default brand;
