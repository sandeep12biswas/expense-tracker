import { expect, test } from '@playwright/test';

// US-201: add an expense on a phone and see it in Transactions and on the dashboard at once.
// Runs in every project (mobile and desktop); the FAB or the sidebar button opens the sheet.
test('AC1/AC2: add an expense, then see it in Transactions and on the Dashboard', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('spent')).toHaveText('₹0.00');

  const opener = isMobile
    ? page.getByRole('button', { name: 'Add transaction' }).last()
    : page.getByTestId('sidebar').getByRole('button', { name: 'Add transaction' });
  await opener.click();
  const sheet = page.getByRole('dialog', { name: 'Add transaction' });
  const amount = sheet.getByLabel('Amount (₹)');
  await expect(amount).toBeFocused();

  // AC2: amount is required.
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('Enter an amount', { exact: true })).toBeVisible();

  await amount.fill('456');
  await sheet.getByLabel('Category').selectOption({ label: '🛒 Groceries' });
  await sheet.getByLabel('Description').fill('Vegetables');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Expense saved')).toBeVisible();

  // The dashboard (still open behind the sheet) updated at once.
  await expect(page.getByTestId('spent')).toHaveText('₹456.00');
  await expect(page.getByTestId('need')).toHaveText('₹456.00');

  await page.getByRole('link', { name: 'Transactions' }).first().click();
  const row = page.getByRole('list', { name: 'Transactions' }).getByRole('listitem');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Vegetables');
  await expect(row).toContainText('Groceries');
  await expect(row).toContainText('−₹456.00');

  // Stored locally: still there after a reload.
  await page.reload();
  await expect(page.getByRole('list', { name: 'Transactions' }).getByRole('listitem')).toHaveCount(
    1,
  );
});
