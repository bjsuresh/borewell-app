import { expect, test, type Page } from '@playwright/test';

/** Fails the test on any uncaught error or console error, e.g. a template that throws. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // Map tiles are fetched from the internet and may be blocked offline; that is not an app error.
    if (m.type() === 'error' && !/tile|ERR_INTERNET|ERR_NAME|net::/i.test(m.text())) errors.push(m.text());
  });
  return errors;
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('4-digit PIN').fill('1234');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/dashboard/);
}

const title = (page: Page) => page.locator('ion-title').filter({ visible: true }).first();

test('every jobs, billing and AMC page opens with the demo data', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Jobs pipeline' })).toBeVisible();

  const pages: [string, string][] = [
    ['/jobs', 'Jobs'],
    ['/jobs?view=list', 'Jobs'],
    ['/schedule', 'Schedule'],
    ['/sites', 'Site map'],
    ['/drilling', 'Drilling log'],
    ['/amc', 'AMC contracts'],
    ['/billing', 'GST billing'],
    ['/billing?tab=quotes', 'GST billing'],
    ['/jobs/new', 'New job'],
    ['/billing/invoices/new', 'New tax invoice'],
    ['/billing/quotes/new', 'New quotation'],
    ['/amc/new', 'New AMC contract'],
    ['/reports', 'Reports'],
  ];
  for (const [url, name] of pages) {
    await page.goto(url);
    await expect(title(page), url).toContainText(name);
  }

  // Demo bores show in the drilling log.
  await page.goto('/drilling');
  await expect(page.getByRole('table')).toBeVisible();

  expect(errors).toEqual([]);
});

test('a job opens from the board and takes a timeline note', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page);
  await page.goto('/jobs');

  await page.locator('a.job-card').first().click();
  await expect(page).toHaveURL(/\/jobs\/[a-z0-9]+$/i);
  await expect(page.getByRole('list', { name: 'Job stages' })).toBeVisible();

  const note = `Smoke note ${Date.now()}`;
  await page.getByRole('textbox', { name: 'Add a note' }).fill(note);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('ul.timeline')).toContainText(note);

  expect(errors).toEqual([]);
});

test('an invoice shows its GST break-up and amount in words', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page);
  await page.goto('/billing');
  await page.getByRole('button', { name: 'All time' }).click();

  await page.getByRole('region', { name: 'Tax invoices' }).locator('a.row').first().click();
  await expect(page).toHaveURL(/\/billing\/invoices\/[a-z0-9]+$/i);
  const doc = page.getByRole('article', { name: /Tax invoice/ });
  await expect(doc).toBeVisible();
  await expect(doc).toContainText(/CGST|IGST/);
  await expect(doc).toContainText(/Rupees .* only/i);

  expect(errors).toEqual([]);
});
