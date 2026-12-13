import { expect, test, type Page } from '@playwright/test';

/** Reads a whole object store straight from the app's IndexedDB. */
function readAll(page: Page, store: string) {
  return page.evaluate(
    (storeName) =>
      new Promise<{ id: string; name?: string; keyword?: string; deleted: boolean }[]>(
        (resolve, reject) => {
          const open = indexedDB.open('expense-tracker');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const request = open.result
              .transaction(storeName, 'readonly')
              .objectStore(storeName)
              .getAll();
            request.onsuccess = () => {
              open.result.close();
              resolve(request.result);
            };
            request.onerror = () => reject(request.error);
          };
        },
      ),
    store,
  );
}

test.describe('US-405: seed categories', () => {
  test('AC1: first launch creates the default categories and rules, without pending changes', async ({
    page,
  }) => {
    await page.goto('/settings');
    await expect(page.getByTestId('device-id')).toHaveText(/^[0-9a-f]{8}$/);

    await expect.poll(async () => (await readAll(page, 'categories')).length).toBe(19);
    const names = (await readAll(page, 'categories')).map((c) => c.name);
    expect(names).toEqual(
      expect.arrayContaining(['Groceries', 'Dining & Food delivery', 'Income']),
    );
    const keywords = (await readAll(page, 'rules')).map((r) => r.keyword);
    expect(keywords).toEqual(expect.arrayContaining(['SWIGGY', 'BIGBASKET', 'SALARY']));
    await expect(page.getByTestId('pending-changes')).toHaveText('0');
  });

  test('AC2: reloading does not create a second set', async ({ page }) => {
    await page.goto('/settings');
    await expect.poll(async () => (await readAll(page, 'categories')).length).toBe(19);
    const rules = (await readAll(page, 'rules')).length;

    await page.reload();
    await expect(page.getByTestId('device-id')).toHaveText(/^[0-9a-f]{8}$/);
    expect((await readAll(page, 'categories')).length).toBe(19);
    expect((await readAll(page, 'rules')).length).toBe(rules);
  });
});
