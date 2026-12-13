import { expect, test } from '@playwright/test';
import { addExpense, syncNow, twoDevices } from './twoDevices';

// US-203 AC1: an edit made in the UI is stored, queued and synced to the other device.
test.skip(({ isMobile }) => isMobile, 'two-device sync runs on desktop');

test('an edit on one device reaches the other after sync', async ({
  browser,
  context,
  page,
}, testInfo) => {
  const { b, bContext } = await twoDevices(browser, context, page, testInfo);
  try {
    await page.getByRole('link', { name: 'Transactions' }).click();
    await addExpense(page, '456', 'Vegetables');
    await syncNow(page);

    await b.getByRole('link', { name: 'Transactions' }).click();
    await syncNow(b);
    const bList = b.getByRole('list', { name: 'Expenses' });
    await expect(bList).toContainText('Vegetables');
    await expect(bList).toContainText('−₹456.00');

    await page.getByRole('button', { name: /^Edit Vegetables/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit transaction' });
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
