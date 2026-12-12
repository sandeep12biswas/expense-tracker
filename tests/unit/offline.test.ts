import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB, Transaction } from '../../src/db/schema';
import {
  SYNC_LOCK,
  WRITE_DEBOUNCE_MS,
  createSyncEngine,
  type SyncLocks,
} from '../../src/sync/engine';
import { createGoogleDrive } from '../../src/sync/googleDrive';
import { createHousehold, joinHousehold } from '../../src/sync/household';
import { FakeDrive } from '../support/fakeDrive';
import { freshDbName, openDb, restart } from './dbHelpers';
import { FakeDocument, ManualTimers, settle } from './syncHelpers';

const TOKEN = 'tok';

function txn(id: string): Omit<Transaction, 'hlc' | 'updatedBy' | 'deleted'> {
  return {
    id,
    date: '2027-01-05',
    description: `UPI-${id}`,
    amountPaise: 1000,
    direction: 'debit',
    categoryId: null,
    needWantOverride: null,
    notes: '',
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: id,
    createdBy: 'x',
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
  };
}

/** A Web Locks stand-in: callbacks for the same name run one after another. */
function fakeLocks(): SyncLocks & { requested: string[] } {
  const queues = new Map<string, Promise<unknown>>();
  const requested: string[] = [];
  return {
    requested,
    request<T>(name: string, callback: () => Promise<T>) {
      requested.push(name);
      const previous = queues.get(name) ?? Promise.resolve();
      const run = previous.then(callback, callback);
      queues.set(
        name,
        run.catch(() => {}),
      );
      return run;
    },
  };
}

describe('offline changes sync later (US-105)', () => {
  let drive: FakeDrive;
  const dbs: ExpenseDB[] = [];
  const stops: (() => void)[] = [];

  function engineFor(
    db: ExpenseDB,
    opts: { online?: { value: boolean }; fetchFn?: typeof fetch; locks?: SyncLocks | null } = {},
  ) {
    const timers = new ManualTimers();
    const win = new EventTarget();
    const online = opts.online ?? { value: true };
    const engine = createSyncEngine({
      db,
      provider: createGoogleDrive({
        getAccessToken: () => TOKEN,
        fetchFn: opts.fetchFn ?? drive.fetch,
      }),
      hasSession: () => true,
      isOnline: () => online.value,
      now: () => timers.now,
      timers,
      win: win as unknown as Window,
      doc: new FakeDocument() as unknown as Document,
      locks: opts.locks ?? null,
    });
    return { engine, timers, win, online };
  }

  const provider = () => createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: drive.fetch });
  async function owner() {
    const db = openDb(freshDbName());
    dbs.push(db);
    await createHousehold(db, provider(), { name: 'Family' });
    return db;
  }
  async function batchFiles(db: ExpenseDB) {
    const { deviceId } = await getSyncState(db);
    const folder = drive.findPath('Family', 'devices', deviceId)!;
    return drive.childrenOf(folder.id).map((f) => ({
      name: f.name,
      ids: drive.json<{ changes: { row: { id: string } }[] }>(f).changes.map((c) => c.row.id),
    }));
  }

  beforeEach(() => {
    drive = new FakeDrive(TOKEN);
  });
  afterEach(async () => {
    stops.splice(0).forEach((stop) => stop());
    for (const db of dbs.splice(0)) await db.delete();
  });

  describe('AC1: 3 expenses added in airplane mode reach Drive when the network is back', () => {
    it('queues them while offline and uploads all 3 on the `online` event, with no user action', async () => {
      const db = await owner();
      const online = { value: false };
      const { engine, timers, win } = engineFor(db, { online });
      stops.push(engine.start());
      await settle();

      const repo = createRepo(db, { now: () => timers.now });
      for (const id of ['e1', 'e2', 'e3']) {
        await repo.put('transactions', txn(id));
        await settle();
      }
      await timers.advance(WRITE_DEBOUNCE_MS * 3); // the debounced syncs find no network
      expect(engine.getState().last).toEqual({ kind: 'skipped', reason: 'offline' });
      expect(await db.outbox.count()).toBe(3);
      expect(await batchFiles(db)).toEqual([]);

      online.value = true;
      win.dispatchEvent(new Event('online'));
      await settle();
      expect(await db.outbox.count()).toBe(0);
      expect(await batchFiles(db)).toEqual([{ name: '000001.json', ids: ['e1', 'e2', 'e3'] }]);
    });

    it('keeps them through an app restart while still offline', async () => {
      let db = await owner();
      const repo = createRepo(db);
      for (const id of ['e1', 'e2', 'e3']) await repo.put('transactions', txn(id));
      db = await restart(db);
      dbs.push(db);

      const online = { value: false };
      const { engine, win } = engineFor(db, { online });
      stops.push(engine.start());
      await settle();
      expect(await db.outbox.count()).toBe(3);
      online.value = true;
      win.dispatchEvent(new Event('online'));
      await settle();
      expect((await batchFiles(db))[0]!.ids).toEqual(['e1', 'e2', 'e3']);
    });
  });

  describe('AC2: closing the app in the middle of a sync loses and duplicates nothing', () => {
    it('upload sent but the app closed before Drive answered: reopening does not upload it twice', async () => {
      let db = await owner();
      await createRepo(db).putMany('transactions', [txn('e1'), txn('e2')]);
      // The upload reaches Drive, then the app is closed before the response arrives.
      const closing: typeof fetch = async (input, init) => {
        if (String(input).includes('uploadType=multipart')) {
          await drive.fetch(input, init);
          throw new TypeError('The app was closed');
        }
        return drive.fetch(input, init);
      };
      await engineFor(db, { fetchFn: closing }).engine.sync();
      expect(await db.outbox.count()).toBe(2); // not confirmed, so still queued

      db = await restart(db);
      dbs.push(db);
      await expect(engineFor(db).engine.sync()).resolves.toMatchObject({ kind: 'synced' });
      expect(await db.outbox.count()).toBe(0);
      expect(await batchFiles(db)).toEqual([{ name: '000001.json', ids: ['e1', 'e2'] }]);
      expect((await getSyncState(db)).nextBatchSeq).toBe(2);
    });

    it('closed in the middle of a download: reopening resumes, applying each change once', async () => {
      const ownerDb = await owner();
      const repo = createRepo(ownerDb);
      for (const id of ['e1', 'e2', 'e3']) {
        await repo.put('transactions', txn(id));
        await engineFor(ownerDb).engine.sync(); // one batch per expense
      }
      let member = openDb(freshDbName());
      dbs.push(member);
      const folderId = (await getSyncState(ownerDb)).householdRef!.folderId;
      await joinHousehold(member, provider(), { folderId, localData: 'merge' });
      await member.transactions.clear();
      await member.syncState.update('device', { cursors: {} });

      // The second batch download is cut off by the app closing.
      let downloads = 0;
      const closing: typeof fetch = async (input, init) => {
        if (String(input).includes('alt=media') && ++downloads === 2) throw new TypeError('closed');
        return drive.fetch(input, init);
      };
      await engineFor(member, { fetchFn: closing }).engine.sync();
      expect(await member.transactions.count()).toBe(1);

      member = await restart(member);
      dbs.push(member);
      await expect(engineFor(member).engine.sync()).resolves.toMatchObject({
        kind: 'synced',
        downloaded: 2,
      });
      expect((await member.transactions.toArray()).map((t) => t.id).sort()).toEqual([
        'e1',
        'e2',
        'e3',
      ]);
    });

    it('two tabs syncing at once upload the outbox once (cross-tab lock)', async () => {
      const db = await owner();
      await createRepo(db).putMany('transactions', [txn('e1'), txn('e2')]);
      const second = openDb(db.name); // the same database, opened by another tab
      dbs.push(second);
      const locks = fakeLocks();

      await Promise.all([
        engineFor(db, { locks }).engine.sync(),
        engineFor(second, { locks }).engine.sync(),
      ]);

      expect(locks.requested).toEqual([SYNC_LOCK, SYNC_LOCK]);
      expect(await batchFiles(db)).toEqual([{ name: '000001.json', ids: ['e1', 'e2'] }]);
      expect(await db.outbox.count()).toBe(0);
    });
  });
});
