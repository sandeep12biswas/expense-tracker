import { expect, test } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { addLocalTransaction, stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, stubGoogle } from './googleStub';

test.describe('US-102: create a household', () => {
  let drive: FakeDrive;

  test.beforeEach(async ({ context, page }) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/settings');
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

    await expect(page.getByRole('region', { name: 'Household' }).getByRole('status')).toHaveText(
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
