import { expect, test, type Page } from '@playwright/test';

/** Reads one record straight from the app's IndexedDB, bypassing the app's code. */
function readRecord(page: Page, store: string, key: string) {
  return page.evaluate(
    ([storeName, recordKey]) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('expense-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction(storeName!, 'readonly')
            .objectStore(storeName!)
            .get(recordKey!);
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result);
          };
          request.onerror = () => reject(request.error);
        };
      }),
    [store, key],
  );
}

async function deviceIdOnScreen(page: Page) {
  const deviceId = page.getByTestId('device-id');
  await expect(deviceId).toHaveText(/^[0-9a-f]{8}$/);
  return deviceId.textContent();
}

test.describe('AC1: persistent storage is requested on first launch', () => {
  test('records the request and shows the storage status', async ({ page }) => {
    await page.goto('/settings');

    await expect(page.getByTestId('storage-status')).toHaveText(
      /^(Persistent|Best effort \(the browser may clear it\))$/,
    );
    await expect
      .poll(() => readRecord(page, 'settings', 'storage.persist'))
      .toMatchObject({ value: { requested: true } });
  });
});

test.describe('AC3: local data survives restarts', () => {
  test('keeps the device identity and pending-change count across reloads, online and offline', async ({
    page,
    context,
  }) => {
    await page.goto('/settings');
    const firstId = await deviceIdOnScreen(page);
    await expect(page.getByTestId('pending-changes')).toHaveText('0');
    expect(await readRecord(page, 'syncState', 'device')).toMatchObject({ deviceId: firstId });

    await page.reload();
    expect(await deviceIdOnScreen(page)).toBe(firstId);

    // Wait for the service worker so the app can start with no network (US-001).
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? null))
      .toBe('activated');

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('network-status')).toHaveText('Offline – everything still works');
    expect(await deviceIdOnScreen(page)).toBe(firstId);
    await expect(page.getByTestId('pending-changes')).toHaveText('0');
  });

  test('a new browser profile is a new device', async ({ browser }) => {
    const ids: (string | null)[] = [];
    for (let i = 0; i < 2; i += 1) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto('/settings');
      ids.push(await deviceIdOnScreen(page));
      await context.close();
    }
    expect(ids[0]).not.toBe(ids[1]);
  });
});
