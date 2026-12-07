import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('4-digit PIN').fill('1234');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test('signs in with the demo PIN and shows the dashboard', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('#hero-title')).toContainText(/Good (morning|afternoon|evening)/);
  await expect(page.getByRole('heading', { name: 'Recent bills' })).toBeVisible();
});

test('creates a bill with the step-rate charge', async ({ page }) => {
  await signIn(page);
  await page.goto('/bills/new');

  // Click the ion-select host: Ionic lays its placeholder over the inner button, which fails Playwright's hit test.
  await page.locator('ion-select[name="customer"]').click();
  await page.getByRole('radio').nth(1).click(); // first existing customer (0 is "+ Add new customer")
  await page.getByLabel('Depth drilled (ft)').fill('450');

  // 300×90 + 100×100 + 50×110 with the default rate table
  await expect(page.locator('.form-footer .total-value')).toHaveText('₹42,500');

  await page.getByRole('button', { name: 'Save bill' }).click();
  await expect(page).toHaveURL(/\/bills\/[a-z0-9]+$/);
  await expect(page.getByLabel('Point slip')).toContainText('450 ft');
});
