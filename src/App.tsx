import { DeviceStoragePanel } from './components/DeviceStoragePanel';
import { UpdatePrompt } from './components/UpdatePrompt';
import { db, type ExpenseDB } from './db/schema';
import type { StorageStatus } from './db/storage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { APP_NAME } from './pwa/manifest';

const NEVER: Promise<StorageStatus> = new Promise(() => {});

export interface AppProps {
  database?: ExpenseDB;
  /** Result of the start-up persistent-storage request (see `initLocalData`). */
  storageStatus?: Promise<StorageStatus>;
}

/** Placeholder shell: the full responsive layout arrives with US-009. */
export function App({ database = db, storageStatus = NEVER }: AppProps) {
  const online = useOnlineStatus();

  return (
    <>
      <main className="shell">
        <img
          className="logo"
          src={`${import.meta.env.BASE_URL}icon.svg`}
          alt=""
          width={72}
          height={72}
        />
        <h1>{APP_NAME}</h1>
        <p className="tagline">Private, offline-first expense tracking for your household.</p>
        <p className={online ? 'status' : 'status offline'} data-testid="network-status">
          {online ? 'Online' : 'Offline – everything still works'}
        </p>
        <DeviceStoragePanel database={database} storageStatus={storageStatus} />
        <p className="version">Version {__APP_VERSION__}</p>
      </main>
      <UpdatePrompt />
    </>
  );
}
