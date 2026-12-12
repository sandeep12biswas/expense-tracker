import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_DEVICE_NAME, getSyncState, newDeviceId } from '../../src/db/device';
import type { ExpenseDB } from '../../src/db/schema';
import { freshDbName, openDb, restart } from './dbHelpers';

describe('device identity', () => {
  let db: ExpenseDB;
  afterEach(async () => {
    await db.delete();
  });

  it('generates 8 lowercase hex characters', () => {
    db = openDb(freshDbName());
    const ids = new Set(Array.from({ length: 50 }, newDeviceId));
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(ids.size).toBeGreaterThan(45);
  });

  it('creates the sync state once on first launch', async () => {
    db = openDb(freshDbName());
    const first = await getSyncState(db);
    expect(first).toMatchObject({
      deviceName: DEFAULT_DEVICE_NAME,
      nextBatchSeq: 1,
      cursors: {},
      hlcLast: null,
      householdRef: null,
    });
    expect(await getSyncState(db)).toEqual(first);
    expect(await db.syncState.count()).toBe(1);
  });

  it('keeps the same device id after an app restart', async () => {
    db = openDb(freshDbName());
    const { deviceId } = await getSyncState(db);
    db = await restart(db);
    expect((await getSyncState(db)).deviceId).toBe(deviceId);
  });
});
