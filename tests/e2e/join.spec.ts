import { expect, test, type Page } from '@playwright/test';
import { FOLDER_MIME_TYPE, FakeDrive } from '../support/fakeDrive';
import { addLocalTransaction, stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, pickFolder, stubGoogle } from './googleStub';

const OWNER = 'a1b2c3d4';

function row(id: string, date: string, amountPaise: number, hlc: string, extra = {}) {
  return {
    id,
    date,
    description: `UPI-${id}`,
    amountPaise,
    direction: 'debit',
    categoryId: 'seed-cat-groceries',
    needWantOverride: null,
    notes: '',
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: `h-${id}`,
    createdBy: "Owner's phone",
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
    hlc,
    deleted: false,
    updatedBy: "Owner's phone",
    ...extra,
  };
}

/**
 * The owner's household as their app wrote it to Drive: two batches, with an edit and a
 * deletion in the second. The owner's January spending is ₹456 + ₹1,250 = ₹1,706.
 */
function ownersHousehold(drive: FakeDrive) {
  const folder = drive.add({ name: 'Biswas Family', mimeType: FOLDER_MIME_TYPE });
  drive.add(
    { name: 'household.json', parents: [folder.id] },
    {
      schema: 1,
      householdId: 'hh-1',
      name: 'Biswas Family',
      createdAt: '2027-01-01T00:00:00.000Z',
      devices: { [OWNER]: { name: "Owner's phone", joinedAt: '2027-01-01T00:00:00.000Z' } },
    },
  );
  const devices = drive.add({ name: 'devices', mimeType: FOLDER_MIME_TYPE, parents: [folder.id] });
  const owner = drive.add({ name: OWNER, mimeType: FOLDER_MIME_TYPE, parents: [devices.id] });
  const t1 = row('t1', '2027-01-03', 45600, '0001798000000001-0000-a1b2c3d4');
  const t2 = row('t2', '2027-01-10', 120000, '0001798000000002-0000-a1b2c3d4');
  const t3 = row('t3', '2027-01-12', 99900, '0001798000000003-0000-a1b2c3d4');
  drive.add(
    { name: '000001.json', parents: [owner.id] },
    {
      schema: 1,
      deviceId: OWNER,
      seq: 1,
      createdAt: '',
      changes: [t1, t2, t3].map((r) => ({ table: 'transactions', row: r })),
    },
  );
  drive.add(
    { name: '000002.json', parents: [owner.id] },
    {
      schema: 1,
      deviceId: OWNER,
      seq: 2,
      createdAt: '',
      changes: [
        {
          table: 'transactions',
          row: { ...t2, amountPaise: 125000, hlc: '0001798000000004-0000-a1b2c3d4' },
        },
        {
          table: 'transactions',
          row: { ...t3, deleted: true, hlc: '0001798000000005-0000-a1b2c3d4' },
        },
      ],
    },
  );
  return folder.id;
}

/** January spending as the dashboard will compute it: non-deleted debits in the month. */
function januarySpending(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ spent: number; count: number }>((resolve, reject) => {
        const open = indexedDB.open('expense-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction('transactions')
            .objectStore('transactions')
            .getAll();
          request.onsuccess = () => {
            open.result.close();
            const rows = (
              request.result as {
                date: string;
                deleted: boolean;
                direction: string;
                amountPaise: number;
              }[]
            ).filter((t) => t.date.startsWith('2027-01') && !t.deleted && t.direction === 'debit');
            resolve({ spent: rows.reduce((s, t) => s + t.amountPaise, 0), count: rows.length });
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
}

test.describe('US-103: join an existing household', () => {
  let drive: FakeDrive;
  let householdFolder: string;

  test.beforeEach(async ({ context, page }) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);
    householdFolder = ownersHousehold(drive);
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/settings');
    await expect(page.getByTestId('device-id')).toHaveText(/^[0-9a-f]{8}$/);
  });

  async function connectAndOpenPicker(page: Page) {
    await openSignIn(page);
    await finishSignIn(page);
    await page.getByRole('button', { name: 'Join existing household' }).click();
  }

  test('AC1 + AC2: picking the shared folder downloads everything; totals match the owner', async ({
    page,
  }) => {
    const deviceId = (await page.getByTestId('device-id').textContent())!;
    await connectAndOpenPicker(page);
    const config = await page.evaluate(
      () => (window as unknown as { __pickerConfig: unknown }).__pickerConfig,
    );
    expect(config).toMatchObject({ setOAuthToken: E2E_ACCESS_TOKEN, setAppId: '000000000000' });
    await pickFolder(page, householdFolder);

    await expect(page.getByRole('region', { name: 'Household' }).getByRole('status')).toHaveText(
      'Joined "Biswas Family". 5 changes downloaded.',
    );
    await expect(page.getByTestId('household-name')).toHaveText(
      'Household Biswas Family in Google Drive',
    );
    await expect(page.getByTestId('pending-changes')).toHaveText('0');

    // AC2: the owner's January spending is ₹1,706 across 2 transactions.
    expect(await januarySpending(page)).toEqual({ spent: 45600 + 125000, count: 2 });

    // This device now has its own folder and is listed in household.json.
    expect(drive.findPath('Biswas Family', 'devices', deviceId)?.mimeType).toBe(FOLDER_MIME_TYPE);
    expect(
      drive.json<{ devices: Record<string, unknown> }>(
        drive.findPath('Biswas Family', 'household.json'),
      ).devices,
    ).toHaveProperty(deviceId);

    // Still joined after a restart.
    await page.reload();
    await expect(page.getByTestId('household-name')).toHaveText(
      'Household Biswas Family in Google Drive',
    );
  });

  test('AC3: a folder without household.json shows a clear error', async ({ page }) => {
    const photos = drive.add({ name: 'Photos', mimeType: FOLDER_MIME_TYPE });
    await connectAndOpenPicker(page);
    await pickFolder(page, photos.id);

    await expect(page.getByRole('region', { name: 'Household' }).getByRole('alert')).toContainText(
      "This folder isn't an Expense Tracker household (there is no household.json in it).",
    );
    await expect(page.getByRole('button', { name: 'Join existing household' })).toBeEnabled();
    await expect(page.getByTestId('household-name')).toHaveCount(0);
  });

  test('closing the picker changes nothing', async ({ page }) => {
    await connectAndOpenPicker(page);
    await pickFolder(page, null);
    await expect(page.getByRole('button', { name: 'Join existing household' })).toBeEnabled();
    await expect(page.getByRole('region', { name: 'Household' }).getByRole('alert')).toHaveCount(0);
  });

  test('merges what was already on this device into the household', async ({ page }) => {
    await addLocalTransaction(page);
    await page.reload();
    await expect(page.getByTestId('pending-changes')).toHaveText('1');
    const deviceId = (await page.getByTestId('device-id').textContent())!;

    await openSignIn(page);
    await finishSignIn(page);
    await expect(page.getByRole('radio', { name: 'Add them to the household' })).toBeChecked();
    await page.getByRole('button', { name: 'Join existing household' }).click();
    await pickFolder(page, householdFolder);

    await expect(page.getByRole('region', { name: 'Household' }).getByRole('status')).toHaveText(
      'Joined "Biswas Family". 5 changes downloaded, 1 change from this device added.',
    );
    await expect(page.getByTestId('pending-changes')).toHaveText('0');
    expect(
      drive.json(drive.findPath('Biswas Family', 'devices', deviceId, '000001.json')),
    ).toMatchObject({
      seq: 1,
      changes: [{ table: 'transactions', row: { id: 'local-1' } }],
    });
  });
});
