const { test, expect } = require('@playwright/test');
const { state, person, login, expectLoaded, PHOTO, AFTER, ALOR_SETAR } = require('../support');

test.describe.configure({ mode: 'serial' });

const resident = () => ({ email: `${state().tag}-ui-resident@test.local`, password: state().password });
const TITLE = () => `${state().tag} rubbish beside the drain`;
let reportUrl;

async function submitReport(page, title) {
  await page.goto('/submit');
  await page.getByLabel('Category *').selectOption({ index: 1 });
  await page.getByLabel('Title *').fill(title);
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await page.locator('.leaflet-container').click();
  await expect(page.getByText('district admin', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page).toHaveURL(/\/reports\/\d+$/);
}

test('resident signs up, logs in and submits a report with photo and map pin', async ({ browser }) => {
  const { page, context, errors } = await person(browser);
  const me = resident();
  await page.goto('/register');
  await page.getByLabel('Full name').fill('E2E Resident');
  await page.getByLabel('Email').fill(me.email);
  await page.getByLabel('Password').fill(me.password);
  await page.getByLabel('Confirm').fill(me.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Account created. Please log in.')).toBeVisible();
  await login(page, me.email, me.password);
  await submitReport(page, TITLE());
  reportUrl = new URL(page.url()).pathname;
  await expect(page.getByRole('heading', { name: TITLE() })).toBeVisible();
  await expect(page.getByText('Submitted').first()).toBeVisible();
  await expectLoaded(page.getByRole('img', { name: TITLE() }));
  expect(errors).toEqual([]);
  await context.close();
});

test('admin approves the report and gives it to a cleaner', async ({ browser }) => {
  const s = state();
  const { page, context, errors } = await person(browser);
  await login(page, s.admin.email, s.password);
  const row = page.locator('li', { hasText: TITLE() });
  await row.getByRole('button', { name: '✔ Approve' }).click();
  await expect(page.getByText(/approved/i).first()).toBeVisible();
  await page.getByRole('button', { name: /Waiting for cleaner/ }).click();
  await row.getByRole('button', { name: /Give to cleaner/ }).click();
  await row.getByRole('button', { name: new RegExp(`${s.tag} cleaner`) }).first().click();
  await row.getByRole('button', { name: /Give job/ }).click();
  await expect(page.getByText(/given to/i).first()).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('cleaner agrees to share location, then finishes the job with an after photo', async ({ browser }) => {
  const s = state();
  const admin = await person(browser);
  await login(admin.page, s.admin.email, s.password);
  const jobsRow = (p) => p.locator('li', { hasText: TITLE() });

  const cleaner = await person(browser, { geolocation: ALOR_SETAR, permissions: ['geolocation'] });
  // Find which of the two seeded cleaners got the job.
  let who = s.cleaner;
  await login(cleaner.page, who.email, s.password);
  await cleaner.page.getByRole('button', { name: /My jobs/ }).last().click();
  if (!(await jobsRow(cleaner.page).isVisible().catch(() => false))) {
    await cleaner.page.waitForTimeout(3000);
    if (!(await jobsRow(cleaner.page).isVisible())) {
      await cleaner.context.clearCookies();
      await cleaner.page.evaluate(() => localStorage.clear());
      who = s.cleaner2;
      await login(cleaner.page, who.email, s.password);
      await cleaner.page.getByRole('button', { name: /My jobs/ }).last().click();
    }
  }
  const card = jobsRow(cleaner.page);
  await expectLoaded(card.locator('img').first());

  // Consent first: nothing is shared until the cleaner agrees.
  await expect(cleaner.page.getByRole('button', { name: 'I agree' })).toBeVisible();
  await cleaner.page.getByRole('button', { name: 'I agree' }).click();
  await expect(cleaner.page.getByRole('button', { name: 'Stop sharing my location' })).toBeVisible();

  // The admin's board shows the cleaner as on duty while the jobs page is open.
  await admin.page.getByRole('button', { name: /With cleaner/ }).click();
  await jobsRow(admin.page).getByRole('button', { name: /Change cleaner/ }).click();
  await expect(jobsRow(admin.page).getByText(/🚗|on duty/).first()).toBeVisible({ timeout: 30000 });

  await card.getByRole('button', { name: /I finished/ }).click();
  await card.locator('input[type=file]').setInputFiles(AFTER);
  await card.getByRole('button', { name: /Send, job done/ }).click();
  await cleaner.page.getByRole('button', { name: /Waiting for check/ }).click();
  await expect(jobsRow(cleaner.page).getByText('Waiting for the admin to check', { exact: false })).toBeVisible();

  await cleaner.page.getByRole('button', { name: 'Stop sharing my location' }).click();
  await expect(cleaner.page.getByRole('button', { name: 'I agree' })).toBeVisible();
  expect([...cleaner.errors, ...admin.errors]).toEqual([]);
  await cleaner.context.close();
  await admin.context.close();
});

test('admin verifies the photos and resolves; resident sees the result and dashboard loads', async ({ browser }) => {
  const s = state();
  const admin = await person(browser);
  await login(admin.page, s.admin.email, s.password);
  const row = admin.page.locator('li', { hasText: TITLE() });
  await expectLoaded(row.getByRole('img', { name: 'Before' }));
  await expectLoaded(row.getByRole('img', { name: 'After' }));
  await row.getByRole('button', { name: /Approve & resolve/ }).click();
  await admin.page.getByRole('button', { name: /Finished/ }).click();
  await expect(row).toBeVisible();

  await admin.page.goto('/admin');
  await expect(admin.page.locator('canvas').first()).toBeVisible();
  await admin.page.goto('/map');
  await expect(admin.page.locator('.leaflet-container')).toBeVisible();
  await expect(admin.page.locator('.leaflet-marker-icon, path.leaflet-interactive').first()).toBeVisible();

  const res = await person(browser);
  const me = resident();
  await login(res.page, me.email, me.password);
  await res.page.goto(reportUrl);
  await expect(res.page.getByText('Resolved').first()).toBeVisible();
  await expectLoaded(res.page.getByRole('img', { name: TITLE() }));
  await expectLoaded(res.page.getByRole('img', { name: 'After cleaning' }));
  expect([...admin.errors, ...res.errors]).toEqual([]);
  await admin.context.close();
  await res.context.close();
});

// Uses the real OSRM server from the backend (one request) to pick the on-duty cleaner.
test('approval auto-assigns the nearest on-duty cleaner', async ({ browser }) => {
  const s = state();
  const title = `${s.tag} second report`;
  const cleaner = await person(browser, { geolocation: ALOR_SETAR, permissions: ['geolocation'] });
  await login(cleaner.page, s.cleaner.email, s.password);
  const agree = cleaner.page.getByRole('button', { name: 'I agree' });
  const stop = cleaner.page.getByRole('button', { name: 'Stop sharing my location' });
  await expect(agree.or(stop)).toBeVisible();
  if (await agree.isVisible()) await agree.click();
  await expect(stop).toBeVisible();

  const res = await person(browser);
  const me = resident();
  await login(res.page, me.email, me.password);
  await submitReport(res.page, title);

  const admin = await person(browser);
  await login(admin.page, s.admin.email, s.password);
  await admin.page.locator('li', { hasText: title }).getByRole('button', { name: '✔ Approve' }).click();
  await expect(admin.page.getByText(/given to the nearest cleaner/)).toBeVisible({ timeout: 30000 });
  for (const p of [cleaner, res, admin]) await p.context.close();
});
