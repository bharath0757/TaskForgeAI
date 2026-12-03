// Run Gemini's unchanged browser tests using a numeric-loopback preview URL.
// The restricted Windows session cannot reliably probe localhost aliases.
const { defineConfig, devices } = require('../../frontend/node_modules/@playwright/test');
const { resolve } = require('node:path');
const root = resolve(__dirname, '../..');
module.exports = defineConfig({
  testDir: resolve(root, 'frontend/tests/e2e'),
  outputDir: resolve(root, '.taskforge/playwright-results'),
  timeout: 30000,
  retries: 0,
  workers: 1,
  use: { baseURL: process.env.TASKFORGE_TEST_BASE_URL || 'http://127.0.0.1:4174', trace: 'off' },
  webServer: process.env.TASKFORGE_EXTERNAL_PREVIEW ? undefined : {
    command: 'npm run preview -- --port 4174 --host 127.0.0.1',
    cwd: resolve(root, 'frontend'),
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: false,
    timeout: 20000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
