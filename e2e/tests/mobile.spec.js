const { test, expect } = require('@playwright/test');
const { state, person, login } = require('../support');

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function expectNoSideScroll(page, url) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect.soft(extra, `${url} is wider than the screen`).toBeLessThanOrEqual(1);
}

test('phone: public pages and sign-up fit the screen; menu opens', async ({ browser }) => {
  const { page, context } = await person(browser, PHONE);
  for (const url of ['/', '/login', '/register', '/map']) await expectNoSideScroll(page, url);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
  await context.close();
});

for (const [role, urls] of [['cleaner', ['/jobs']], ['admin', ['/admin/board', '/admin', '/admin/cleaners', '/admin/escalations', '/reports']]]) {
  test(`phone: ${role} pages fit the screen`, async ({ browser }) => {
    const s = state();
    const { page, context } = await person(browser, PHONE);
    await login(page, s[role].email, s.password);
    for (const url of urls) await expectNoSideScroll(page, url);
    await context.close();
  });
}
