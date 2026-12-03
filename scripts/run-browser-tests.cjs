// Own the Vite Node process directly on Windows, avoiding npm/cmd process-tree
// teardown failures. The original Playwright test files and assertions are intact.
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const http = require('node:http');
const { resolve, join } = require('node:path');
const root = resolve(__dirname, '..');
const frontend = join(root, 'frontend');
let preview;
function request(url) {
  return new Promise(resolveStatus => {
    const req = http.get(url, response => { response.resume(); resolveStatus(response.statusCode); });
    req.on('error', () => resolveStatus(0));
    req.setTimeout(1000, () => { req.destroy(); resolveStatus(0); });
  });
}
(async () => {
  const port = await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolvePort(port)); });
  });
  const url = `http://127.0.0.1:${port}`;
  preview = spawn(process.execPath, [join(frontend, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port)],
    { cwd: frontend, stdio: 'ignore' });
  const deadline = Date.now() + 20000;
  while ((await request(url)) !== 200) {
    if (Date.now() > deadline || preview.exitCode !== null) throw new Error('Preview did not start');
    await new Promise(resolveWait => setTimeout(resolveWait, 100));
  }
  const env = { ...process.env, TASKFORGE_EXTERNAL_PREVIEW: '1', TASKFORGE_TEST_BASE_URL: url };
  const runner = spawn(process.execPath, [join(frontend, 'node_modules/@playwright/test/cli.js'), 'test',
    '--config', join(root, 'scripts/ci/playwright-integration.config.cjs'), '--reporter=list', '--global-timeout=60000'],
    { cwd: frontend, env, stdio: 'inherit' });
  const exitCode = await new Promise((resolveExit, reject) => {
    runner.once('error', reject);
    runner.once('exit', code => resolveExit(code ?? 1));
  });
  process.exitCode = exitCode;
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  if (preview) preview.kill();
});
