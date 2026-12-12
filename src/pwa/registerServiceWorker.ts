import { registerSW } from 'virtual:pwa-register';

export interface ServiceWorkerCallbacks {
  /** The app shell is cached: the app will now start with no network. */
  onOfflineReady?: () => void;
  /** A new version is installed and waiting; call the returned update function to switch. */
  onNeedRefresh?: () => void;
  onRegisterError?: (error: unknown) => void;
}

/** Activates the waiting service worker and reloads the page onto the new version. */
export type ApplyUpdate = () => Promise<void>;

/**
 * Registers the generated Workbox service worker that caches the app shell (NFR-03).
 * Returns `null` when the browser has no service worker support, so the app still runs online.
 */
export function registerServiceWorker(
  callbacks: ServiceWorkerCallbacks = {},
  nav: Navigator | undefined = globalThis.navigator,
): ApplyUpdate | null {
  if (!nav || !('serviceWorker' in nav)) {
    return null;
  }
  const updateSW = registerSW({
    immediate: true,
    onOfflineReady: callbacks.onOfflineReady,
    onNeedRefresh: callbacks.onNeedRefresh,
    onRegisterError: callbacks.onRegisterError,
  });
  return () => updateSW(true);
}
