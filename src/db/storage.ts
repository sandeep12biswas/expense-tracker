import type { ExpenseDB } from './schema';

export type StorageStatus = 'persistent' | 'best-effort' | 'unsupported';

export const PERSIST_SETTING_KEY = 'storage.persist';

export interface PersistRecord {
  /** Whether `navigator.storage.persist()` was called. */
  requested: boolean;
  granted: boolean;
  at: string;
}

type PersistApi = Pick<StorageManager, 'persist' | 'persisted'>;

/**
 * Asks the browser not to evict the app's data (C-2, R-2). The request is made once, on first
 * launch, and its result saved, so browsers that prompt the user (Firefox) don't ask every time.
 */
export async function ensurePersistentStorage(
  db: ExpenseDB,
  storage: Partial<PersistApi> | undefined = globalThis.navigator?.storage,
  now: () => Date = () => new Date(),
): Promise<StorageStatus> {
  if (typeof storage?.persist !== 'function' || typeof storage.persisted !== 'function') {
    return 'unsupported';
  }
  const record = (await db.settings.get(PERSIST_SETTING_KEY))?.value as PersistRecord | undefined;

  if (await storage.persisted()) {
    if (!record) await save(db, { requested: false, granted: true, at: now().toISOString() });
    return 'persistent';
  }
  if (record) {
    // Already asked on an earlier launch; don't ask again.
    return 'best-effort';
  }

  let granted = false;
  try {
    granted = await storage.persist();
  } catch (error) {
    console.warn('Persistent storage request failed', error);
  }
  await save(db, { requested: true, granted, at: now().toISOString() });
  return granted ? 'persistent' : 'best-effort';
}

function save(db: ExpenseDB, value: PersistRecord) {
  return db.settings.put({ key: PERSIST_SETTING_KEY, value });
}
