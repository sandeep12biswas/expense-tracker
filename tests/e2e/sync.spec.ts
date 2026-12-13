import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { addLocalTransaction, stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, pickFolder, stubGoogle } from './googleStub';

/**
 * Two devices of one household: two browser contexts (separate storage), sharing one in-memory
 * Google Drive. B's clock is controlled so "within 2 minutes" is tested without waiting.
 */
test.describe('US-104: automatic sync across devices', () => {
  let drive: FakeDrive;
  let a: Page;
  let b: Page;
  let bContext: BrowserContext;

  async function connect(page: Page) {
    await openSignIn(page);
    await finishSignIn(page);
  }

  test.beforeEach(async ({ browser, context, page }, testInfo) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);

    // Device A: the owner creates the household.
    a = page;
    await stubGoogle(context);
    await stubDrive(context, drive);
    await a.goto('/settings');
    await connect(a);
    await a.getByRole('button', { name: 'Create household' }).click();
    await expect(a.getByTestId('household-name')).toBeVisible();

    // Device B: a family member joins it.
    bContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    await stubGoogle(bContext);
    await stubDrive(bContext, drive);
    b = await bContext.newPage();
    await b.clock.install();
    await b.goto('/settings');
    await connect(b);
    await b.getByRole('button', { name: 'Join existing household' }).click();
    await pickFolder(b, drive.findPath('ExpenseTracker')!.id);
    await expect(b.getByTestId('household-name')).toBeVisible();
    await expect(b.getByTestId('transaction-count')).toHaveText('0');
  });

  test.afterEach(async () => {
    await bContext.close();
  });

  /** A records an expense; the app uploads it with no action from the user. */
  async function aAddsExpense(id: string) {
    await addLocalTransaction(a, id);
    await a.reload(); // the app starts and syncs on its own
    await expect(a.getByTestId('pending-changes')).toHaveText('0');
  }

  test('AC1: an expense added on A shows on B within 2 minutes', async () => {
    await aAddsExpense('from-a-1');
    await expect(b.getByTestId('transaction-count')).toHaveText('0');

    await b.clock.fastForward('02:00');
    await expect(b.getByTestId('transaction-count')).toHaveText('1');
    await expect(b.getByTestId('last-sync')).not.toHaveText('Never');
  });

  test('AC2: "Sync now" on B shows it right away', async () => {
    await aAddsExpense('from-a-2');
    await b.getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect(b.getByTestId('transaction-count')).toHaveText('1');
    await expect(b.getByTestId('sync-result')).toHaveText('Up to date: 0 sent, 1 received.');
  });

  test('AC3: no background sync is registered; it runs only while the app is open', async () => {
    const registered = await b.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const periodic = (
        registration as unknown as { periodicSync?: { getTags(): Promise<string[]> } }
      ).periodicSync;
      return periodic ? await periodic.getTags() : [];
    });
    expect(registered).toEqual([]);
    const sw = await (await b.request.get('/sw.js')).text();
    expect(sw).not.toMatch(/addEventListener\(\s*["'](periodic)?sync["']/);
  });
});
