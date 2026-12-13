import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell/AppShell';
import { SyncBadge } from './components/SyncBadge';
import { UpdatePrompt } from './components/UpdatePrompt';
import { ToastProvider } from './components/ui/Toast';
import { db, type ExpenseDB } from './db/schema';
import type { StorageStatus } from './db/storage';
import { createSyncEngine, type SyncEngine } from './sync/engine';
import { createGoogleAuth, type GoogleAuth } from './sync/googleAuth';
import { createGoogleDrive } from './sync/googleDrive';
import { createFolderPicker, type PickFolder } from './sync/googlePicker';
import type { SyncProvider } from './sync/provider';
import { AdminPage } from './pages/AdminPage';
import { DashboardPage } from './pages/DashboardPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionsPage } from './pages/TransactionsPage';

/** Component gallery for the screenshot tests (US-010); compiled out unless VITE_GALLERY=true. */
const GalleryPage =
  import.meta.env.VITE_GALLERY === 'true' ? lazy(() => import('./pages/GalleryPage')) : null;

const NEVER: Promise<StorageStatus> = new Promise(() => {});

const appGoogleAuth = createGoogleAuth({ db, clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID });
const appAccessToken = () => appGoogleAuth.getSession()?.accessToken ?? null;
const appDrive = createGoogleDrive({ getAccessToken: appAccessToken });
const appSyncEngine = createSyncEngine({
  db,
  provider: appDrive,
  hasSession: () => appAccessToken() !== null,
});
const appPickFolder = createFolderPicker({
  getAccessToken: appAccessToken,
  clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  apiKey: import.meta.env.VITE_GOOGLE_API_KEY,
});

export interface AppProps {
  database?: ExpenseDB;
  /** Result of the start-up persistent-storage request (see `initLocalData`). */
  storageStatus?: Promise<StorageStatus>;
  googleAuth?: GoogleAuth;
  syncProvider?: SyncProvider;
  pickFolder?: PickFolder;
  syncEngine?: SyncEngine;
}

/** Routes inside the responsive shell (US-009). Must be rendered inside a router. */
export function App({
  database = db,
  storageStatus = NEVER,
  googleAuth = appGoogleAuth,
  syncProvider = appDrive,
  pickFolder = appPickFolder,
  syncEngine = appSyncEngine,
}: AppProps) {
  useEffect(() => syncEngine.start(), [syncEngine]);

  return (
    <ToastProvider>
      <AppShell
        database={database}
        engine={syncEngine}
        syncBadge={<SyncBadge database={database} engine={syncEngine} auth={googleAuth} />}
      >
        <Routes>
          <Route path="/" element={<DashboardPage database={database} />} />
          <Route path="/transactions" element={<TransactionsPage database={database} />} />
          <Route path="/import" element={<PlaceholderPage story="US-301 (Import)" />} />
          <Route path="/admin/*" element={<AdminPage />} />
          <Route
            path="/settings"
            element={
              <SettingsPage
                database={database}
                storageStatus={storageStatus}
                googleAuth={googleAuth}
                syncProvider={syncProvider}
                pickFolder={pickFolder}
                syncEngine={syncEngine}
              />
            }
          />
          {GalleryPage && (
            <Route
              path="/__gallery"
              element={
                <Suspense fallback={null}>
                  <GalleryPage />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
      <UpdatePrompt />
    </ToastProvider>
  );
}
