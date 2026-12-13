import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSyncState } from '../../src/db/device';
import { transactionsInMonth } from '../../src/db/queries';
import { createRepo } from '../../src/db/repo';
import {
  SYNCED_TABLES,
  type ExpenseDB,
  type HouseholdRef,
  type Transaction,
} from '../../src/db/schema';
import { SEED_CATEGORIES, seedDefaults } from '../../src/db/seed';
import { DriveError, createGoogleDrive } from '../../src/sync/googleDrive';
import { HouseholdError, createHousehold, joinHousehold } from '../../src/sync/household';
import {
  InvalidHouseholdError,
  batchSeqFromName,
  parseManifest,
  type ChangeBatch,
  type HouseholdManifest,
} from '../../src/sync/provider';
import { BatchFormatError, pullAll } from '../../src/sync/pull';
import { pushOutbox } from '../../src/sync/push';
import { FOLDER_MIME_TYPE, FakeDrive } from '../support/fakeDrive';
import { freshDbName, openDb } from './dbHelpers';

const TOKEN = 'drive-token';
const T0 = Date.parse('2027-01-05T10:00:00.000Z');

function txn(
  id: string,
  date: string,
  amountPaise: number,
  direction: 'debit' | 'credit' = 'debit',
): Omit<Transaction, 'hlc' | 'updatedBy' | 'deleted'> {
  return {
    id,
    date,
    description: `UPI-${id}`,
    amountPaise,
    direction,
    categoryId: 'seed-cat-groceries',
    needWantOverride: null,
    notes: '',
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: `h-${id}`,
    createdBy: 'Owner',
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
  };
}

/** Month totals the way the dashboard will compute them (03-design §6). */
async function totals(db: ExpenseDB, month: string) {
  const rows = await transactionsInMonth(db, month);
  const sum = (dir: 'debit' | 'credit') =>
    rows.filter((t) => t.direction === dir).reduce((s, t) => s + t.amountPaise, 0);
  return { spent: sum('debit'), credited: sum('credit'), count: rows.length };
}

/** Every synced row, keyed by table, for comparing two devices. */
async function snapshot(db: ExpenseDB) {
  const out: Record<string, unknown[]> = {};
  for (const table of SYNCED_TABLES) {
    out[table] = (await db.table(table).toArray()).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  return out;
}

describe('join household (US-103)', () => {
  let drive: FakeDrive;
  let owner: ExpenseDB;
  let member: ExpenseDB;
  let clock: number;
  const provider = (fetchFn: typeof fetch = drive.fetch) =>
    createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn });
  const now = () => new Date(clock);

  /** The owner's device: default categories, some history, a household with two batches. */
  async function ownerWithHousehold(): Promise<HouseholdRef> {
    await seedDefaults(owner);
    const repo = createRepo(owner, { now: () => (clock += 1000) });
    await repo.putMany('transactions', [
      txn('t1', '2027-01-03', 45600),
      txn('t2', '2027-01-10', 120000),
      txn('t3', '2027-01-15', 5000000, 'credit'),
      txn('t4', '2026-12-28', 99900),
    ]);
    await repo.put('monthlyIncome', { id: '2027-01', amountPaise: 15000000, notes: '' });
    const { household } = await createHousehold(owner, provider(), { name: 'Biswas Family', now });
    // After the household exists: an edit, a deletion and a renamed default category.
    await repo.put('transactions', { ...txn('t2', '2027-01-10', 125000) });
    await repo.remove('transactions', 't4');
    await repo.put('categories', { ...SEED_CATEGORIES[1]!, name: 'Kirana' });
    await pushOutbox(owner, provider(), now);
    return household;
  }

  beforeEach(() => {
    drive = new FakeDrive(TOKEN);
    owner = openDb(freshDbName());
    member = openDb(freshDbName());
    clock = T0;
  });
  afterEach(async () => {
    await owner.delete();
    await member.delete();
  });

  describe('AC1: choosing the shared folder downloads all existing data', () => {
    it('downloads every change the owner made and records the household', async () => {
      const household = await ownerWithHousehold();
      await seedDefaults(member);

      const result = await joinHousehold(member, provider(), {
        folderId: household.folderId,
        localData: 'merge',
        now,
      });

      expect(result).toEqual({
        household: expect.objectContaining({
          householdId: household.householdId,
          name: 'Biswas Family',
          folderId: household.folderId,
        }),
        downloadedChanges: 8, // batch 1: 5 rows; batch 2: edit, delete, rename
        uploadedChanges: 0,
      });
      expect((await getSyncState(member)).householdRef).toEqual(result.household);
      expect(await snapshot(member)).toEqual(await snapshot(owner));
    });

    it("creates this device's folder and adds it to household.json", async () => {
      const household = await ownerWithHousehold();
      const { deviceId } = await getSyncState(member);
      const { household: joined } = await joinHousehold(member, provider(), {
        folderId: household.folderId,
        localData: 'merge',
        now,
      });

      const folder = drive.findPath('Biswas Family', 'devices', deviceId);
      expect(folder?.mimeType).toBe(FOLDER_MIME_TYPE);
      expect(joined.deviceFolderId).toBe(folder!.id);
      const manifest = drive.json<HouseholdManifest>(
        drive.findPath('Biswas Family', 'household.json'),
      );
      expect(Object.keys(manifest.devices)).toHaveLength(2);
      expect(manifest.devices[deviceId]).toEqual({
        name: 'This device',
        joinedAt: now().toISOString(),
      });
      expect(manifest.householdId).toBe(household.householdId);
    });

    it('joins even when household.json cannot be updated (the device list is informational)', async () => {
      const household = await ownerWithHousehold();
      await seedDefaults(member);
      drive.failures.push({ match: /^PATCH /, status: 403 });
      const result = await joinHousehold(member, provider(), {
        folderId: household.folderId,
        localData: 'merge',
        now,
      });
      expect(result.syncError).toBeUndefined();
      expect(await snapshot(member)).toEqual(await snapshot(owner));
    });

    it('refuses when this device is already in a household', async () => {
      const household = await ownerWithHousehold();
      await expect(
        joinHousehold(owner, provider(), { folderId: household.folderId, localData: 'merge' }),
      ).rejects.toThrow(
        new HouseholdError('This device is already in the household "Biswas Family".'),
      );
    });

    it('needs a Google sign-in', async () => {
      const household = await ownerWithHousehold();
      const signedOut = createGoogleDrive({ getAccessToken: () => null, fetchFn: drive.fetch });
      await expect(
        joinHousehold(member, signedOut, { folderId: household.folderId, localData: 'merge' }),
      ).rejects.toMatchObject({ code: 'sign-in-needed' });
      expect((await getSyncState(member)).householdRef).toBeNull();
    });

    it('keeps the household and resumes later when the download fails part-way', async () => {
      const household = await ownerWithHousehold();
      await seedDefaults(member);
      let downloads = 0;
      const flaky: typeof fetch = async (input, init) => {
        if (String(input).includes('alt=media') && !String(input).includes(manifestId())) {
          downloads += 1;
          if (downloads === 2) return new Response('{}', { status: 500 });
        }
        return drive.fetch(input, init);
      };
      const manifestId = () => drive.findPath('Biswas Family', 'household.json')!.id;

      const result = await joinHousehold(member, provider(flaky), {
        folderId: household.folderId,
        localData: 'merge',
        now,
      });
      expect(result.syncError).toBeInstanceOf(DriveError);
      expect((await getSyncState(member)).householdRef?.householdId).toBe(household.householdId);
      const ownerId = (await getSyncState(owner)).deviceId;
      expect((await getSyncState(member)).cursors).toEqual({ [ownerId]: 1 });

      await expect(pullAll(member, provider())).resolves.toMatchObject({ batches: 1, changes: 3 });
      expect(await snapshot(member)).toEqual(await snapshot(owner));
    });
  });

  describe('AC2: after joining, totals match the owner’s', () => {
    it('gives the same month totals, including edits and deletions', async () => {
      const household = await ownerWithHousehold();
      await seedDefaults(member);
      await joinHousehold(member, provider(), {
        folderId: household.folderId,
        localData: 'merge',
        now,
      });

      for (const month of ['2026-12', '2027-01']) {
        expect(await totals(member, month)).toEqual(await totals(owner, month));
      }
      // Independent check against the owner's history.
      expect(await totals(member, '2027-01')).toEqual({
        spent: 45600 + 125000,
        credited: 5000000,
        count: 3,
      });
      expect(await totals(member, '2026-12')).toEqual({ spent: 0, credited: 0, count: 0 });
      expect((await member.monthlyIncome.get('2027-01'))?.amountPaise).toBe(15000000);
      expect((await member.categories.get('seed-cat-groceries'))?.name).toBe('Kirana');
    });
  });

  describe('AC3: a folder without a valid household.json shows a clear error', () => {
    const join = (folderId: string) =>
      joinHousehold(member, provider(), { folderId, localData: 'merge', now });

    async function expectRejected(folderId: string, detail: string) {
      const error = await join(folderId).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InvalidHouseholdError);
      expect((error as Error).message).toContain(`isn't an Expense Tracker household (${detail})`);
      expect((await getSyncState(member)).householdRef).toBeNull();
    }

    it('rejects a folder with no household.json, without changing anything', async () => {
      const folder = drive.add({ name: 'Holiday photos', mimeType: FOLDER_MIME_TYPE });
      await expectRejected(folder.id, 'there is no household.json in it');
      expect(drive.childrenOf(folder.id)).toEqual([]);
    });

    it('rejects a household.json that is not JSON', async () => {
      const folder = drive.add({ name: 'X', mimeType: FOLDER_MIME_TYPE });
      drive.add({ name: 'household.json', parents: [folder.id] }, 'not json {');
      await expectRejected(folder.id, 'household.json is not valid');
    });

    it.each([
      ['an array', []],
      ['a missing householdId', { schema: 1, name: 'X', devices: {} }],
      ['an unknown schema', { schema: 0, householdId: 'h', name: 'X', devices: {} }],
    ])('rejects a household.json with %s', async (_label, content) => {
      const folder = drive.add({ name: 'X', mimeType: FOLDER_MIME_TYPE });
      drive.add({ name: 'household.json', parents: [folder.id] }, content);
      await expectRejected(folder.id, 'household.json is not valid');
    });

    it('asks to update the app when the household was made by a newer version', async () => {
      const folder = drive.add({ name: 'X', mimeType: FOLDER_MIME_TYPE });
      drive.add(
        { name: 'household.json', parents: [folder.id] },
        { schema: 2, householdId: 'h', name: 'X' },
      );
      await expectRejected(
        folder.id,
        'it was made by a newer version of the app; update this app first',
      );
    });

    it('rejects a household without a devices folder', async () => {
      const folder = drive.add({ name: 'X', mimeType: FOLDER_MIME_TYPE });
      drive.add(
        { name: 'household.json', parents: [folder.id] },
        { schema: 1, householdId: 'h', name: 'X', devices: {} },
      );
      await expectRejected(folder.id, 'it has no devices folder');
    });

    it('explains the problem in plain words', () => {
      expect(new InvalidHouseholdError('there is no household.json in it').message).toBe(
        "This folder isn't an Expense Tracker household (there is no household.json in it). Choose the folder your family shared with you — it holds a household.json file and a devices folder.",
      );
    });
  });

  describe('data already on this device (03-design §4.5)', () => {
    async function memberWithLocalExpense() {
      await seedDefaults(member);
      await createRepo(member, { now: () => (clock += 1000) }).put(
        'transactions',
        txn('m1', '2027-01-20', 30000),
      );
    }

    it('"merge" adds it to the household, so the owner sees it after syncing', async () => {
      const household = await ownerWithHousehold();
      await memberWithLocalExpense();

      const result = await joinHousehold(member, provider(), {
        folderId: household.folderId,
        localData: 'merge',
        now,
      });
      expect(result.uploadedChanges).toBe(1);
      expect(await member.outbox.count()).toBe(0);

      await pullAll(owner, provider());
      expect(await snapshot(owner)).toEqual(await snapshot(member));
      expect((await totals(owner, '2027-01')).spent).toBe(45600 + 125000 + 30000);
    });

    it('"discard" removes it and keeps only the household data', async () => {
      const household = await ownerWithHousehold();
      await memberWithLocalExpense();
      await createRepo(member).remove('categories', 'seed-cat-misc');

      const result = await joinHousehold(member, provider(), {
        folderId: household.folderId,
        localData: 'discard',
        now,
      });
      expect(result.uploadedChanges).toBe(0);
      expect(await member.transactions.get('m1')).toBeUndefined();
      expect((await member.categories.get('seed-cat-misc'))?.deleted).toBe(false); // defaults restored
      expect(await member.outbox.count()).toBe(0);
      expect(await snapshot(member)).toEqual(await snapshot(owner));
      const { deviceId } = await getSyncState(member);
      expect(drive.childrenOf(drive.findPath('Biswas Family', 'devices', deviceId)!.id)).toEqual(
        [],
      );
    });
  });

  it('a device that joins again continues after its earlier batch files', async () => {
    const household = await ownerWithHousehold();
    const { deviceId } = await getSyncState(member);
    const devices = drive.findPath('Biswas Family', 'devices')!;
    const own = drive.add({ name: deviceId, mimeType: FOLDER_MIME_TYPE, parents: [devices.id] });
    for (const name of ['000001.json', '000002.json']) drive.add({ name, parents: [own.id] }, {});

    const { household: joined } = await joinHousehold(member, provider(), {
      folderId: household.folderId,
      localData: 'merge',
      now,
    });
    expect(joined.deviceFolderId).toBe(own.id); // reused, not duplicated
    expect((await getSyncState(member)).nextBatchSeq).toBe(3);
  });
});

describe('pullAll (03-design §4.4)', () => {
  let drive: FakeDrive;
  let db: ExpenseDB;
  let household: HouseholdRef;
  let remoteFolder: string;
  const provider = () => createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: drive.fetch });
  const REMOTE = 'a1b2c3d4';

  const row = (id: string, hlc: string, amountPaise = 100) => ({
    ...txn(id, '2027-01-05', amountPaise),
    hlc,
    deleted: false,
    updatedBy: 'Other',
  });
  const batch = (seq: number, changes: unknown[]): ChangeBatch =>
    ({ schema: 1, deviceId: REMOTE, seq, createdAt: '', changes }) as ChangeBatch;
  const put = (seq: number, content: unknown) =>
    drive.add({ name: `${String(seq).padStart(6, '0')}.json`, parents: [remoteFolder] }, content);

  beforeEach(async () => {
    drive = new FakeDrive(TOKEN);
    db = openDb(freshDbName());
    ({ household } = await createHousehold(db, provider(), { name: 'Family' }));
    const devices = drive.findPath('Family', 'devices')!;
    remoteFolder = drive.add({
      name: REMOTE,
      mimeType: FOLDER_MIME_TYPE,
      parents: [devices.id],
    }).id;
  });
  afterEach(async () => {
    await db.delete();
  });

  it('applies batches in seq order and resumes from the cursor', async () => {
    put(
      2,
      batch(2, [{ table: 'transactions', row: row('x', '0001798000000002-0000-a1b2c3d4', 200) }]),
    );
    put(
      1,
      batch(1, [{ table: 'transactions', row: row('x', '0001798000000001-0000-a1b2c3d4', 100) }]),
    );

    await expect(pullAll(db, provider())).resolves.toEqual({
      batches: 2,
      changes: 2,
      applied: 2,
      skipped: 0,
    });
    expect((await db.transactions.get('x'))?.amountPaise).toBe(200);
    expect((await getSyncState(db)).cursors).toEqual({ [REMOTE]: 2 });

    await expect(pullAll(db, provider())).resolves.toMatchObject({ batches: 0 });
    put(3, batch(3, [{ table: 'transactions', row: row('y', '0001798000000003-0000-a1b2c3d4') }]));
    await expect(pullAll(db, provider())).resolves.toMatchObject({ batches: 1, applied: 1 });
  });

  it('keeps the local row when it is newer, and ignores this device’s own folder', async () => {
    const local = await createRepo(db, { now: () => 1_900_000_000_000 }).put(
      'transactions',
      txn('x', '2027-01-05', 999),
    );
    put(
      1,
      batch(1, [{ table: 'transactions', row: row('x', '0001798000000001-0000-a1b2c3d4', 100) }]),
    );

    await expect(pullAll(db, provider())).resolves.toMatchObject({ applied: 0, changes: 1 });
    expect(await db.transactions.get('x')).toEqual(local);
    expect(Object.keys((await getSyncState(db)).cursors)).toEqual([REMOTE]);
  });

  it('moves the local clock past remote changes, so a later local edit wins', async () => {
    const future = '0009000000000000-0000-a1b2c3d4';
    put(1, batch(1, [{ table: 'transactions', row: row('x', future) }]));
    await pullAll(db, provider());
    // Received: the local clock is now just past the remote one, with this device's id.
    const { hlcLast, deviceId } = await getSyncState(db);
    expect(hlcLast).toBe(`0009000000000000-0001-${deviceId}`);

    const edited = await createRepo(db, { now: () => T0 }).put(
      'transactions',
      txn('x', '2027-01-05', 7),
    );
    expect(edited.hlc > future).toBe(true);
  });

  it('skips malformed changes but applies the rest', async () => {
    put(
      1,
      batch(1, [
        { table: 'nope', row: row('a', '0001798000000001-0000-a1b2c3d4') },
        { table: 'transactions', row: { id: 'b', hlc: 'bad', deleted: false } },
        { table: 'transactions', row: { hlc: '0001798000000001-0000-a1b2c3d4', deleted: false } },
        null,
        { table: 'transactions', row: row('c', '0001798000000001-0001-a1b2c3d4') },
      ]),
    );
    await expect(pullAll(db, provider())).resolves.toEqual({
      batches: 1,
      changes: 5,
      applied: 1,
      skipped: 4,
    });
    expect(await db.transactions.count()).toBe(1);
  });

  it.each([
    ['not a batch', 'garbage'],
    ['for another device', { schema: 1, deviceId: 'ffffffff', seq: 1, changes: [] }],
    ['with the wrong seq', { schema: 1, deviceId: REMOTE, seq: 9, changes: [] }],
    ['from a newer schema', { schema: 2, deviceId: REMOTE, seq: 1, changes: [] }],
  ])('stops without advancing the cursor on a batch %s', async (_label, content) => {
    put(1, content);
    await expect(pullAll(db, provider())).rejects.toBeInstanceOf(BatchFormatError);
    expect((await getSyncState(db)).cursors).toEqual({});
  });

  it('ignores files that are not batch files', async () => {
    drive.add({ name: 'notes.txt', parents: [remoteFolder] }, 'x');
    drive.add({ name: '000000.json', parents: [remoteFolder] }, {});
    drive.add({
      name: 'stray',
      mimeType: FOLDER_MIME_TYPE,
      parents: [drive.findPath('Family', 'devices')!.id],
    });
    await expect(pullAll(db, provider())).resolves.toMatchObject({ batches: 0 });
  });

  it('needs a household', async () => {
    const other = openDb(freshDbName());
    await expect(pullAll(other, provider())).rejects.toThrow(
      'This device has not joined a household',
    );
    await other.delete();
  });

  it('reports a household whose devices folder has gone', async () => {
    const devices = drive.findPath('Family', 'devices')!;
    drive.files.delete(devices.id);
    await expect(pullAll(db, provider())).rejects.toMatchObject({ code: 'not-found' });
    expect(household.folderId).toBeTruthy();
  });

  it('follows Drive result pages', async () => {
    const pages: Record<string, unknown> = {
      first: { files: [{ id: 'f2', name: '000002.json' }], nextPageToken: 'p2' },
      p2: {
        files: [
          { id: 'f1', name: '000001.json' },
          { id: 'f3', name: 'x.json' },
        ],
      },
    };
    const requested: string[] = [];
    const paged = createGoogleDrive({
      getAccessToken: () => TOKEN,
      fetchFn: async (input) => {
        const url = new URL(String(input));
        requested.push(url.searchParams.get('pageToken') ?? 'first');
        return new Response(JSON.stringify(pages[url.searchParams.get('pageToken') ?? 'first']));
      },
    });
    await expect(paged.listBatches('folder')).resolves.toEqual([
      { seq: 1, fileId: 'f1' },
      { seq: 2, fileId: 'f2' },
    ]);
    expect(requested).toEqual(['first', 'p2']);
  });
});

describe('helpers', () => {
  it('batchSeqFromName reads only six-digit batch names', () => {
    expect(batchSeqFromName('000001.json')).toBe(1);
    expect(batchSeqFromName('999999.json')).toBe(999999);
    for (const name of [
      '000000.json',
      '1.json',
      '0000001.json',
      '000001.json.bak',
      'household.json',
    ]) {
      expect(batchSeqFromName(name)).toBeNull();
    }
  });

  it('parseManifest keeps the fields it knows and tolerates a missing device list', () => {
    expect(parseManifest({ schema: 1, householdId: 'h', name: 'N', extra: 1 })).toEqual({
      schema: 1,
      householdId: 'h',
      name: 'N',
      createdAt: '',
      devices: {},
    });
    expect(() => parseManifest(null)).toThrow(InvalidHouseholdError);
  });
});
