/**
 * A brand: everything that changes when the app is rebranded (US-007). One build = one brand,
 * chosen with the BRAND build variable. Components never read colours from here; the palette
 * becomes CSS variables that override the design tokens (src/styles/tokens.css).
 */
export interface Brand {
  /** Short id, also the BRAND value that selects it (e.g. `default`, `indigo`). */
  id: string;
  /** Full name: page title, PWA manifest `name`. */
  name: string;
  /** Home-screen label (manifest `short_name`) and sidebar brand; keep it ≤ 15 characters. */
  shortName: string;
  description: string;
  /**
   * Folder (relative to the repo root) served as the site root. It must hold `icon.svg`,
   * `favicon.ico`, `apple-touch-icon-180x180.png`, `pwa-64x64.png`, `pwa-192x192.png`,
   * `pwa-512x512.png` and `maskable-icon-512x512.png` (see `npm run generate-pwa-assets`).
   */
  assetsDir: string;
  /** Logo file inside `assetsDir`, shown in the app chrome. */
  logo: string;
  fonts: {
    /** CSS font stack for body text, e.g. `Inter, system-ui, sans-serif`. */
    sans: string;
    /** CSS font stack for headings and big numbers. */
    display: string;
    /** Self-hosted font stylesheets to bundle (e.g. `@fontsource/inter/400.css`). No CDNs. */
    imports: string[];
  };
  /**
   * Token overrides (names without `--`) for each theme. Tokens not listed keep their value
   * from tokens.css. The build fails if any text/background pair drops below WCAG AA.
   */
  palette: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  /** Manifest `theme_color` and the `<meta name="theme-color">`. */
  themeColor: string;
  /** Manifest `background_color` (splash screen). */
  backgroundColor: string;
}

/** The part of the brand the running app needs (exposed as `virtual:brand`). */
export type ClientBrand = Pick<Brand, 'id' | 'name' | 'shortName' | 'description' | 'logo'>;
