import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpenseDB } from '../../src/db/schema';
import {
  PERSIST_SETTING_KEY,
  ensurePersistentStorage,
  type PersistRecord,
} from '../../src/db/storage';
import { initLocalData } from '../../src/db/startup';
import { freshDbName, openDb, restart } from './dbHelpers';

function fakeStorage({ persisted = false, grant = false } = {}) {
  let isPersisted = persisted;
  return {
    persisted: vi.fn(async () => isPersisted),
    persist: vi.fn(async () => {
      isPersisted = grant;
      return grant;
    }),
  };
}

const fixedNow = () => new Date('2027-01-05T10:00:00.000Z');

async function savedRecord(db: ExpenseDB) {
  return (await db.settings.get(PERSIST_SETTING_KEY))?.value as PersistRecord | undefined;
}

// AC1: the app requests persistent storage from the browser on first launch.
describe('ensurePersistentStorage (AC1)', () => {
  let db: ExpenseDB;
  beforeEach(() => {
    db = openDb(freshDbName());
  });
  afterEach(async () => {
    await db.delete();
  });

  it('requests persistent storage on first launch and records the answer', async () => {
    const storage = fakeStorage({ grant: true });
    await expect(ensurePersistentStorage(db, storage, fixedNow)).resolves.toBe('persistent');
    expect(storage.persist).toHaveBeenCalledTimes(1);
    expect(await savedRecord(db)).toEqual({
      requested: true,
      granted: true,
      at: '2027-01-05T10:00:00.000Z',
    });
  });

  it('reports best effort when the browser declines', async () => {
    const storage = fakeStorage({ grant: false });
    await expect(ensurePersistentStorage(db, storage, fixedNow)).resolves.toBe('best-effort');
    expect(await savedRecord(db)).toMatchObject({ requested: true, granted: false });
  });

  it('does not ask again on later launches, even after a restart', async () => {
    const storage = fakeStorage({ grant: false });
    await ensurePersistentStorage(db, storage, fixedNow);
    db = await restart(db);
    await expect(ensurePersistentStorage(db, storage, fixedNow)).resolves.toBe('best-effort');
    expect(storage.persist).toHaveBeenCalledTimes(1);
  });

  it('stays persistent on later launches once granted', async () => {
    const storage = fakeStorage({ grant: true });
    await ensurePersistentStorage(db, storage, fixedNow);
    await expect(ensurePersistentStorage(db, storage, fixedNow)).resolves.toBe('persistent');
    expect(storage.persist).toHaveBeenCalledTimes(1);
  });

  it('does not call persist() when storage is already persistent', async () => {
    const storage = fakeStorage({ persisted: true });
    await expect(ensurePersistentStorage(db, storage, fixedNow)).resolves.toBe('persistent');
    expect(storage.persist).not.toHaveBeenCalled();
    expect(await savedRecord(db)).toMatchObject({ requested: false, granted: true });
  });

  it('treats a failing request as best effort and records it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = {
      persisted: vi.fn(async () => false),
      persist: vi.fn(async (): Promise<boolean> => {
        throw new Error('blocked');
      }),
    };
    await expect(ensurePersistentStorage(db, storage, fixedNow)).resolves.toBe('best-effort');
    expect(warn).toHaveBeenCalled();
    expect(await savedRecord(db)).toMatchObject({ requested: true, granted: false });
  });

  it('reports unsupported, without failing, when the Storage API is missing', async () => {
    await expect(ensurePersistentStorage(db, undefined)).resolves.toBe('unsupported');
    await expect(ensurePersistentStorage(db, {})).resolves.toBe('unsupported');
    expect(await savedRecord(db)).toBeUndefined();
  });
});

describe('initLocalData (AC1)', () => {
  let db: ExpenseDB;
  afterEach(async () => {
    await db.delete();
  });

  it('creates the device identity and requests persistence at start-up', async () => {
    db = openDb(freshDbName());
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', {
      ...navigator,
      storage: { persist, persisted: async () => false },
    });
    try {
      await expect(initLocalData(db)).resolves.toBe('persistent');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(persist).toHaveBeenCalledTimes(1);
    expect(await db.syncState.count()).toBe(1);
  });

  it('never rejects, so a storage failure cannot stop the app', async () => {
    db = openDb(freshDbName());
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(db.syncState, 'get').mockRejectedValue(new Error('QuotaExceededError'));
    await expect(initLocalData(db)).resolves.toBe('unsupported');
    expect(error).toHaveBeenCalled();
  });
});
