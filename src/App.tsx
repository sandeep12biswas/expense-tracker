import { useEffect } from 'react';
import brand from 'virtual:brand';
import { DeviceStoragePanel } from './components/DeviceStoragePanel';
import { GoogleAccountPanel } from './components/GoogleAccountPanel';
import { HouseholdPanel } from './components/HouseholdPanel';
import { SyncBadge } from './components/SyncBadge';
import { SyncPanel } from './components/SyncPanel';
import { UpdatePrompt } from './components/UpdatePrompt';
import { db, type ExpenseDB } from './db/schema';
import type { StorageStatus } from './db/storage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { createSyncEngine, type SyncEngine } from './sync/engine';
import { createGoogleAuth, type GoogleAuth } from './sync/googleAuth';
import { createGoogleDrive } from './sync/googleDrive';
import { createFolderPicker, type PickFolder } from './sync/googlePicker';
import type { SyncProvider } from './sync/provider';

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

/** Placeholder shell: the full responsive layout arrives with US-009. */
export function App({
  database = db,
  storageStatus = NEVER,
  googleAuth = appGoogleAuth,
  syncProvider = appDrive,
  pickFolder = appPickFolder,
  syncEngine = appSyncEngine,
}: AppProps) {
  const online = useOnlineStatus();
  useEffect(() => syncEngine.start(), [syncEngine]);

  return (
    <>
      <header className="app-header">
        <span className="app-header-title" data-testid="brand-name">
          {brand.shortName}
        </span>
        <SyncBadge database={database} engine={syncEngine} auth={googleAuth} />
      </header>
      <main className="shell">
        <img
          className="logo"
          src={`${import.meta.env.BASE_URL}${brand.logo}`}
          alt=""
          width={72}
          height={72}
        />
        <h1>{brand.name}</h1>
        <p className="tagline">Private, offline-first expense tracking for your household.</p>
        <p className={online ? 'status' : 'status offline'} data-testid="network-status">
          {online ? 'Online' : 'Offline – everything still works'}
        </p>
        <DeviceStoragePanel database={database} storageStatus={storageStatus} />
        <GoogleAccountPanel
          database={database}
          auth={googleAuth}
          onConnected={() => void syncEngine.sync('manual')}
        />
        <HouseholdPanel database={database} provider={syncProvider} pickFolder={pickFolder} />
        <SyncPanel database={database} engine={syncEngine} />
        <p className="version">Version {__APP_VERSION__}</p>
      </main>
      <UpdatePrompt />
    </>
  );
}
