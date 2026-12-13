import { DeviceStoragePanel } from '../components/DeviceStoragePanel';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { HouseholdPanel } from '../components/HouseholdPanel';
import { SyncPanel } from '../components/SyncPanel';
import type { ExpenseDB } from '../db/schema';
import type { StorageStatus } from '../db/storage';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { SyncEngine } from '../sync/engine';
import type { GoogleAuth } from '../sync/googleAuth';
import type { PickFolder } from '../sync/googlePicker';
import type { SyncProvider } from '../sync/provider';

export interface SettingsPageProps {
  database: ExpenseDB;
  storageStatus: Promise<StorageStatus>;
  googleAuth: GoogleAuth;
  syncProvider: SyncProvider;
  pickFolder: PickFolder;
  syncEngine: SyncEngine;
}

/** Settings (04-ui-design §5.6): device storage, Google account, household and sync for now. */
export function SettingsPage({
  database,
  storageStatus,
  googleAuth,
  syncProvider,
  pickFolder,
  syncEngine,
}: SettingsPageProps) {
  const online = useOnlineStatus();
  return (
    <div className="grid justify-items-start gap-2">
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
    </div>
  );
}
