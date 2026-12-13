import { expect, test, type Page } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { addLocalTransaction, stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, stubGoogle } from './googleStub';

test.describe('US-105: offline changes sync later', () => {
  let drive: FakeDrive;
  let deviceId: string;

  test.beforeEach(async ({ context, page }) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/settings');
    await openSignIn(page);
    await finishSignIn(page);
    await page.getByRole('button', { name: 'Create household' }).click();
    await expect(page.getByTestId('household-name')).toBeVisible();
    deviceId = (await page.getByTestId('device-id').textContent())!;
    // Ready to work offline (US-001).
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
  });

  /** Every change in this device's batch files, by row id. */
  function uploadedIds() {
    const folder = drive.findPath('ExpenseTracker', 'devices', deviceId);
    if (!folder) return [];
    return drive
      .childrenOf(folder.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((f) =>
        drive.json<{ changes: { row: { id: string } }[] }>(f).changes.map((c) => c.row.id),
      );
  }

  async function pending(page: Page) {
    return page.getByTestId('pending-changes').textContent();
  }

  test('AC1: 3 expenses added in airplane mode reach Drive when the network returns, with no action', async ({
    context,
    page,
  }) => {
    await context.setOffline(true);
    await expect(page.getByTestId('network-status')).toHaveText('Offline – everything still works');
    for (const id of ['offline-1', 'offline-2', 'offline-3']) await addLocalTransaction(page, id);
    await page.reload(); // still offline: the app starts from the service worker cache
    await expect(page.getByTestId('pending-changes')).toHaveText('3');
    expect(uploadedIds()).toEqual([]);

    await context.setOffline(false); // nothing else: no click, no reload
    await expect(page.getByTestId('pending-changes')).toHaveText('0');
    expect(uploadedIds()).toEqual(['offline-1', 'offline-2', 'offline-3']);
  });

  test('AC2: closing the app while an upload is in flight loses and duplicates nothing', async ({
    context,
    page,
  }) => {
    for (const id of ['c1', 'c2']) await addLocalTransaction(page, id);

    // Drive stores the upload, but the app is closed before the response comes back.
    let closeNow: () => void = () => {};
    const closed = new Promise<void>((resolve) => (closeNow = resolve));
    await context.route('https://www.googleapis.com/upload/drive/v3/files**', async (route) => {
      const request = route.request();
      if (!request.url().includes('uploadType=multipart')) return route.fallback();
      drive.handle({
        method: request.method(),
        url: request.url(),
        headers: await request.allHeaders(),
        body: request.postData(),
      });
      closeNow();
      // Never answered: the page is closed first.
    });
    await page.getByRole('button', { name: 'Sync now', exact: true }).click();
    await closed;
    // Close the app: its page is unloaded with the upload still waiting for Drive's answer.
    await page.goto('about:blank');
    expect(uploadedIds()).toEqual(['c1', 'c2']);

    // Reopen the app (same tab, so the Google session is still there) with a normal network.
    await context.unrouteAll({ behavior: 'ignoreErrors' });
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/settings');
    await expect(page.getByTestId('device-id')).toHaveText(deviceId);
    await expect(page.getByTestId('pending-changes')).toHaveText('0');

    expect(uploadedIds()).toEqual(['c1', 'c2']); // once, not twice
    const folder = drive.findPath('ExpenseTracker', 'devices', deviceId)!;
    expect(drive.childrenOf(folder.id).map((f) => f.name)).toEqual(['000001.json']);
    expect(await pending(page)).toBe('0');
  });
});
