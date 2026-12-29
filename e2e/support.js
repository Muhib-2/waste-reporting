const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');

const state = () => JSON.parse(fs.readFileSync(path.join(__dirname, '.state.json')));
const PHOTO = path.join(__dirname, '..', 'backend', 'test', 'fixtures', 'photo.jpg');
const AFTER = path.join(__dirname, '..', 'backend', 'test', 'fixtures', 'photo.png');
const ALOR_SETAR = { latitude: 6.121, longitude: 100.3678 };
const BLANK = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Map tiles, address lookup and the browser's route calls are replaced, so tests do not load free public services.
async function stubPublicServices(context) {
  await context.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ contentType: 'image/png', body: BLANK }));
  await context.route(/nominatim\.openstreetmap\.org/, (r) => r.fulfill({ json: { name: 'Test street', address: { county: 'Kota Setar', state: 'Kedah' } } }));
  await context.route(/router\.project-osrm\.org/, (r) => {
    if (r.request().url().includes('/route/')) return r.fulfill({ json: { code: 'Ok', routes: [{ distance: 1200, duration: 240, geometry: { coordinates: [[100.37, 6.12], [100.3678, 6.121]] } }] } });
    const n = r.request().url().split('?')[0].split('/').pop().split(';').length;
    return r.fulfill({ json: { code: 'Ok', durations: Array.from({ length: n - 1 }, () => [240]), distances: Array.from({ length: n - 1 }, () => [1200]) } });
  });
}

// A separate browser window for one person.
async function person(browser, options = {}) {
  const context = await browser.newContext({ baseURL: 'http://localhost:5199', ...options });
  await stubPublicServices(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}

async function login(page, email, password) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).last().click();
  await expect(page).not.toHaveURL(/\/login/);
}

// Every listed image has really been downloaded (signed link works).
async function expectLoaded(locator) {
  await expect(locator).toBeVisible();
  await expect.poll(() => locator.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
}

module.exports = { state, person, login, stubPublicServices, expectLoaded, PHOTO, AFTER, ALOR_SETAR };
