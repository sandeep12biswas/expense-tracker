import { useEffect, useRef, useState } from 'react';
import {
  registerServiceWorker,
  type ApplyUpdate,
  type ServiceWorkerCallbacks,
} from '../pwa/registerServiceWorker';

export interface UpdatePromptProps {
  /** Injected for tests; defaults to the real service worker registration. */
  register?: (callbacks: ServiceWorkerCallbacks) => ApplyUpdate | null;
}

/**
 * Registers the service worker and tells the user when the app is ready offline
 * or when a new version is waiting.
 */
export function UpdatePrompt({ register = registerServiceWorker }: UpdatePromptProps) {
  const [offlineReady, setOfflineReady] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const applyUpdate = useRef<ApplyUpdate | null>(null);
  const registered = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in development; register only once.
    if (registered.current) return;
    registered.current = true;
    applyUpdate.current = register({
      onOfflineReady: () => setOfflineReady(true),
      onNeedRefresh: () => setNeedRefresh(true),
      onRegisterError: (error) => console.error('Service worker registration failed', error),
    });
  }, [register]);

  if (needRefresh) {
    return (
      <div className="toast" role="alert">
        <span>A new version is available.</span>
        <button
          type="button"
          className="button primary"
          onClick={() => void applyUpdate.current?.()}
        >
          Reload
        </button>
        <button type="button" className="button" onClick={() => setNeedRefresh(false)}>
          Later
        </button>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div className="toast" role="status">
        <span>Ready to work offline.</span>
        <button type="button" className="button" onClick={() => setOfflineReady(false)}>
          OK
        </button>
      </div>
    );
  }

  return null;
}
