/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** App version from package.json, injected at build time. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Public Google OAuth client ID. The app never has a client secret (US-002 AC3). */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Optional public browser API key for the Google Picker (restrict it to the Picker API). */
  readonly VITE_GOOGLE_API_KEY?: string;
  /** "true" adds the /__gallery route for the screenshot tests (US-010). Never in production. */
  readonly VITE_GALLERY?: string;
}

/** The build's brand (US-007), from the brand config selected by BRAND. */
declare module 'virtual:brand' {
  const brand: import('./brand/types').ClientBrand;
  export default brand;
}

/** Palette and font tokens of the build's brand, overriding src/styles/tokens.css. */
declare module 'virtual:brand.css';

/** The brand's self-hosted font stylesheets. */
declare module 'virtual:brand-fonts';
