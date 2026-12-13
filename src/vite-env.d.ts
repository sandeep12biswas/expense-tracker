/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** App version from package.json, injected at build time. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Public Google OAuth client ID. The app never has a client secret (US-002 AC3). */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Optional public browser API key for the Google Picker (restrict it to the Picker API). */
  readonly VITE_GOOGLE_API_KEY?: string;
}
