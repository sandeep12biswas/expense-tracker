import { getSyncState } from './device';
import type { ExpenseDB } from './schema';
import { seedDefaults } from './seed';
import { ensurePersistentStorage, type StorageStatus } from './storage';

/**
 * Runs once at app start: creates this device's identity and the default categories on first
 * launch, and asks the browser to keep the app's storage. Never rejects; local storage problems must not stop the app.
 */
export async function initLocalData(db: ExpenseDB): Promise<StorageStatus> {
  try {
    await getSyncState(db);
    await seedDefaults(db);
    return await ensurePersistentStorage(db);
  } catch (error) {
    console.error('Local storage could not be initialised', error);
    return 'unsupported';
  }
}
