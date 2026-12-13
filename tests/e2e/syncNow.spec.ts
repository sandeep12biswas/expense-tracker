import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { addLocalTransaction, stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, pickFolder, stubGoogle } from './googleStub';

const badge = (page: Page) => page.getByTestId('sync-badge');

/** Holds Drive's answers until released, so "Syncing" can be seen. */
async function slowDrive(context: BrowserContext) {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await context.route('https://www.googleapis.com/drive/v3/files?**', async (route) => {
    await gate;
    await route.fallback();
  });
  return {
    release: async () => {
      release();
      await context.unroute('https://www.googleapis.com/drive/v3/files?**');
    },
  };
}

test.describe('US-108: manual "Sync now"', () => {
  let drive: FakeDrive;
  let b: Page;
  let bContext: BrowserContext;

  /** Device A owns the household; device B (with its own storage) has joined it. */
  test.beforeEach(async ({ browser, context, page }, testInfo) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/settings');
    await openSignIn(page);
    await finishSignIn(page);
    await page.getByRole('button', { name: 'Create household' }).click();
    await expect(page.getByTestId('household-name')).toBeVisible();

    bContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    await stubGoogle(bContext);
    await stubDrive(bContext, drive);
    b = await bContext.newPage();
    await b.goto('/settings');
    await openSignIn(b);
    await finishSignIn(b);
    await b.getByRole('button', { name: 'Join existing household' }).click();
    await pickFolder(b, drive.findPath('ExpenseTracker')!.id);
    await expect(b.getByTestId('household-name')).toBeVisible();
    await expect(badge(b)).toHaveText(/Synced/);

    // A records an expense, which its app uploads by itself.
    await addLocalTransaction(page, 'from-a');
    await page.reload();
    await expect(page.getByTestId('pending-changes')).toHaveText('0');
  });

  test.afterEach(async () => {
    await bContext.close();
  });

  test('AC1 + AC2: the badge in the header syncs: Syncing, then Synced with the new data', async () => {
    await expect(b.getByTestId('transaction-count')).toHaveText('0');
    const slow = await slowDrive(bContext);
    await b
      .getByRole('banner')
      .getByRole('button', { name: 'Sync status: Synced. Tap to sync now' })
      .click();
    await expect(badge(b)).toHaveText(/Syncing/);
    await expect(badge(b)).toBeDisabled();

    await slow.release();
    await expect(badge(b)).toHaveText(/Synced/);
    await expect(b.getByTestId('transaction-count')).toHaveText('1');
  });

  test('AC1 + AC2: the Sync now button in the Sync settings drives the same badge', async () => {
    const slow = await slowDrive(bContext);
    await b.getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect(badge(b)).toHaveText(/Syncing/);
    await expect(b.getByRole('button', { name: 'Syncing…' })).toBeDisabled();
    await slow.release();
    await expect(badge(b)).toHaveText(/Synced/);
    await expect(b.getByTestId('sync-result')).toHaveText('Up to date: 0 sent, 1 received.');
    await expect(b.getByTestId('transaction-count')).toHaveText('1');
  });

  test('AC2: a failed sync ends on Error', async () => {
    drive.failures.push({ match: /GET .*drive\/v3\/files/, status: 503, times: 3 });
    await badge(b).click();
    await expect(badge(b)).toHaveText(/Error/);
    await expect(b.getByTestId('transaction-count')).toHaveText('0');
  });
});
