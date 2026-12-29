const { test, expect } = require('@playwright/test');
const { state, person, login } = require('../support');

test('visitors are sent to log in; a wrong password is refused', async ({ browser }) => {
  const { page, context } = await person(browser);
  for (const url of ['/submit', '/my-reports', '/admin', '/jobs']) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/login/);
  }
  await page.getByLabel('Email').fill(state().admin.email);
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).last().click();
  await expect(page.locator('.alert-error')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});

for (const [role, blocked, home] of [
  ['cleaner', ['/admin', '/admin/board', '/admin/manage', '/submit', '/reports'], /\/jobs$/],
  ['admin', ['/jobs', '/admin/manage', '/submit'], /\/admin\/board$/],
]) {
  test(`${role} cannot open pages of other roles`, async ({ browser }) => {
    const s = state();
    const { page, context } = await person(browser);
    await login(page, s[role].email, s.password);
    await expect(page).toHaveURL(home);
    for (const url of blocked) {
      await page.goto(url);
      // Either sent away to their own page, or shown the refusal message.
      await expect.poll(async () => !page.url().endsWith(url) || (await page.getByText('You are not allowed to view this page.').isVisible()), { message: `${role} on ${url}` }).toBe(true);
    }
    await context.close();
  });
}
