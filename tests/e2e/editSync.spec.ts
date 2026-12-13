import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, pickFolder, stubGoogle } from './googleStub';

// US-203 AC1: an edit made in the UI is stored, queued and synced to the other device.
// Desktop only: two signed-in devices sharing a fake Drive.
test.skip(({ isMobile }) => isMobile, 'two-device sync runs on desktop');

const badge = (page: Page) => page.getByTestId('sync-badge');

async function syncNow(page: Page) {
  await badge(page).click();
  await expect(badge(page)).toHaveText(/Synced/);
}

test('an edit on one device reaches the other after sync', async ({
  browser,
  context,
  page,
}, testInfo) => {
  const drive = new FakeDrive(E2E_ACCESS_TOKEN);
  await stubGoogle(context);
  await stubDrive(context, drive);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/settings');
  await openSignIn(page);
  await finishSignIn(page);
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page.getByTestId('household-name')).toBeVisible();

  const bContext: BrowserContext = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: { width: 1280, height: 900 },
  });
  try {
    await stubGoogle(bContext);
    await stubDrive(bContext, drive);
    const b = await bContext.newPage();
    await b.goto('/settings');
    await openSignIn(b);
    await finishSignIn(b);
    await b.getByRole('button', { name: 'Join existing household' }).click();
    await pickFolder(b, drive.findPath('ExpenseTracker')!.id);
    await expect(b.getByTestId('household-name')).toBeVisible();

    // A adds an expense in the UI.
    await page.getByRole('link', { name: 'Transactions' }).click();
    await page.getByTestId('sidebar').getByRole('button', { name: 'Add transaction' }).click();
    let sheet = page.getByRole('dialog', { name: 'Add transaction' });
    await sheet.getByLabel('Amount (₹)').fill('456');
    await sheet.getByLabel('Description').fill('Vegetables');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await syncNow(page);

    await b.getByRole('link', { name: 'Transactions' }).click();
    await syncNow(b);
    const bList = b.getByRole('list', { name: 'Expenses' });
    await expect(bList).toContainText('Vegetables');
    await expect(bList).toContainText('−₹456.00');

    // A edits it in the UI: stored, queued (pending), then synced.
    await page.getByRole('button', { name: /^Edit Vegetables/ }).click();
    sheet = page.getByRole('dialog', { name: 'Edit transaction' });
    await expect(sheet.getByLabel('Amount (₹)')).toHaveValue('456');
    await sheet.getByLabel('Amount (₹)').fill('500');
    await sheet.getByLabel('Description').fill('Vegetables and fruit');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Changes saved')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Expenses' })).toContainText('−₹500.00');
    await syncNow(page);

    await syncNow(b);
    await expect(bList.getByRole('listitem')).toHaveCount(1);
    await expect(bList).toContainText('Vegetables and fruit');
    await expect(bList).toContainText('−₹500.00');
  } finally {
    await bContext.close();
  }
});
