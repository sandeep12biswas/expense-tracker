import type { Config } from 'tailwindcss';

/**
 * Maps the design tokens (src/styles/tokens.css) to Tailwind classes, per
 * docs/04-ui-design.md §2.4. Every value is a CSS variable, so changing a token (or the
 * brand) re-skins the app without touching components. Loaded from src/index.css (@config).
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-muted': 'var(--surface-muted)',
        border: 'var(--border)',
        'border-strong': 'var(--border-strong)',
        ink: { DEFAULT: 'var(--ink)', 2: 'var(--ink-2)', 3: 'var(--ink-3)' },
        accent: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          soft: 'var(--accent-soft)',
        },
        'on-accent': 'var(--on-accent)',
        need: { DEFAULT: 'var(--need)', text: 'var(--need-text)', bg: 'var(--need-bg)' },
        want: {
          DEFAULT: 'var(--want)',
          solid: 'var(--want-solid)',
          text: 'var(--want-text)',
          bg: 'var(--want-bg)',
        },
        positive: 'var(--positive)',
        negative: { DEFAULT: 'var(--negative)', bar: 'var(--negative-bar)' },
        warning: { text: 'var(--warning-text)', bg: 'var(--warning-bg)' },
        hero: {
          DEFAULT: 'var(--hero)',
          sub: 'var(--hero-sub)',
          track: 'var(--hero-track)',
          fill: 'var(--hero-fill)',
          on: 'var(--on-hero)',
        },
        backdrop: 'var(--backdrop)',
      },
      // Font names live in the tokens (and later the brand), not here.
      fontFamily: { sans: ['var(--font-sans)'], display: ['var(--font-display)'] },
      borderRadius: {
        badge: 'var(--r-badge)',
        field: 'var(--r-field)',
        card: 'var(--r-card)',
        sheet: 'var(--r-sheet)',
        chip: 'var(--r-chip)',
      },
      boxShadow: {
        fab: 'var(--shadow-fab)',
        sheet: 'var(--shadow-sheet)',
        seg: 'var(--shadow-seg)',
        pop: 'var(--shadow-pop)',
      },
      maxWidth: { content: 'var(--content-max)' },
      width: { sidebar: 'var(--sidebar-w)' },
    },
  },
} satisfies Config;
