import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import { SYNCED_TABLES, type ExpenseDB, type Transaction } from '../../src/db/schema';
import { createGoogleDrive } from '../../src/sync/googleDrive';
import { formatHlc, parseHlc, receiveHlc, tickHlc, type Hlc } from '../../src/sync/hlc';
import { createHousehold, joinHousehold } from '../../src/sync/household';
import type { Change } from '../../src/sync/provider';
import { applyChanges, pullAll } from '../../src/sync/pull';
import { pushOutbox } from '../../src/sync/push';
import { FakeDrive } from '../support/fakeDrive';
import { freshDbName, openDb } from './dbHelpers';

const TOKEN = 'tok';
const T = Date.parse('2027-01-05T10:00:00.000Z');
const HOUR = 3_600_000;

function txn(id: string, amountPaise: number): Omit<Transaction, 'hlc' | 'updatedBy' | 'deleted'> {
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
    createdBy: 'x',
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
  };
}

/** One device: its own database and its own (possibly wrong) wall clock. */
interface Device {
  name: string;
  db: ExpenseDB;
  /** Offset of this device's clock from true time, in ms. */
  skew: number;
}

describe('deterministic conflict resolution (US-106)', () => {
  let drive: FakeDrive;
  let trueTime: number;
  const all: Device[] = [];
  const provider = () => createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: drive.fetch });

  function device(name: string, skew = 0): Device {
    const d = { name, db: openDb(freshDbName()), skew };
    all.push(d);
    return d;
  }
  const clock = (d: Device) => () => trueTime + d.skew;
  const repo = (d: Device) => createRepo(d.db, { now: clock(d) });
  /** One full sync as the engine does it: push, then pull. */
  async function sync(d: Device) {
    await pushOutbox(d.db, provider(), () => new Date(clock(d)()));
    await pullAll(d.db, provider(), clock(d));
  }
  const tick = (ms = 1000) => void (trueTime += ms);
  const amount = async (d: Device, id = 'x') => (await d.db.transactions.get(id))?.amountPaise;
  const deleted = async (d: Device, id = 'x') => (await d.db.transactions.get(id))?.deleted;

  async function snapshot(d: Device) {
    const out: Record<string, unknown[]> = {};
    for (const t of SYNCED_TABLES) out[t] = await d.db.table(t).orderBy('id').toArray();
    return out;
  }

  /** A household of devices that all hold transaction `x` (₹1.00). */
  async function household(...devices: Device[]) {
    const [owner, ...members] = devices;
    const { household: h } = await createHousehold(owner!.db, provider(), { name: 'Family' });
    for (const m of members) {
      await joinHousehold(m.db, provider(), { folderId: h.folderId, localData: 'merge' });
    }
    await repo(owner!).put('transactions', txn('x', 100));
    tick();
    for (const d of devices) await sync(d);
    for (const d of devices) expect(await amount(d)).toBe(100);
  }

  async function expectConverged(...devices: Device[]) {
    const first = await snapshot(devices[0]!);
    for (const d of devices.slice(1)) expect(await snapshot(d), d.name).toEqual(first);
  }

  beforeEach(() => {
    drive = new FakeDrive(TOKEN);
    trueTime = T;
  });
  afterEach(async () => {
    for (const d of all.splice(0)) await d.db.delete();
  });

  describe('AC1: concurrent offline edits end with the most recent edit (by HLC) everywhere', () => {
    it.each([
      ['A syncs first', ['A', 'B']],
      ['B syncs first', ['B', 'A']],
    ])('%s', async (_label, order) => {
      const a = device('A');
      const b = device('B');
      await household(a, b);

      // Both offline: A edits, then B edits 10 s later.
      await repo(a).put('transactions', txn('x', 200));
      tick(10_000);
      await repo(b).put('transactions', txn('x', 300));
      tick();

      const byName = { A: a, B: b } as const;
      for (const name of [...order, ...order]) await sync(byName[name as 'A' | 'B']);

      expect(await amount(a)).toBe(300);
      expect(await amount(b)).toBe(300);
      await expectConverged(a, b);
    });

    it('a newer remote edit replaces a local edit that is still waiting to upload', async () => {
      const a = device('A');
      const b = device('B');
      await household(a, b);
      await repo(b).put('transactions', txn('x', 300)); // older, not uploaded yet
      tick(5_000);
      await repo(a).put('transactions', txn('x', 200)); // newer
      tick();
      await sync(a);
      await pullAll(b.db, provider(), clock(b)); // B pulls before pushing
      expect(await amount(b)).toBe(200);
      await sync(b); // B's older edit still goes up…
      await sync(a); // …and A ignores it
      expect(await amount(a)).toBe(200);
      await expectConverged(a, b);
    });

    it('edits to different records are both kept', async () => {
      const a = device('A');
      const b = device('B');
      await household(a, b);
      await repo(a).put('transactions', txn('x', 200));
      await repo(b).put('transactions', txn('y', 900));
      tick();
      for (const d of [a, b, a]) await sync(d);
      expect([await amount(a, 'x'), await amount(a, 'y')]).toEqual([200, 900]);
      await expectConverged(a, b);
    });
  });

  describe('AC2: delete on one device, edit on another, resolve identically everywhere', () => {
    it('a later edit wins over an earlier delete (the record comes back, edited)', async () => {
      const a = device('A');
      const b = device('B');
      await household(a, b);
      await repo(a).remove('transactions', 'x');
      tick(10_000);
      await repo(b).put('transactions', txn('x', 300));
      tick();
      for (const d of [b, a, b]) await sync(d);
      for (const d of [a, b]) {
        expect(await deleted(d)).toBe(false);
        expect(await amount(d)).toBe(300);
      }
      await expectConverged(a, b);
    });

    it('a later delete wins over an earlier edit', async () => {
      const a = device('A');
      const b = device('B');
      await household(a, b);
      await repo(b).put('transactions', txn('x', 300));
      tick(10_000);
      await repo(a).remove('transactions', 'x');
      tick();
      for (const d of [a, b, a]) await sync(d);
      for (const d of [a, b]) expect(await deleted(d)).toBe(true);
      await expectConverged(a, b);
    });
  });

  describe('AC3: clock skew', () => {
    it('a device with a slow clock still wins with an edit made after seeing the other one', async () => {
      const a = device('A');
      const b = device('B', -2 * HOUR); // B's clock is two hours behind
      await household(a, b);
      await repo(a).put('transactions', txn('x', 200));
      tick();
      await sync(a);
      await sync(b); // B sees A's edit…
      tick();
      await repo(b).put('transactions', txn('x', 300)); // …then edits it, with its slow clock
      tick();
      for (const d of [b, a]) await sync(d);
      expect(await amount(a)).toBe(300);
      await expectConverged(a, b);
    });

    it('with clocks hours apart, concurrent edits still give the same result on every device', async () => {
      const a = device('A', +3 * HOUR); // fast clock
      const b = device('B', -1 * HOUR); // slow clock
      await household(a, b);
      await repo(b).put('transactions', txn('x', 300));
      tick(60_000); // B edited a minute earlier in true time, but A's timestamp is ahead
      await repo(a).put('transactions', txn('x', 200));
      tick();
      for (const d of [a, b, a]) await sync(d);
      // "Most recent" is judged by HLC, which follows the device clocks: A's edit wins on both.
      expect(await amount(a)).toBe(200);
      expect(await amount(b)).toBe(200);
      await expectConverged(a, b);
    });

    it('a device whose clock goes backwards never issues an older timestamp', async () => {
      const a = device('A');
      const b = device('B');
      await household(a, b);
      const first = await repo(a).put('transactions', txn('x', 200));
      a.skew = -HOUR; // the user sets the clock back
      const second = await repo(a).put('transactions', txn('x', 300));
      expect(second.hlc > first.hlc).toBe(true);
      await sync(a);
      await sync(b);
      expect(await amount(b)).toBe(300);
    });
  });

  describe('AC3: out-of-order delivery', () => {
    it('three devices converge whatever order their batches arrive in', async () => {
      const a = device('A');
      const b = device('B', 5_000);
      const c = device('C', -5_000);
      await household(a, b, c);
      await repo(a).put('transactions', txn('a', 1));
      tick();
      for (const d of [a, b, c]) await sync(d);

      await repo(a).put('transactions', txn('x', 200));
      tick(1_000);
      await repo(b).put('transactions', txn('x', 300));
      await repo(b).remove('transactions', 'a');
      tick(1_000);
      await repo(c).put('transactions', txn('x', 400));
      await repo(c).put('transactions', txn('a', 2));
      tick();

      // Each device uploads; C downloads before B has even uploaded, A downloads last.
      await sync(a);
      await sync(c);
      await sync(b);
      await sync(a);
      await sync(c);
      await expectConverged(a, b, c);
      // B's clock is the furthest ahead, so B's changes have the highest HLCs and win everywhere.
      for (const d of [a, b, c]) {
        expect(await amount(d, 'x'), d.name).toBe(300);
        expect(await deleted(d, 'a'), d.name).toBe(true);
      }
    });

    it('the merge gives the same rows for every order and repetition of the same changes', async () => {
      const deviceIds = ['a1b2c3d4', '9f8e7d6c', '00000001'];
      const changes: Change[] = [];
      const pt = 1_798_000_000_000;
      for (let i = 0; i < 9; i++) {
        const id = ['x', 'y', 'z'][i % 3]!;
        const hlc = formatHlc({
          pt: pt + ((i * 7919) % 5),
          counter: i % 2,
          deviceId: deviceIds[i % 3]!,
        });
        changes.push({
          table: 'transactions',
          row: { ...txn(id, 100 + i), hlc, deleted: i % 4 === 0, updatedBy: 'x' } as Transaction,
        });
      }

      const results: string[] = [];
      for (const order of shuffles(changes, 12)) {
        const db = openDb(freshDbName());
        await db.transaction('rw', db.transactions, async () => {
          await applyChanges(db, order);
          await applyChanges(db, order.slice(0, 4)); // a repeated delivery is a no-op
        });
        results.push(JSON.stringify(await db.transactions.orderBy('id').toArray()));
        await db.delete();
      }
      expect(new Set(results).size).toBe(1);
      const final = JSON.parse(results[0]!) as Transaction[];
      for (const row of final) {
        const best = changes
          .filter((c) => c.row.id === row.id)
          .sort((p, q) => (p.row.hlc < q.row.hlc ? 1 : -1))[0]!;
        expect(row).toEqual(best.row);
      }
    });

    it('downloading the same batch twice changes nothing', async () => {
      const a = device('A');
      const b = device('B');
      await household(a, b);
      await repo(a).put('transactions', txn('x', 200));
      await sync(a);
      await sync(b);
      const before = await snapshot(b);
      const ownerId = (await getSyncState(a.db)).deviceId;
      await b.db.syncState.update('device', { cursors: { [ownerId]: 0 } }); // forget the cursor
      await expect(pullAll(b.db, provider(), clock(b))).resolves.toMatchObject({ applied: 0 });
      expect(await snapshot(b)).toEqual(before);
    });
  });
});

describe('receiveHlc (03-design §4.1)', () => {
  const me = 'a1b2c3d4';
  const hlc = (pt: number, counter: number, deviceId = '9f8e7d6c'): Hlc => ({
    pt,
    counter,
    deviceId,
  });

  it('uses the wall clock when it is ahead of both', () => {
    expect(receiveHlc(hlc(100, 5, me), hlc(200, 3), 300, me)).toEqual(hlc(300, 0, me));
  });
  it('follows a remote clock that is ahead, one step past it', () => {
    expect(receiveHlc(hlc(100, 5, me), hlc(500, 3), 300, me)).toEqual(hlc(500, 4, me));
  });
  it('keeps going from the local clock when it is ahead', () => {
    expect(receiveHlc(hlc(600, 2, me), hlc(500, 3), 300, me)).toEqual(hlc(600, 3, me));
  });
  it('takes the larger counter when both clocks agree', () => {
    expect(receiveHlc(hlc(500, 2, me), hlc(500, 7), 300, me)).toEqual(hlc(500, 8, me));
  });
  it('works before this device has issued any timestamp', () => {
    expect(receiveHlc(null, hlc(500, 7), 300, me)).toEqual(hlc(500, 8, me));
  });
  it('borrows the next millisecond when the counter is exhausted', () => {
    expect(receiveHlc(hlc(500, 9999, me), hlc(500, 9999), 300, me)).toEqual(hlc(501, 0, me));
  });
  it('the next local tick is after both clocks', () => {
    const remote = hlc(900, 4);
    const received = receiveHlc(hlc(100, 0, me), remote, 50, me);
    const next = tickHlc(received, 60, me);
    expect(formatHlc(next) > formatHlc(remote)).toBe(true);
    expect(parseHlc(formatHlc(next))).toEqual(next);
  });
});

/** Deterministic pseudo-random orderings of `items`, the original order first. */
function shuffles<T>(items: T[], count: number): T[][] {
  let seed = 42;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const out = [items, [...items].reverse()];
  while (out.length < count) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    out.push(copy);
  }
  return out;
}
