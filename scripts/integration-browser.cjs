// Exercise the built Studio with the actual backend and actual blocked evidence.
// This script never supplies fixture provider/model/Harbor results.
const { spawn } = require('node:child_process');
const { join, resolve } = require('node:path');
const { mkdirSync, writeFileSync } = require('node:fs');
const root = resolve(__dirname, '..');
const { chromium, expect } = require(join(root, 'frontend/node_modules/@playwright/test'));
const python = process.env.TASKFORGE_TEST_PYTHON;
if (!python) throw new Error('Set TASKFORGE_TEST_PYTHON to Python 3.12+.');
const output = join(root, '.taskforge', 'integration-evidence');
mkdirSync(output, { recursive: true });
const source = `
import dataclasses, sys
from pathlib import Path
from taskforge.config import load_config
from taskforge.server import make_server
from taskforge.cli import doctor
config=dataclasses.replace(load_config(Path('configs/click.toml')),output=sys.argv[1])
server=make_server(config,0,doctor)
print('PORT='+str(server.server_port),flush=True)
try: server.serve_forever()
finally: server.server_close()
`;
const child = spawn(python, ['-c', source, output], { cwd: root,
  env: { ...process.env, PYTHONPATH: join(root, 'src') }, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
const failures = [];
let stderr = '';
child.stderr.on('data', data => { stderr += data.toString(); });
(async () => {
  const port = await new Promise((resolvePort, reject) => {
    const timer = setTimeout(() => reject(new Error('Backend startup timeout: ' + stderr)), 15000);
    child.stdout.on('data', data => {
      const match = data.toString().match(/PORT=(\d+)/);
      if (match) { clearTimeout(timer); resolvePort(Number(match[1])); }
    });
    child.on('error', reject);
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => failures.push(error.message));
  await page.goto(`http://127.0.0.1:${port}`, { waitUntil: 'networkidle' });
  await expect(page.locator('#workspace-content')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'New run', exact: true }).first().click();
  await page.locator('#run-count').fill('1');
  await page.locator('#run-budget').fill('3');
  const launch = page.waitForResponse(response => response.url().endsWith('/api/runs') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Start generation run', exact: true }).click();
  const response = await launch;
  expect(response.status()).toBe(202);
  const queued = await response.json();
  let run;
  await expect.poll(async () => {
    run = await (await page.request.get(`http://127.0.0.1:${port}/api/v1/runs/${queued.run_id}`)).json();
    return run.status;
  }, { timeout: 20000 }).not.toMatch(/queued|running/);
  expect(run.accepted).toBe(0);
  const events = await (await page.request.get(`http://127.0.0.1:${port}/api/v1/runs/${queued.run_id}/events`)).text();
  expect(events).toContain('run.finished');
  await page.locator('a[data-view="runs"]').click();
  await expect(page.getByRole('row').filter({ hasText: queued.run_id })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('row').filter({ hasText: queued.run_id })).toContainText(/blocked|error|rejected/i);
  await page.screenshot({ path: join(output, 'actual-blocked-run.png'), fullPage: true });
  expect(failures).toEqual([]);
  const report = { checked_at: new Date().toISOString(), scope: 'Actual integrated browser and backend; no fixture results',
    backend_transport: 'stdlib', run_id: queued.run_id, status: run.status, accepted_generated_tasks: run.accepted,
    launch_http_status: response.status(), actual_event_replay: events.includes('run.finished'),
    actual_run_rendered: true, browser_page_errors: failures,
    limitation: 'Generation stopped at unavailable prerequisites; no generated task or Harbor success is claimed.' };
  writeFileSync(join(root, 'docs', 'integrated-browser-results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  child.kill();
});
