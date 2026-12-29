const { test, expect } = require('@playwright/test');

// Real calls to the free OSRM server: exactly two requests (one table, one route). No stubs in this file.
test('the app\'s OSRM functions return road distance, time and a route', async ({ page }) => {
  await page.goto('/login');
  const out = await page.evaluate(async () => {
    const { roadTimes, route } = await import('/src/osrm.js');
    const from = { lat: 6.1184, lng: 100.3685 };
    const to = { lat: 6.1352, lng: 100.3801 };
    const [time] = await roadTimes([from], to);
    const path = await route(from, to);
    return { time, distance: path.distance, duration: path.duration, points: path.points.length };
  });
  expect(out.time.duration).toBeGreaterThan(0);
  expect(out.time.distance).toBeGreaterThan(1000);
  expect(out.distance).toBeGreaterThan(1000);
  expect(out.points).toBeGreaterThan(5);
});
