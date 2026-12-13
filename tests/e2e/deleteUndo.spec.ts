import { expect, test, type Page } from '@playwright/test';
import { addExpense, syncNow, twoDevices } from './twoDevices';

// US-204: delete with a 5-second Undo; a deletion that stands reaches every device.
test.skip(({ isMobile }) => isMobile, 'desktop sidebar and two-device sync');

async function deleteRow(page: Page, description: string) {
  await page.getByRole('button', { name: new RegExp(`^Edit ${description}`) }).click();
  await page
    .getByRole('dialog', { name: 'Edit transaction' })
    .getByRole('button', { name: 'Delete' })
    .click();
}

test('AC1: Undo within 5 seconds brings the transaction back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/transactions');
  await addExpense(page, '120', 'Auto fare');
  await deleteRow(page, 'Auto fare');
  await expect(page.getByText('No transactions this month')).toBeVisible();
  await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Transaction restored')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Expenses' })).toContainText('Auto fare');
  // Restored for good: still there after a reload.
  await page.reload();
  await expect(page.getByRole('list', { name: 'Expenses' })).toContainText('Auto fare');
});

test('AC1/AC2: without Undo the option goes after 5 seconds and the row disappears on every device', async ({
  browser,
  context,
  page,
}, testInfo) => {
  const { b, bContext } = await twoDevices(browser, context, page, testInfo);
  try {
    await page.getByRole('link', { name: 'Transactions' }).click();
    await addExpense(page, '456', 'Vegetables');
    await addExpense(page, '90', 'Milk');
    await syncNow(page);
    await b.getByRole('link', { name: 'Transactions' }).click();
    await syncNow(b);
    const bRows = b.getByRole('list', { name: 'Expenses' }).getByRole('listitem');
    await expect(bRows).toHaveCount(2);

    await deleteRow(page, 'Vegetables');
    const undo = page.getByTestId('toast').getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    const shownAt = Date.now();
    await expect(undo).toBeHidden({ timeout: 8000 });
    const visibleFor = Date.now() - shownAt;
    expect(visibleFor).toBeGreaterThan(4000);
    expect(visibleFor).toBeLessThan(7000);

    await syncNow(page);
    await syncNow(b);
    await expect(bRows).toHaveCount(1);
    await expect(bRows).toContainText('Milk');
    await expect(b.getByTestId('spent')).toHaveCount(0); // on Transactions, not the Dashboard
    await b.getByRole('link', { name: 'Dashboard' }).click();
    await expect(b.getByTestId('spent')).toHaveText('₹90.00');
  } finally {
    await bContext.close();
  }
});
