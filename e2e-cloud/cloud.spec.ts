import { type Browser, devices, expect, type Page, test } from '@playwright/test';

const API = 'http://localhost:3100';
const PASSWORD = 'deep-bore-600';

let n = 0;
/** A number no earlier run has used. */
const newPhone = () => `9${String(Date.now()).slice(-7)}${String(++n).padStart(2, '0')}`;

async function signUp(page: Page, company: string): Promise<string> {
  const phone = newPhone();
  await page.goto('/');
  await page.getByRole('button', { name: 'Create a company account' }).click();
  await page.getByLabel('Business name').fill(company);
  await page.getByLabel('Your name').fill('Asha Reddy');
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByLabel('Sign-up code').fill('rig-code');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.code')).toHaveText(/^[2-9A-Z]{4}(-[2-9A-Z]{4}){3}$/);
  await page.getByRole('button', { name: 'I have saved it' }).click();
  await expect(page).toHaveURL(/dashboard/);
  return phone;
}

async function signIn(page: Page, phone: string, password = PASSWORD): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function otherDevice(browser: Browser): Promise<Page> {
  const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
  return (await browser.newContext(pixel)).newPage();
}

async function addCustomer(page: Page, name: string): Promise<void> {
  await page.goto('/people/new');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: /^(Save|Add)/ }).click();
  await expect(page).not.toHaveURL(/new/);
}

async function syncNow(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('ion-toast')).toContainText('Up to date');
}

/** Puts records in the company directly, as another device would. */
async function push(page: Page, changes: object[]): Promise<void> {
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('boretrack.cloud-session')!).token);
  const res = await page.request.post(`${API}/api/sync`, {
    headers: { authorization: `Bearer ${token}` },
    data: { since: 0, changes },
  });
  expect((await res.json()).rejected).toEqual([]);
}

const stamp = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
const make = (c: string, id: string, set: object) => ({ c, id, op: 'put', create: true, set: { ...stamp, ...set } });

test('a new company starts clean, and a second device sees its records', async ({ page, browser }) => {
  const phone = await signUp(page, 'Deep Drillers');
  await expect(page.locator('#hero-title')).toContainText('Asha');
  await page.goto('/bills');
  await expect(page.getByText('BT-0001')).toHaveCount(0);

  await addCustomer(page, 'Lakshmi Farms');
  await syncNow(page);

  const second = await otherDevice(browser);
  await signIn(second, phone);
  await expect(second).toHaveURL(/dashboard/);
  await second.goto('/people');
  await expect(second.getByText('Lakshmi Farms')).toBeVisible();

  // Signing out leaves nothing of the company behind.
  await second.goto('/settings');
  await second.getByRole('button', { name: 'Sign out' }).click();
  await expect(second).toHaveURL(/login/);
  expect(await second.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('cloud')))).toEqual([]);
});

test('work done offline goes up when the connection is back', async ({ page, browser, context }) => {
  const phone = await signUp(page, 'Offline Bores');
  await syncNow(page);
  await page.goto('/people');
  await page
    .getByRole('button', { name: /new|add/i })
    .or(page.getByRole('link', { name: /new|add/i }))
    .first()
    .click();

  await context.setOffline(true);
  await page.getByLabel('Name', { exact: true }).fill('No Signal Village');
  await page.getByRole('button', { name: /^(Save|Add)/ }).click();
  await expect(page.locator('.strip')).toContainText('Your changes go up when you are back online');
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith('sync.dirty')))).toBe(true);

  await context.setOffline(false);
  await expect(page.locator('.strip')).toHaveCount(0, { timeout: 15_000 });

  const second = await otherDevice(browser);
  await signIn(second, phone);
  await expect(second).toHaveURL(/dashboard/);
  await second.goto('/people');
  await expect(second.getByText('No Signal Village')).toBeVisible();
});

test('a technician signs in, sees only their job without amounts, and reports on it', async ({ page, browser }) => {
  await signUp(page, 'Role Rigs');
  await syncNow(page);
  const job = {
    customerId: 'p1',
    serviceType: 'drilling',
    stage: 'scheduled',
    priority: 'normal',
    scheduledDate: new Date().toISOString().slice(0, 10),
    estimate: 98765.25,
    drilling: [],
    history: [{ at: stamp.createdAt, kind: 'created', text: 'Job created' }],
  };
  await push(page, [
    make('employees', 'e1', {
      name: 'Suri Babu',
      role: 'technician',
      payType: 'monthly',
      rate: 18000.25,
      active: true,
      joinDate: '2026-01-01',
    }),
    make('parties', 'p1', { name: 'Venkat Rao', kind: 'customer', phone: '9000000001', openingBalance: 4321.25 }),
    make('jobs', 'j1', { ...job, jobNo: 'JOB/26-27/0001', place: 'Punganur', technicianId: 'e1' }),
    make('jobs', 'j2', { ...job, jobNo: 'JOB/26-27/0002', place: 'Palamaner' }),
  ]);
  await syncNow(page);

  // The owner makes the sign-in.
  const techPhone = newPhone();
  await page
    .getByRole('link', { name: 'Manage' })
    .or(page.getByRole('button', { name: 'Manage' }))
    .first()
    .click();
  await page.getByRole('button', { name: 'Add sign-in' }).click();
  await page.locator('ion-select[name="employee"]').click();
  await page.getByRole('radio', { name: 'Suri Babu' }).click();
  await page.getByLabel('Mobile number').fill(techPhone);
  const first = await page.getByLabel('First password').inputValue();
  await page.getByRole('button', { name: 'Save sign-in' }).click();
  await expect(page.locator('.give')).toContainText(first);

  const phone = await otherDevice(browser);
  await signIn(phone, techPhone, first);
  await expect(phone.getByRole('heading', { name: 'Choose your own password' })).toBeVisible();
  await phone.getByRole('textbox', { name: 'New password' }).fill('suri-own-pass');
  await phone.getByRole('button', { name: 'Save and continue' }).click();

  await expect(phone).toHaveURL(/jobs/);
  await expect(phone.getByText('JOB/26-27/0001')).toBeVisible();
  await expect(phone.getByText('JOB/26-27/0002')).toHaveCount(0);
  await expect(phone.locator('.money')).toHaveCount(0);
  const stored = await phone.evaluate(() => JSON.stringify({ ...localStorage }));
  // With paise, so they can't turn up by chance inside an id or a phone number.
  for (const secret of ['98765.25', '4321.25', '18000.25', 'Palamaner']) expect(stored).not.toContain(secret);

  // Pages with money send them back to their jobs.
  for (const url of ['/dashboard', '/accounts', '/payroll', '/jobs/j1/edit', '/settings/staff']) {
    await phone.goto(url);
    await expect(phone).toHaveURL(/\/(jobs|settings)$/);
  }

  await phone.goto('/jobs/j1');
  await expect(phone.getByRole('heading', { name: 'Financials' })).toHaveCount(0);
  await expect(phone.getByRole('button', { name: 'Move to Paid' })).toBeDisabled();
  await phone.getByRole('button', { name: 'Move to In progress' }).click();
  await phone.locator('ion-alert').getByRole('button', { name: 'Move' }).click();
  await phone.getByLabel('Add a note').fill('Rig reached the site');
  await phone.getByRole('button', { name: 'Add', exact: true }).click();
  await syncNow(phone);

  await syncNow(page);
  await page.goto('/jobs/j1');
  await expect(page.locator('.timeline')).toContainText('Rig reached the site');
  await expect(page.locator('.timeline')).toContainText('Suri Babu');
  await expect(page.locator('.money').first()).toContainText('98,765');
});

test('two phones using the same bill number get different ones', async ({ page }) => {
  await signUp(page, 'Number Bores');
  await syncNow(page);
  await push(page, [
    make('parties', 'p1', { name: 'Customer One', kind: 'customer', openingBalance: 0 }),
    make('vehicles', 'v1', { name: 'Rig 1', regNo: 'AP 1', kind: 'rig', status: 'active' }),
  ]);
  await syncNow(page);

  await page.goto('/bills/new');
  await page.locator('ion-select[name="customer"]').click();
  await page.getByRole('radio', { name: /Customer One/ }).click();
  await page.getByLabel('Depth drilled (ft)').fill('450');
  // Meanwhile another phone takes BT-0001.
  await push(page, [make('bills', 'other', { billNo: 'BT-0001', date: '2026-12-11', customerId: 'p1', total: 1 })]);
  await page.getByRole('button', { name: 'Save bill' }).click();
  await expect(page).toHaveURL(/\/bills\/[a-z0-9]+$/);
  await expect(page.locator('ion-toast[color=medium]')).toContainText(
    'BT-0001 was already used on another device, so it is now BT-0002',
  );
  await expect(page.getByLabel('Point slip')).toContainText('BT-0002');
});

test('the demo works without an account and leaves no trace', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Look around with sample data' }).click();
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.locator('.strip')).toContainText('sample data');
  await expect(page.getByRole('heading', { name: 'Recent bills' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave demo' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('boretrack.demo')))).toEqual(
    [],
  );
});

test('the owner brings version 1 data from the phone to the server', async ({ page }) => {
  // Leave the sample business behind the way version 1 stored it.
  await page.goto('/');
  await page.getByRole('button', { name: 'Look around with sample data' }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith('boretrack.demo.')))
      localStorage.setItem(k.replace('.demo.', '.'), localStorage.getItem(k)!);
  });
  await page.getByRole('button', { name: 'Leave demo' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signUp(page, 'Long Standing Bores');

  await page.goto('/settings');
  await page.getByRole('button', { name: /Bring in version 1 data/ }).click();
  await page.locator('ion-alert').getByRole('button', { name: 'Bring it in' }).click();
  await expect(page.locator('ion-toast')).toContainText('Version 1 data added');
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith('sync.dirty'))), {
      timeout: 15_000,
    })
    .toBe(false);

  const [local, server] = await Promise.all([
    page.evaluate(() => {
      const count = (k: string) => (JSON.parse(localStorage.getItem(`boretrack.${k}`)!) as unknown[]).length;
      return { bills: count('bills'), jobs: count('jobs'), transactions: count('transactions'), fuel: count('fuel') };
    }),
    page
      .evaluate(() => JSON.parse(localStorage.getItem('boretrack.cloud-session')!).token as string)
      .then((t) =>
        page.request.post(`${API}/api/sync`, { headers: { authorization: `Bearer ${t}` }, data: { since: 0 } }),
      )
      .then((r) => r.json() as Promise<{ rows: { c: string }[] }>),
  ]);
  for (const [c, n] of Object.entries(local)) expect(server.rows.filter((r) => r.c === c)).toHaveLength(n);
});

test('wrong passwords and expired sessions are explained', async ({ page }) => {
  const phone = await signUp(page, 'Safe Bores');
  await syncNow(page);
  // The server ends the session (say, the owner switched it off).
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('boretrack.cloud-session')!).token);
  await page.request.post(`${API}/api/auth/logout`, { headers: { authorization: `Bearer ${token}` } });
  await page.goto('/settings');
  await expect(page).toHaveURL(/login/);
  await expect(page.getByText('Please sign in again')).toBeVisible();
  await signIn(page, phone, 'not-the-password');
  await expect(page.getByText('The mobile number or password is not right')).toBeVisible();
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
});
