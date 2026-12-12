import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB, Transaction } from '../../src/db/schema';
import { seedDefaults } from '../../src/db/seed';
import {
  BACKOFF_MS,
  POLL_INTERVAL_MS,
  WRITE_DEBOUNCE_MS,
  createSyncEngine,
  type SyncEngine,
} from '../../src/sync/engine';
import { createGoogleDrive } from '../../src/sync/googleDrive';
import { createHousehold, joinHousehold } from '../../src/sync/household';
import { FakeDrive } from '../support/fakeDrive';
import { freshDbName, openDb } from './dbHelpers';

const TOKEN = 'tok';

/** Timers the test advances by hand, so nothing depends on real time. */
class ManualTimers {
  now = Date.parse('2027-01-05T10:00:00.000Z');
  private tasks: { id: number; at: number; fn: () => void; every?: number }[] = [];
  private nextId = 1;
  setTimeout = (fn: () => void, ms: number) => this.add(fn, ms);
  setInterval = (fn: () => void, ms: number) => this.add(fn, ms, ms);
  clearTimeout = (id: unknown) => void (this.tasks = this.tasks.filter((t) => t.id !== id));
  clearInterval = this.clearTimeout;
  get pending() {
    return this.tasks.length;
  }
  private add(fn: () => void, ms: number, every?: number) {
    const id = this.nextId++;
    this.tasks.push({ id, at: this.now + ms, fn, every });
    return id;
  }
  /** Moves time forward, running every task that falls due. */
  async advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      const due = this.tasks.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.now = due.at;
      if (due.every) due.at += due.every;
      else this.tasks = this.tasks.filter((t) => t !== due);
      due.fn();
      await settle();
    }
    this.now = end;
    await settle();
  }
}

/** Lets IndexedDB, Dexie's liveQuery and the engine's promises run. */
async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

function txn(id: string, amountPaise = 100): Omit<Transaction, 'hlc' | 'updatedBy' | 'deleted'> {
  return {
    id,
    date: '2027-01-05',
    description: `UPI-${id}`,
    amountPaise,
    direction: 'debit',
    categoryId: null,
    needWantOverride: null,
    notes: '',
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: id,
    createdBy: 'A',
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
  };
}

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
  setVisibility(value: DocumentVisibilityState) {
    this.visibilityState = value;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

interface Device {
  db: ExpenseDB;
  engine: SyncEngine;
  stop: () => void;
  timers: ManualTimers;
  win: EventTarget;
  doc: FakeDocument;
  online: { value: boolean };
  session: { value: boolean };
  requests: () => number;
}

describe('sync engine (US-104)', () => {
  let drive: FakeDrive;
  const devices: Device[] = [];

  function device(fetchFn?: typeof fetch): Device {
    const db = openDb(freshDbName());
    const timers = new ManualTimers();
    const win = new EventTarget();
    const doc = new FakeDocument();
    const online = { value: true };
    const session = { value: true };
    let count = 0;
    const provider = createGoogleDrive({
      getAccessToken: () => TOKEN,
      fetchFn: (input, init) => {
        count += 1;
        return (fetchFn ?? drive.fetch)(input, init);
      },
    });
    const engine = createSyncEngine({
      db,
      provider,
      hasSession: () => session.value,
      isOnline: () => online.value,
      now: () => timers.now,
      timers,
      win: win as unknown as Window,
      doc: doc as unknown as Document,
    });
    const d: Device = {
      db,
      engine,
      stop: () => {},
      timers,
      win,
      doc,
      online,
      session,
      requests: () => count,
    };
    devices.push(d);
    return d;
  }

  /** Owner A with a household, member B joined to it; both engines running. */
  async function household() {
    const a = device();
    const b = device();
    await seedDefaults(a.db);
    await seedDefaults(b.db);
    const provider = createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: drive.fetch });
    const { household: h } = await createHousehold(a.db, provider, { name: 'Family' });
    await joinHousehold(b.db, provider, { folderId: h.folderId, localData: 'merge' });
    for (const d of [a, b]) {
      d.stop = d.engine.start();
      await settle();
    }
    return { a, b };
  }

  const repo = (d: Device) => createRepo(d.db, { now: () => d.timers.now });
  const count = (d: Device) => d.db.transactions.count();

  beforeEach(() => {
    drive = new FakeDrive(TOKEN);
  });
  afterEach(async () => {
    for (const d of devices.splice(0)) {
      d.stop();
      await d.db.delete();
    }
  });

  describe('AC1: a change on A shows on B within 2 minutes', () => {
    it('uploads 5 s after the last write and B picks it up at its next poll', async () => {
      const { a, b } = await household();
      await repo(a).put('transactions', txn('t1', 45600));
      await settle();

      await a.timers.advance(WRITE_DEBOUNCE_MS - 1);
      expect(await a.db.outbox.count()).toBe(1); // not yet
      await a.timers.advance(1);
      expect(await a.db.outbox.count()).toBe(0); // uploaded

      await b.timers.advance(POLL_INTERVAL_MS - 1);
      expect(await count(b)).toBe(0);
      await b.timers.advance(1);
      expect((await b.db.transactions.get('t1'))?.amountPaise).toBe(45600);
    });

    it('debounces a burst of writes into one upload', async () => {
      const { a } = await household();
      for (let i = 0; i < 3; i++) {
        await repo(a).put('transactions', txn(`t${i}`));
        await settle();
        await a.timers.advance(2_000);
      }
      const { deviceId } = await getSyncState(a.db);
      expect(drive.childrenOf(drive.findPath('Family', 'devices', deviceId)!.id)).toHaveLength(0);
      await a.timers.advance(WRITE_DEBOUNCE_MS);
      const files = drive.childrenOf(drive.findPath('Family', 'devices', deviceId)!.id);
      expect(files.map((f) => f.name)).toEqual(['000001.json']);
      expect(drive.json<{ changes: unknown[] }>(files[0]).changes).toHaveLength(3);
    });

    it('syncs on start, when the network comes back and when the app becomes visible again', async () => {
      const a = device();
      const provider = createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: drive.fetch });
      await createHousehold(a.db, provider, { name: 'Family' });
      await repo(a).put('transactions', txn('t1'));
      a.stop = a.engine.start();
      await settle();
      expect(a.engine.getState()).toMatchObject({
        trigger: 'start',
        last: { kind: 'synced', uploaded: 1 },
      });

      a.win.dispatchEvent(new Event('online'));
      await settle();
      expect(a.engine.getState().trigger).toBe('online');

      a.doc.setVisibility('hidden');
      await settle();
      expect(a.engine.getState().trigger).toBe('online'); // hiding doesn't sync
      a.doc.setVisibility('visible');
      await settle();
      expect(a.engine.getState().trigger).toBe('visible');
      expect((await getSyncState(a.db)).lastSyncAt).toBe(new Date(a.timers.now).toISOString());
    });
  });

  describe('AC2: "Sync now" shows the change right away', () => {
    it('B gets A’s change immediately, without waiting for the poll', async () => {
      const { a, b } = await household();
      await repo(a).put('transactions', txn('t1'));
      await a.engine.sync('manual');
      await expect(b.engine.sync('manual')).resolves.toEqual({
        kind: 'synced',
        uploaded: 0,
        downloaded: 1,
      });
      expect(await count(b)).toBe(1);
    });

    it('runs one sync at a time and runs again for a request made meanwhile', async () => {
      const { a, b } = await household();
      await repo(a).put('transactions', txn('t1'));
      await a.engine.sync();
      const before = b.requests();
      const first = b.engine.sync('manual');
      const second = b.engine.sync('manual');
      expect(b.engine.getState().running).toBe(true);
      expect(await first).toBe(await second);
      expect(b.engine.getState().running).toBe(false);
      // Two passes (the second picks up anything that arrived during the first), not two overlapping syncs.
      expect(b.requests() - before).toBeLessThanOrEqual(2 * 8);
      expect(await count(b)).toBe(1);
    });

    it('notifies subscribers when a sync starts and finishes', async () => {
      const { b } = await household();
      const seen: boolean[] = [];
      const unsubscribe = b.engine.subscribe(() => seen.push(b.engine.getState().running));
      await b.engine.sync();
      unsubscribe();
      await b.engine.sync();
      expect(seen).toEqual([true, false]);
    });
  });

  describe('AC3: sync runs only while the app is open (iOS, C-3)', () => {
    it('does not poll while the app is hidden', async () => {
      const { a, b } = await household();
      await repo(a).put('transactions', txn('t1'));
      await a.engine.sync();
      b.doc.setVisibility('hidden');
      await settle();
      const before = b.requests();
      await b.timers.advance(POLL_INTERVAL_MS * 3);
      expect(b.requests()).toBe(before);
      expect(await count(b)).toBe(0);
    });

    it('stops every trigger when the app closes', async () => {
      const { b } = await household();
      b.stop();
      expect(b.timers.pending).toBe(0);
      const before = b.requests();
      b.win.dispatchEvent(new Event('online'));
      b.doc.setVisibility('visible');
      await b.timers.advance(POLL_INTERVAL_MS);
      await settle();
      expect(b.requests()).toBe(before);
    });
  });

  describe('when sync cannot run', () => {
    it('does nothing for a device that is not in a household', async () => {
      const a = device();
      await expect(a.engine.sync()).resolves.toEqual({ kind: 'skipped', reason: 'no-household' });
      expect(a.requests()).toBe(0);
    });

    it('waits while offline, keeping changes queued', async () => {
      const { a } = await household();
      a.online.value = false;
      await repo(a).put('transactions', txn('t1'));
      await expect(a.engine.sync()).resolves.toEqual({ kind: 'skipped', reason: 'offline' });
      expect(await a.db.outbox.count()).toBe(1);
    });

    it('reports that sign-in is needed, without calling Drive', async () => {
      const { a } = await household();
      a.session.value = false;
      const before = a.requests();
      await expect(a.engine.sync()).resolves.toEqual({ kind: 'skipped', reason: 'sign-in-needed' });
      expect(a.requests()).toBe(before);
    });

    it('treats an expired token reported by Drive as sign-in needed, not an error', async () => {
      const { a } = await household();
      drive.failures.push({ match: /drive\/v3\/files/, status: 401 });
      await expect(a.engine.sync()).resolves.toEqual({ kind: 'skipped', reason: 'sign-in-needed' });
      expect(a.engine.getState().failures).toBe(0);
    });

    it('backs off after failures: 30 s, 1 m, 2 m, 5 m, then every 15 m', async () => {
      const { a } = await household();
      drive.failures.push({ match: /drive\/v3\/files/, status: 500, times: 100 });
      await a.engine.sync();
      const delays: number[] = [];
      for (let i = 0; i < 6; i++) {
        const { retryAt, failures } = a.engine.getState();
        expect(failures).toBe(i + 1);
        delays.push(retryAt! - a.timers.now);
        await a.timers.advance(retryAt! - a.timers.now);
      }
      expect(delays).toEqual([...BACKOFF_MS, BACKOFF_MS[4]]);
      expect((await getSyncState(a.db)).lastError).toBe('Google Drive request failed (500).');

      // Routine triggers don't cut the backoff short; "Sync now" does.
      const before = a.requests();
      a.doc.setVisibility('visible');
      await a.engine.sync('poll');
      expect(a.requests()).toBe(before);

      drive.failures = [];
      await a.timers.advance(BACKOFF_MS[4]);
      expect(a.engine.getState()).toMatchObject({
        failures: 0,
        retryAt: null,
        last: { kind: 'synced' },
      });
      expect((await getSyncState(a.db)).lastError).toBeNull();
    });

    it('"Sync now" and a returning network retry straight away during a backoff', async () => {
      const { a } = await household();
      drive.failures.push({ match: /drive\/v3\/files/, status: 500, times: 1 });
      await a.engine.sync();
      expect(a.engine.getState().retryAt).not.toBeNull();
      await expect(a.engine.sync('manual')).resolves.toMatchObject({ kind: 'synced' });
      expect(a.engine.getState().retryAt).toBeNull();

      drive.failures.push({ match: /drive\/v3\/files/, status: 500, times: 1 });
      await a.engine.sync();
      a.win.dispatchEvent(new Event('online'));
      await settle();
      expect(a.engine.getState()).toMatchObject({ trigger: 'online', last: { kind: 'synced' } });
    });

    it('reports an unexpected failure instead of throwing', async () => {
      const { a } = await household();
      await a.db.syncState.update('device', {
        householdRef: { ...(await getSyncState(a.db)).householdRef!, folderId: 'gone' },
      });
      const outcome = await a.engine.sync();
      expect(outcome.kind).toBe('failed');
      expect(a.engine.getState().running).toBe(false);
    });
  });
});
