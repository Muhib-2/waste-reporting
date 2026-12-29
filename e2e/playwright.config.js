const { defineConfig, devices } = require('@playwright/test');

// Own ports, so a running development system (5000 / 5173) is not touched.
module.exports = defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.js',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 20000 },
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5199', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node start-api.js', url: 'http://localhost:5055/api/health', reuseExistingServer: false, timeout: 60000 },
    { command: 'npx vite --port 5199 --strictPort --bypass-lock', cwd: '../frontend', url: 'http://localhost:5199', reuseExistingServer: false, timeout: 60000, env: { VITE_API_URL: 'http://localhost:5055/api' } },
  ],
});
