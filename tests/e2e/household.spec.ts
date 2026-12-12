import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, stubGoogle } from './googleStub';

/** Serves Drive REST v3 from an in-memory fake. */
async function stubDrive(context: BrowserContext, drive: FakeDrive) {
  for (const pattern of [
    'https://www.googleapis.com/drive/v3/files**',
    'https://www.googleapis.com/upload/drive/v3/files**',
  ]) {
    await context.route(pattern, async (route) => {
      const request = route.request();
      const { status, body } = drive.handle({
        method: request.method(),
        url: request.url(),
        headers: await request.allHeaders(),
        body: request.postData(),
      });
      await route.fulfill({ status, json: body });
    });
  }
}

/** Simulates expenses recorded on this device before it was connected (local-only use). */
async function addLocalTransaction(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('expense-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['transactions', 'outbox'], 'readwrite');
          const row = {
            id: 'local-1',
            date: '2027-01-05',
            description: 'UPI-SWIGGY-BLR',
            amountPaise: 45600,
            direction: 'debit',
            categoryId: null,
            needWantOverride: null,
            notes: '',
            source: 'manual',
            importBatchId: null,
            account: '',
            dedupeHash: 'h1',
            createdBy: 'This device',
            countAsIncome: false,
            recurringId: null,
            recurringPeriod: null,
            hlc: '0001798000000000-0000-00000000',
            deleted: false,
            updatedBy: 'This device',
          };
          tx.objectStore('transactions').put(row);
          tx.objectStore('outbox').add({ table: 'transactions', rowId: row.id, row, hlc: row.hlc });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

test.describe('US-102: create a household', () => {
  let drive: FakeDrive;

  test.beforeEach(async ({ context, page }) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/');
    await expect(page.getByTestId('device-id')).toHaveText(/^[0-9a-f]{8}$/);
  });

  test('is offered only after connecting Google Drive', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Create household' })).toHaveCount(0);
    await openSignIn(page);
    await finishSignIn(page);
    await expect(page.getByRole('button', { name: 'Create household' })).toBeVisible();
  });

  test('AC1–AC3: creates ExpenseTracker with household.json and uploads local data', async ({
    page,
  }) => {
    await addLocalTransaction(page);
    await page.reload();
    await expect(page.getByTestId('pending-changes')).toHaveText('1');
    const deviceId = (await page.getByTestId('device-id').textContent())!;

    await openSignIn(page);
    await finishSignIn(page);
    await expect(page.getByLabel('Folder name')).toHaveValue('ExpenseTracker');
    await page.getByRole('button', { name: 'Create household' }).click();

    await expect(page.getByRole('status')).toHaveText(
      'Household created in your Google Drive. 1 change uploaded.',
    );
    await expect(page.getByTestId('household-name')).toHaveText(
      'Household ExpenseTracker in Google Drive',
    );
    await expect(page.getByTestId('pending-changes')).toHaveText('0');

    // AC1: the folder.
    expect(drive.findPath('ExpenseTracker')?.mimeType).toBe('application/vnd.google-apps.folder');
    // AC2: the manifest.
    expect(drive.json(drive.findPath('ExpenseTracker', 'household.json'))).toMatchObject({
      schema: 1,
      name: 'ExpenseTracker',
      devices: { [deviceId]: { name: 'This device' } },
    });
    // AC3: the transaction recorded before connecting is in batch 000001.json.
    expect(
      drive.json(drive.findPath('ExpenseTracker', 'devices', deviceId, '000001.json')),
    ).toMatchObject({
      schema: 1,
      deviceId,
      seq: 1,
      changes: [{ table: 'transactions', row: { id: 'local-1', amountPaise: 45600 } }],
    });
  });

  test('AC1: uses the folder name I choose', async ({ page }) => {
    await openSignIn(page);
    await finishSignIn(page);
    await page.getByLabel('Folder name').fill('Biswas Family');
    await page.getByRole('button', { name: 'Create household' }).click();

    await expect(page.getByTestId('household-name')).toHaveText(
      'Household Biswas Family in Google Drive',
    );
    expect(drive.findPath('Biswas Family', 'household.json')).toBeDefined();
    await page.reload();
    await expect(page.getByTestId('household-name')).toHaveText(
      'Household Biswas Family in Google Drive',
    );
  });
});
