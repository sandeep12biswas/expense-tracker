import { expect, test } from '@playwright/test';

// US-201 / US-202: add an expense or income on a phone and see it in Transactions and on the dashboard at once.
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
  const row = page.getByRole('list', { name: 'Expenses' }).getByRole('listitem');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Vegetables');
  await expect(row).toContainText('Groceries');
  await expect(row).toContainText('−₹456.00');

  // Stored locally: still there after a reload.
  await page.reload();
  await expect(page.getByRole('list', { name: 'Expenses' }).getByRole('listitem')).toHaveCount(1);
});

function opener(page: import('@playwright/test').Page, isMobile: boolean) {
  return isMobile
    ? page.getByRole('button', { name: 'Add transaction' }).last()
    : page.getByTestId('sidebar').getByRole('button', { name: 'Add transaction' });
}

test('US-202: income is listed apart from expenses and counts towards the month', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('income')).toHaveText('₹0.00');

  // Salary, counted as income (the default).
  await opener(page, isMobile).click();
  let sheet = page.getByRole('dialog', { name: 'Add transaction' });
  await sheet.getByRole('button', { name: 'Income' }).click();
  await expect(sheet.getByLabel('Category')).toHaveValue('seed-cat-income');
  await expect(sheet.getByRole('checkbox', { name: /Count towards .* income/ })).toBeChecked();
  await sheet.getByLabel('Amount (₹)').fill('85000');
  await sheet.getByLabel('Description').fill('Salary');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Income saved')).toBeVisible();
  await expect(page.getByTestId('income')).toHaveText('₹85,000.00');

  // A refund: a credit that does not count as income.
  await opener(page, isMobile).click();
  sheet = page.getByRole('dialog', { name: 'Add transaction' });
  await sheet.getByRole('button', { name: 'Income' }).click();
  await sheet.getByLabel('Amount (₹)').fill('499');
  await sheet.getByLabel('Description').fill('Refund');
  await sheet.getByRole('checkbox', { name: /Count towards/ }).uncheck();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('income')).toHaveText('₹85,000.00');
  await expect(page.getByTestId('spent')).toHaveText('₹0.00');

  await page.getByRole('link', { name: 'Transactions' }).first().click();
  const credits = page.getByRole('list', { name: 'Income & credits' }).getByRole('listitem');
  await expect(credits).toHaveCount(2);
  await expect(credits.filter({ hasText: 'Salary' })).toContainText('+₹85,000.00');
  await expect(page.getByRole('list', { name: 'Expenses' })).toHaveCount(0);
});
