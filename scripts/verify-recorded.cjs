// Verify the real static snapshot locally or on a supplied HTTPS preview URL.
const { createServer } = require('node:http');
const { readFileSync, existsSync, writeFileSync, mkdirSync } = require('node:fs');
const { resolve, extname } = require('node:path');
const { chromium } = require('../frontend/node_modules/playwright');
const AxeBuilder = require('../frontend/node_modules/@axe-core/playwright').default;
const root = resolve(__dirname, '..');
const dist = resolve(root, 'frontend/dist');
const config = JSON.parse(readFileSync(resolve(root, 'frontend/vercel.json')));
const expected = JSON.parse(readFileSync(resolve(dist, 'recorded-evidence.json')));
const views = ['overview','pipeline','runs','repository','candidates','gates','mutations','harbor','console','provenance','local-ai'];
let server, browser;
const report = { timestamp: new Date().toISOString(), target: process.argv[2] || 'local static build', checks: [], violations: [], errors: [], requests: [] };
function check(ok, name) { report.checks.push({name, passed: !!ok}); if (!ok) throw new Error(name); }
(async () => {
  let url = process.argv[2];
  if (!url) {
    server = createServer((req, res) => {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      for (const header of config.headers[0].headers) res.setHeader(header.key, header.value);
      if (req.method !== 'GET' || pathname.startsWith('/api/')) { res.writeHead(404); res.end(); return; }
      let path = resolve(dist, '.' + pathname);
      if (!path.startsWith(dist + require('node:path').sep)) path = resolve(dist, 'index.html');
      if (!existsSync(path)) path = extname(path) ? null : resolve(dist, 'index.html');
      if (!path) { res.writeHead(404); res.end(); return; }
      res.setHeader('Content-Type', ({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'})[extname(path)] || 'application/octet-stream');
      res.end(readFileSync(path));
    });
    await new Promise(resolveReady => server.listen(0, '127.0.0.1', resolveReady));
    url = `http://127.0.0.1:${server.address().port}`;
  } else {
    check(new URL(url).protocol === 'https:', 'Deployed origin uses HTTPS');
  }
  browser = await chromium.launch({headless: true});
  const context = await browser.newContext({viewport:{width:1440,height:1000}});
  const page = await context.newPage();
  const origin = new URL(url).origin;
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('console', m => { if (m.type()==='error') report.errors.push(m.text()); });
  page.on('request', req => report.requests.push({url:req.url(), method:req.method()}));
  const response = await page.goto(url);
  check(response.status() === 200, 'Preview document returns 200');
  const headers = response.headers();
  check(headers['content-security-policy']?.includes("connect-src 'self'"), 'CSP limits connections to same origin');
  check(headers['x-content-type-options'] === 'nosniff', 'MIME sniffing disabled');
  await page.getByText('RECORDED EVIDENCE / EXECUTION OFFLINE', {exact:true}).waitFor();
  await page.getByText(`Snapshot exported: ${expected.recording.exported_at}.`, {exact:false}).waitFor();
  check(await page.getByRole('button',{name:'New run',exact:true}).isDisabled(), 'Generation disabled');
  for (const theme of ['dark','light']) {
    if (theme === 'light') await page.getByRole('button',{name:'Switch to light theme'}).click();
    for (const view of views) {
      await page.locator(`a[data-view="${view}"]`).click();
      await page.locator('#workspace-content').waitFor();
      // Wait for lazy routes to finish before auditing the view.
      await page.locator('[aria-label="Loading view"]').waitFor({state:'hidden'});
      const audit = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
      report.violations.push(...audit.violations.map(v => ({view,theme,id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})));
      check(!audit.violations.length, `${view} ${theme}: axe has no violations`);
    }
  }
  for (const width of [1440,768,375]) {
    await page.setViewportSize({width,height:1000});
    for (const view of views) {
      await page.goto(`${origin}/#${view}`);
      await page.locator('[aria-label="Loading view"]').waitFor({state:'hidden'});
      check(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), `${view}: no horizontal page overflow at ${width}px`);
    }
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(`${origin}/#harbor`);
  await page.getByText('Manual fixture history — excluded from generated-task counts').waitFor();
  check((await page.locator('main').innerText()).includes('ORACLE: reward 1.0'), 'Actual manual Oracle reward rendered separately');
  check((await page.locator('main').innerText()).includes('NOP: reward 0.0'), 'Actual manual NOP reward rendered separately');
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  check(await page.getByRole('dialog').count() === 0 || !await page.getByRole('dialog').isVisible(), 'Keyboard palette dismisses');
  await page.locator('#workflow-button').click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.goto(`${origin}/runs`);
  await page.reload();
  await page.getByText('RECORDED EVIDENCE / EXECUTION OFFLINE',{exact:true}).waitFor();
  check(true, 'SPA path refresh loads assets and snapshot');
  const snapshotResponse = await page.request.get(`${origin}/recorded-evidence.json`);
  const snapshot = await snapshotResponse.json();
  check(JSON.stringify(snapshot) === JSON.stringify(expected), 'Deployed evidence exactly matches reviewed export');
  for (const path of ['/api/state','/api/runs','/bundle.json','/solution/solve.sh','/tests/test_hidden.py']) {
    const result = await page.request.get(origin + path);
    check(result.status() === 404, `Private or unavailable route denied: ${path}`);
  }
  check(!report.requests.some(r=>r.method!=='GET' || new URL(r.url).origin!==origin || new URL(r.url).pathname.startsWith('/api/')), 'No mutations, runtime API requests or external requests');
  check(!report.errors.length, 'No browser console or page errors');
  report.passed = true;
})().catch(error => { report.passed = false; report.failure = error.message; process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  await new Promise(done => server ? server.close(done) : done());
  const output = resolve(root, 'docs', process.argv[2] ? 'deployed-browser-verification.json' : 'recorded-browser-verification.json');
  mkdirSync(resolve(root,'docs'), {recursive:true});
  // Persist request paths only, avoiding share-link tokens in verification reports.
  report.target = process.argv[2] ? new URL(process.argv[2]).origin : report.target;
  report.requests = report.requests.map(r=>({path:new URL(r.url).pathname,method:r.method}));
  writeFileSync(output, JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,violations:report.violations,errors:report.errors,failure:report.failure,report:output},null,2));
});
