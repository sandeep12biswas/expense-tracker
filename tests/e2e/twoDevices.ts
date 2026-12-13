import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, pickFolder, stubGoogle } from './googleStub';

export const badge = (page: Page) => page.getByTestId('sync-badge');

/** Taps the header badge and waits until the sync has finished. */
export async function syncNow(page: Page) {
  await badge(page).click();
  await expect(badge(page)).toHaveText(/Synced/);
}

/**
 * Device A (`page`) creates a household; device B, with its own storage, joins it. Both share
 * one fake Drive. Desktop-sized, so the sidebar is shown. Close `b`'s context when done.
 */
export async function twoDevices(
  browser: Browser,
  context: BrowserContext,
  page: Page,
  testInfo: TestInfo,
): Promise<{ b: Page; bContext: BrowserContext }> {
  const drive = new FakeDrive(E2E_ACCESS_TOKEN);
  await stubGoogle(context);
  await stubDrive(context, drive);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/settings');
  await openSignIn(page);
  await finishSignIn(page);
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page.getByTestId('household-name')).toBeVisible();

  const bContext = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: { width: 1280, height: 900 },
  });
  await stubGoogle(bContext);
  await stubDrive(bContext, drive);
  const b = await bContext.newPage();
  await b.goto('/settings');
  await openSignIn(b);
  await finishSignIn(b);
  await b.getByRole('button', { name: 'Join existing household' }).click();
  await pickFolder(b, drive.findPath('ExpenseTracker')!.id);
  await expect(b.getByTestId('household-name')).toBeVisible();
  return { b, bContext };
}

/** Adds an expense through the Add sheet (desktop sidebar button). */
export async function addExpense(page: Page, amount: string, description: string) {
  await page.getByTestId('sidebar').getByRole('button', { name: 'Add transaction' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add transaction' });
  await sheet.getByLabel('Amount (₹)').fill(amount);
  await sheet.getByLabel('Description').fill(description);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
}
