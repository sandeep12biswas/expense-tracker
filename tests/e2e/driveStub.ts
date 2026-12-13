import type { BrowserContext, Page } from '@playwright/test';
import type { FakeDrive } from '../support/fakeDrive';

/** Serves Drive REST v3 from an in-memory fake. */
export async function stubDrive(context: BrowserContext, drive: FakeDrive) {
  for (const pattern of [
    'https://www.googleapis.com/drive/v3/files**',
    'https://www.googleapis.com/upload/drive/v3/files**',
  ]) {
    await context.route(pattern, async (route) => {
      const request = route.request();
      const { status, body, raw } = drive.handle({
        method: request.method(),
        url: request.url(),
        headers: await request.allHeaders(),
        body: request.postData(),
      });
      await route.fulfill(
        raw === undefined
          ? { status, json: body }
          : { status, body: raw, contentType: 'application/json' },
      );
    });
  }
}

/**
 * Records an expense straight into the app's IndexedDB (row + outbox entry), as the app's write
 * path does. Stands in for the Add-expense screen (US-201) until it exists.
 */
export async function addLocalTransaction(page: Page, id = 'local-1', amountPaise = 45600) {
  await page.evaluate(
    ([id, amountPaise]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('expense-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['transactions', 'outbox'], 'readwrite');
          const row = {
            id,
            date: '2027-01-05',
            description: 'UPI-SWIGGY-BLR',
            amountPaise,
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
    [id, amountPaise] as const,
  );
}
