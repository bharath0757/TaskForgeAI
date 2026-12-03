import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASELINE = 'b2e30a175449cfda909ee4fbf4a29a6a071cad53';
const XSS_TITLE = 'Option help formatting <script>window.__studioXss=true</script>';

function mockLocalAI(online = true, installed = true) {
  return {
    settings: {
      provider: 'ollama',
      model: 'qwen2.5-coder:7b',
      ollama: {
        endpoint: 'http://127.0.0.1:11434',
        context_window: 16384,
        concurrency: 1,
        keep_alive: '5m',
        stream: true,
        temperature: 0,
        top_p: 0.9,
        seed: 0,
      },
      policy: {
        request_timeout: 300,
        request_retries: 2,
        max_output_tokens: 4096,
      },
    },
    status: {
      backend: 'ollama',
      endpoint: 'http://127.0.0.1:11434',
      reachable: online,
      ready: online && installed,
      version: online ? '0.6.0' : null,
      selected_model: {
        name: 'qwen2.5-coder:7b',
        installed,
        loaded: false,
        size_bytes: installed ? 4_500_000_000 : null,
        digest: installed ? 'sha256:abc123' : null,
        details: { parameter_size: '7B', quantization_level: 'Q4_K_M' },
      },
      installed_models: installed
        ? [
            {
              name: 'qwen2.5-coder:7b',
              size_bytes: 4_500_000_000,
              digest: 'sha256:abc123',
              details: { parameter_size: '7B', quantization_level: 'Q4_K_M' },
            },
            {
              name: 'qwen2.5-coder:14b',
              size_bytes: 9_000_000_000,
              digest: 'sha256:def456',
              details: { parameter_size: '14B', quantization_level: 'Q4_K_M' },
            },
          ]
        : [],
      active_models: [],
      hardware: {
        detected: true,
        ram_total_bytes: 32 * 1024 ** 3,
        ram_available_bytes: 18 * 1024 ** 3,
        gpus: [],
        recommendation: 'Start with 7B and concurrency 1.',
      },
      errors: [],
      checked_at: '2026-12-03T06:00:00Z',
    },
    checking: false,
    csrf_token: 'playwright-csrf-token',
    stats: {
      available: false,
      requests: 0,
      failures: 0,
      prompt_tokens: null,
      completion_tokens: null,
      tokens_per_second: null,
      last_duration_seconds: null,
      current_stage: null,
      state: 'idle',
      model: null,
      backend: null,
      last_error_code: null,
      updated_at: null,
      generated_characters: 0,
      active_requests: 0,
      scope: 'current_provider_session',
      session_id: null,
    },
  };
}

function mockWorkspaceState() {
  return {
    project: {
      name: 'TaskForge AI',
      team: 'GB Solutions',
      leader: 'G Bharath',
      repository_url: 'https://github.com/pallets/click.git',
      baseline: BASELINE,
      baseline_status: 'provisional',
      provider: 'ollama',
      model: 'qwen2.5-coder:7b',
    },
    environment: {
      ready: false,
      checking: false,
      checks: {
        python: { ok: true, version: '3.13.7' },
        baseline: { ok: true, status: 'provisional' },
        docker: { ok: false, detail: 'Engine unavailable' },
      },
    },
    runs: [
      {
        run_id: '20261203T060000-live',
        status: 'running',
        requested: 3,
        accepted: 1,
        mock: false,
        dry_run: false,
        duration_seconds: 62.5,
        candidate_count: 2,
        started_at: '2026-12-03T06:00:00Z',
      },
    ],
    candidates: [
      {
        id: 'tf-acc-1',
        run_id: '20261203T060000-live',
        attempt: 'tf-acc-1-attempt-0',
        title: 'Accepted click option feature',
        family: 'src/click/core.py',
        score: 0.91,
        rationale: 'Cleanly adds deterministic option behavior.',
        status: 'accepted',
        mock: false,
        baseline: BASELINE,
        artifact_hash: 'a'.repeat(64),
        mutation_total: 3,
        mutation_killed: 3,
        mutation_score: 1.0,
        oracle_reward: 1.0,
        nop_reward: 0.0,
        gates: [
          { name: 'G01', status: 'pass', expected: 'valid', actual: 'ok', reason: null, duration: 0.2 },
          { name: 'G02', status: 'pass', expected: 'novel', actual: 'ok', reason: null, duration: 1.0 },
          { name: 'G03', status: 'pass', expected: 'pass', actual: 'ok', reason: null, duration: 4.0 },
          { name: 'G04', status: 'pass', expected: 'fail', actual: 'ok', reason: null, duration: 1.2 },
          { name: 'G05', status: 'pass', expected: 'apply', actual: 'ok', reason: null, duration: 0.3 },
          { name: 'G06', status: 'pass', expected: 'pass', actual: 'ok', reason: null, duration: 1.1 },
          { name: 'G07', status: 'pass', expected: 'pass', actual: 'ok', reason: null, duration: 4.1 },
          { name: 'G08', status: 'pass', expected: '3/3', actual: '3/3', reason: null, duration: 8.5 },
          { name: 'G09', status: 'pass', expected: 'mapped', actual: 'ok', reason: null, duration: 0.1 },
          { name: 'G10', status: 'pass', expected: 'safe', actual: 'ok', reason: null, duration: 0.5 },
          { name: 'G11', status: 'pass', expected: 'repeat', actual: 'ok', reason: null, duration: 4.0 },
          { name: 'G12', status: 'pass', expected: '1/0', actual: 'Oracle=1.0, NOP=0.0', reason: null, duration: 18.0 },
        ],
      },
      {
        id: 'tf-xss-2',
        run_id: '20261203T060000-live',
        attempt: 'tf-xss-2-attempt-1',
        title: XSS_TITLE,
        family: 'src/click/formatting.py',
        score: 0.62,
        rationale: 'Rejected at G08 with surviving mutant.',
        status: 'rejected',
        mock: true,
        baseline: BASELINE,
        artifact_hash: 'b'.repeat(64),
        mutation_total: 3,
        mutation_killed: 2,
        mutation_score: 0.67,
        oracle_reward: null,
        nop_reward: null,
        gates: [
          { name: 'G01', status: 'pass', expected: 'valid', actual: 'ok', reason: null },
          { name: 'G08', status: 'fail', expected: '3/3 killed', actual: '2/3 killed', reason: 'Mutant survived' },
        ],
      },
    ],
    summary: {
      runs: 1,
      candidates: 2,
      accepted: 1,
      rejected: 1,
      active: 1,
      mutation_total: 6,
      mutation_killed: 5,
    },
    warnings: [],
  };
}

test('full studio flows, XSS protection, keyboard palette, responsive layouts, and axe WCAG check', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.route('**/api/state', (route) =>
    route.fulfill({ json: mockWorkspaceState() }),
  );
  await page.route('**/api/local-ai', (route) =>
    route.fulfill({ json: mockLocalAI(true, true) }),
  );
  await page.route('**/api/repository', (route) =>
    route.fulfill({
      json: {
        available: true,
        repository_url: 'https://github.com/pallets/click.git',
        baseline: BASELINE,
        baseline_status: 'provisional',
        files: ['src/click/core.py', 'src/click/formatting.py'],
        modules: ['src/click/core.py', 'src/click/formatting.py'],
        documents: ['docs/index.rst'],
        tests: ['tests/test_basic.py'],
        symbols: [
          {
            name: 'Command',
            file: 'src/click/core.py',
            line: 710,
            kind: 'ClassDef',
            signature: 'class',
            docstring: 'Commands are the basic building block of command line interfaces.',
          },
        ],
        testing_conventions: ['pytest; click.testing.CliRunner'],
        feature_families: [{ family: 'src/click/core.py', count: 1, accepted: 1 }],
        evidence_references: [
          { candidate_id: 'tf-acc-1', title: 'Accepted click option feature', files: ['src/click/core.py'] },
        ],
      },
    }),
  );
  await page.route('**/api/logs*', (route) =>
    route.fulfill({
      json: {
        entries: [
          {
            id: 'log-1',
            timestamp: '2026-12-03T06:01:00Z',
            level: 'info',
            stage: 'harbor_evaluation',
            run_id: '20261203T060000-live',
            candidate_id: 'tf-acc-1',
            message: 'Harbor Oracle=1.0 NOP=0.0 <script>window.__studioXss=true</script>',
          },
        ],
      },
    }),
  );
  await page.route('**/api/tasks/*/artifacts', (route) =>
    route.fulfill({
      json: {
        available: true,
        candidate_id: 'tf-acc-1',
        visibility_restricted: false,
        instruction_md: '# Task Instruction\nVerify deterministic option formatting.',
        permitted_test_preview: 'def test_option():\n    assert True\n',
        permitted_patch_preview: '--- a/src/click/core.py\n+++ b/src/click/core.py\n@@ -1 +1 @@\n+pass\n',
        checksums: { artifact_sha256: 'a'.repeat(64) },
      },
    }),
  );

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/');
  await expect(page.locator('#page-title')).toHaveText('Workspace overview');
  await expect(page.locator('#nav-candidate-count')).toHaveText('2');

  // Verify no XSS execution
  expect(await page.evaluate(() => (window as unknown as { __studioXss?: boolean }).__studioXss)).toBeUndefined();

  // Navigate across core Studio views
  for (const [view, title] of [
    ['pipeline', 'Pipeline Studio'],
    ['repository', 'Repository explorer'],
    ['candidates', 'Feature candidates'],
    ['gates', 'Quality gates'],
    ['mutations', 'Mutation testing'],
    ['harbor', 'Harbor evaluations'],
    ['console', 'Execution console'],
    ['provenance', 'Reproducibility & provenance'],
    ['local-ai', 'Local AI'],
  ] as const) {
    await page.locator(`a[data-view="${view}"]`).click();
    await expect(page.locator('#page-title')).toHaveText(title);
  }

  // Test Task Explorer -> Artifact Inspector + XSS check
  await page.locator('a[data-view="candidates"]').click();
  await page.getByRole('button', { name: 'Accepted click option feature' }).click();
  await expect(page.locator('#candidate-dialog')).toBeVisible();
  await page.getByRole('tab', { name: /Artifact Inspector/i }).click();
  await expect(page.getByText('instruction.md')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#candidate-dialog')).toBeHidden();

  // Keyboard command palette (Ctrl+K)
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();

  // Automated WCAG 2.2 AA axe-core scan on Dark and Light Overview
  await page.locator('a[data-view="overview"]').click();
  const darkAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(darkAxe.violations).toEqual([]);

  await page.getByRole('button', { name: /Switch to light theme/i }).click();
  await expect(page.locator('html')).toHaveClass(/light/);
  const lightAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(lightAxe.violations).toEqual([]);

  await page.getByRole('button', { name: /Switch to dark theme/i }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);

  // Tablet (768px) and Mobile (375px) horizontal overflow check
  for (const width of [768, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);
  }

  // Verify zero console/page errors and zero XSS execution
  expect(await page.evaluate(() => (window as unknown as { __studioXss?: boolean }).__studioXss)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('backend unavailable error state renders cleanly without demo fallback', async ({ page }) => {
  await page.route('**/api/state', (route) => route.abort('connectionrefused'));
  await page.route('**/api/local-ai', (route) => route.abort('connectionrefused'));
  await page.route('**/api/repository', (route) => route.abort('connectionrefused'));

  await page.goto('/');
  await expect(page.locator('#connection-banner')).toBeVisible();
  await expect(page.getByText('Waiting for your local workspace')).toBeVisible();
});
