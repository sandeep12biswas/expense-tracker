import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB, Transaction } from '../../src/db/schema';
import { DriveError, createGoogleDrive, driveQuoted } from '../../src/sync/googleDrive';
import { HouseholdError, createHousehold, normalizeHouseholdName } from '../../src/sync/household';
import { batchFileName, type ChangeBatch, type HouseholdManifest } from '../../src/sync/provider';
import { pushOutbox } from '../../src/sync/push';
import { FOLDER_MIME_TYPE, FakeDrive } from '../support/fakeDrive';
import { freshDbName, openDb } from './dbHelpers';

const TOKEN = 'drive-token';
const NOW = new Date('2027-01-05T10:00:00.000Z');

function txn(i: number): Omit<Transaction, 'hlc' | 'updatedBy' | 'deleted'> {
  return {
    id: `t-${i}`,
    date: '2027-01-05',
    description: `UPI-${i}`,
    amountPaise: 100 + i,
    direction: 'debit',
    categoryId: null,
    needWantOverride: null,
    notes: '',
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: `h${i}`,
    createdBy: 'This device',
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
  };
}

describe('create household', () => {
  let db: ExpenseDB;
  let drive: FakeDrive;
  let token: string | null;
  const provider = () => createGoogleDrive({ getAccessToken: () => token, fetchFn: drive.fetch });

  beforeEach(() => {
    db = openDb(freshDbName());
    drive = new FakeDrive(TOKEN);
    token = TOKEN;
  });
  afterEach(async () => {
    await db.delete();
  });

  // AC1: a folder named ExpenseTracker (or a name I choose) is created in my Drive.
  describe('AC1: household folder', () => {
    it('creates a top-level folder called ExpenseTracker by default', async () => {
      const { household } = await createHousehold(db, provider(), { name: '', now: () => NOW });
      const folder = drive.findPath('ExpenseTracker');
      expect(folder).toMatchObject({ mimeType: FOLDER_MIME_TYPE, parents: [] });
      expect(folder?.appProperties).toEqual({ expenseTrackerHousehold: household.householdId });
      expect(household).toMatchObject({
        provider: 'gdrive',
        name: 'ExpenseTracker',
        folderId: folder!.id,
      });
    });

    it('uses the name I choose, tidied', async () => {
      await createHousehold(db, provider(), { name: '  Biswas   Family ', now: () => NOW });
      expect(drive.findPath('Biswas Family')).toBeDefined();
      expect(drive.findPath('ExpenseTracker')).toBeUndefined();
    });

    it("creates devices/<this device>/ for this device's change files", async () => {
      const { deviceId } = await getSyncState(db);
      const { household } = await createHousehold(db, provider(), {
        name: 'Family',
        now: () => NOW,
      });
      const deviceFolder = drive.findPath('Family', 'devices', deviceId);
      expect(deviceFolder?.mimeType).toBe(FOLDER_MIME_TYPE);
      expect(household.deviceFolderId).toBe(deviceFolder!.id);
    });

    it('remembers the household on this device', async () => {
      const { household } = await createHousehold(db, provider(), {
        name: 'Family',
        now: () => NOW,
      });
      expect((await getSyncState(db)).householdRef).toEqual(household);
    });

    it.each([
      ['a/b', /slashes/],
      ['a\\b', /slashes/],
      ['x'.repeat(101), /at most 100/],
      ['bad\u0001name', /control characters/],
    ])('rejects the name %j', async (name, message) => {
      await expect(createHousehold(db, provider(), { name })).rejects.toThrow(message);
      expect(drive.files.size).toBe(0);
    });

    it('refuses to create a second household on the same device', async () => {
      await createHousehold(db, provider(), { name: 'Family', now: () => NOW });
      await expect(createHousehold(db, provider(), { name: 'Other' })).rejects.toThrow(
        HouseholdError,
      );
      expect(drive.findPath('Other')).toBeUndefined();
    });

    it('needs a Google sign-in', async () => {
      token = null;
      await expect(createHousehold(db, provider(), { name: 'Family' })).rejects.toMatchObject({
        name: 'DriveError',
        code: 'sign-in-needed',
      });
      expect((await getSyncState(db)).householdRef).toBeNull();
    });

    it('reports Drive errors and saves nothing when the folder cannot be created', async () => {
      drive.failures.push({ match: /POST .*\/drive\/v3\/files/, status: 403 });
      await expect(createHousehold(db, provider(), { name: 'Family' })).rejects.toMatchObject({
        code: 'forbidden',
      });
      expect((await getSyncState(db)).householdRef).toBeNull();
    });
  });

  // AC2: the folder contains a household.json manifest.
  describe('AC2: household.json', () => {
    it('writes the manifest in the household folder', async () => {
      const state = await getSyncState(db);
      const { household } = await createHousehold(db, provider(), {
        name: 'Biswas Family',
        now: () => NOW,
      });
      const file = drive.findPath('Biswas Family', 'household.json');
      expect(file?.mimeType).toBe('application/json');
      expect(drive.json<HouseholdManifest>(file)).toEqual({
        schema: 1,
        householdId: household.householdId,
        name: 'Biswas Family',
        createdAt: '2027-01-05T10:00:00.000Z',
        devices: {
          [state.deviceId]: { name: 'This device', joinedAt: '2027-01-05T10:00:00.000Z' },
        },
      });
      expect(household.householdId).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  // AC3: any data already on my device is uploaded to the new household.
  describe('AC3: existing local data is uploaded', () => {
    it('uploads every pending change as batch 000001.json and clears the outbox', async () => {
      const repo = createRepo(db);
      const saved = await repo.putMany('transactions', [txn(1), txn(2)]);
      const income = await repo.put('monthlyIncome', {
        id: '2027-01',
        amountPaise: 10_000_000,
        notes: '',
      });
      const { deviceId } = await getSyncState(db);

      const result = await createHousehold(db, provider(), { name: 'Family', now: () => NOW });

      expect(result).toMatchObject({ uploadedChanges: 3 });
      expect(result.uploadError).toBeUndefined();
      const batch = drive.json<ChangeBatch>(
        drive.findPath('Family', 'devices', deviceId, '000001.json'),
      );
      expect(batch).toEqual({
        schema: 1,
        deviceId,
        seq: 1,
        createdAt: '2027-01-05T10:00:00.000Z',
        changes: [
          { table: 'transactions', row: saved[0] },
          { table: 'transactions', row: saved[1] },
          { table: 'monthlyIncome', row: income },
        ],
      });
      expect(await db.outbox.count()).toBe(0);
      expect((await getSyncState(db)).nextBatchSeq).toBe(2);
    });

    it('splits more than 500 changes across batch files', async () => {
      await createRepo(db).putMany(
        'transactions',
        Array.from({ length: 1201 }, (_, i) => txn(i)),
      );
      const { deviceId } = await getSyncState(db);
      const result = await createHousehold(db, provider(), { name: 'Family', now: () => NOW });

      expect(result.uploadedChanges).toBe(1201);
      const folder = drive.findPath('Family', 'devices', deviceId)!;
      const batches = drive
        .childrenOf(folder.id)
        .map((f) => drive.json<ChangeBatch>(f))
        .sort((a, b) => a.seq - b.seq);
      expect(batches.map((b) => [b.seq, b.changes.length])).toEqual([
        [1, 500],
        [2, 500],
        [3, 201],
      ]);
      expect(batches.flatMap((b) => b.changes.map((c) => c.row.id))).toEqual(
        Array.from({ length: 1201 }, (_, i) => `t-${i}`),
      );
      expect((await getSyncState(db)).nextBatchSeq).toBe(4);
    });

    it('creates the household with nothing to upload when the device is empty', async () => {
      const { deviceId } = await getSyncState(db);
      const result = await createHousehold(db, provider(), { name: 'Family', now: () => NOW });
      expect(result.uploadedChanges).toBe(0);
      expect(drive.childrenOf(drive.findPath('Family', 'devices', deviceId)!.id)).toEqual([]);
    });

    it('keeps the household and the unsent changes when the upload fails part-way', async () => {
      await createRepo(db).putMany(
        'transactions',
        Array.from({ length: 700 }, (_, i) => txn(i)),
      );
      // Batch 1 uploads; batch 2 fails with a server error.
      let failedUploads = 0;
      const flaky: typeof fetch = async (input, init) => {
        if (
          String(input).includes('uploadType=multipart') &&
          String(init?.body).includes('"seq":2')
        ) {
          failedUploads += 1;
          return new Response('{}', { status: 500 });
        }
        return drive.fetch(input, init);
      };

      const result = await createHousehold(
        db,
        createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: flaky }),
        { name: 'Family', now: () => NOW },
      );

      expect(failedUploads).toBe(1);
      expect(result.uploadedChanges).toBe(500);
      expect(result.uploadError).toBeInstanceOf(DriveError);
      expect((await getSyncState(db)).householdRef?.name).toBe('Family');
      expect(await db.outbox.count()).toBe(200);
      expect((await getSyncState(db)).nextBatchSeq).toBe(2);

      // The next sync uploads the rest as batch 2.
      await expect(pushOutbox(db, provider(), () => NOW)).resolves.toEqual({
        batches: 1,
        changes: 200,
      });
      expect(await db.outbox.count()).toBe(0);
    });

    it('does not duplicate a batch whose upload succeeded but whose response was lost', async () => {
      await createHousehold(db, provider(), { name: 'Family', now: () => NOW });
      const { deviceId } = await getSyncState(db);
      await createRepo(db).putMany('transactions', [txn(1), txn(2)]);
      drive.failures.push({
        match: /uploadType=multipart/,
        status: 503,
        times: 1,
        afterWrite: true,
      });

      await expect(pushOutbox(db, provider(), () => NOW)).rejects.toBeInstanceOf(DriveError);
      const folder = drive.findPath('Family', 'devices', deviceId)!;
      expect(drive.childrenOf(folder.id).map((f) => f.name)).toEqual(['000001.json']);
      expect(await db.outbox.count()).toBe(2); // not confirmed, so still pending

      await expect(pushOutbox(db, provider(), () => NOW)).resolves.toEqual({
        batches: 1,
        changes: 2,
      });
      expect(drive.childrenOf(folder.id).map((f) => f.name)).toEqual(['000001.json']);
      expect(await db.outbox.count()).toBe(0);
      expect((await getSyncState(db)).nextBatchSeq).toBe(2);
    });
  });
});

describe('pushOutbox', () => {
  it('refuses to push before the device joins a household', async () => {
    const db = openDb(freshDbName());
    try {
      const drive = new FakeDrive(TOKEN);
      await expect(
        pushOutbox(db, createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: drive.fetch })),
      ).rejects.toThrow(/not joined a household/);
    } finally {
      await db.delete();
    }
  });
});

describe('helpers', () => {
  it('normalizes household names', () => {
    expect(normalizeHouseholdName('')).toBe('ExpenseTracker');
    expect(normalizeHouseholdName('   ')).toBe('ExpenseTracker');
    expect(normalizeHouseholdName(' A  B ')).toBe('A B');
  });

  it('names batch files with six digits', () => {
    expect(batchFileName(1)).toBe('000001.json');
    expect(batchFileName(123456)).toBe('123456.json');
    expect(() => batchFileName(0)).toThrow(RangeError);
    expect(() => batchFileName(1_000_000)).toThrow(RangeError);
  });

  it('escapes Drive query strings', () => {
    expect(driveQuoted("Sandeep's \\ folder")).toBe("'Sandeep\\'s \\\\ folder'");
  });
});

describe('Google Drive errors', () => {
  const household = {
    provider: 'gdrive' as const,
    householdId: 'h',
    name: 'Family',
    folderId: 'f',
    deviceFolderId: 'd',
  };

  it.each([
    [401, 'sign-in-needed'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [429, 'rate-limited'],
    [500, 'failed'],
  ])('maps HTTP %i to %s', async (status, code) => {
    const drive = createGoogleDrive({
      getAccessToken: () => TOKEN,
      fetchFn: async () => new Response('{}', { status }),
    });
    await expect(drive.findFile('folder', 'x.json')).rejects.toMatchObject({ code, status });
  });

  it('maps a network failure to "network"', async () => {
    const drive = createGoogleDrive({
      getAccessToken: () => TOKEN,
      fetchFn: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(
      drive.writeBatch(household, {
        schema: 1,
        deviceId: 'a1b2c3d4',
        seq: 1,
        createdAt: '',
        changes: [],
      }),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('sends the access token on every call', async () => {
    const fake = new FakeDrive(TOKEN);
    const drive = createGoogleDrive({ getAccessToken: () => TOKEN, fetchFn: fake.fetch });
    await drive.createHousehold({
      name: 'Family',
      householdId: 'h',
      deviceId: 'a1b2c3d4',
      deviceName: 'Phone',
      createdAt: NOW.toISOString(),
    });
    expect(fake.requests.length).toBe(4);
    expect(fake.requests.every((r) => r.headers.authorization === `Bearer ${TOKEN}`)).toBe(true);
  });
});
