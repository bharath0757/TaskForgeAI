import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('embedded build served by Python taskforge.server passes strict CSP and Local AI CSRF save', async ({
  browser,
}) => {
  const workDir = mkdtempSync(join(tmpdir(), 'taskforge-csp-'));
  const repoRoot = resolve(process.cwd(), '..');
  const pythonScript = `
import json, sys
from pathlib import Path
from taskforge.config import Config
from taskforge.server import make_server

def probe(_):
    return {"ready": False, "checks": {"python": {"ok": True, "version": "3.13"}}}

def local_probe(cfg):
    models = [{"name": "qwen2.5-coder:7b", "size_bytes": 1024, "digest": "test-7b", "details": {"parameter_size": "7B"}},
              {"name": "qwen2.5-coder:14b", "size_bytes": 2048, "digest": "test-14b", "details": {"parameter_size": "14B"}}]
    return {"backend": "ollama", "endpoint": cfg.ollama.endpoint, "reachable": True, "ready": True,
            "version": "test", "selected_model": {"name": cfg.model, "installed": True, "loaded": False, "size_bytes": 1024, "digest": "test-7b", "details": {}},
            "installed_models": models, "active_models": [], "hardware": {"detected": False, "gpus": [], "recommendation": "Test"},
            "errors": [], "checked_at": "2026-12-03T00:00:00Z"}

srv = make_server(Config(output=sys.argv[1]), 0, probe, local_probe=local_probe)
print(f"PORT={srv.server_port}", flush=True)
srv.serve_forever()
`;

  const proc = spawn('py', ['-3.13', '-c', pythonScript, workDir], {
    cwd: repoRoot,
    env: { ...process.env, PYTHONPATH: join(repoRoot, 'src') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const port = await new Promise<number>((res, rej) => {
      const timeout = setTimeout(() => rej(new Error('Python server failed to start in time')), 10000);
      proc.stdout.on('data', (chunk: Buffer) => {
        const match = chunk.toString().match(/PORT=(\d+)/);
        if (match?.[1]) {
          clearTimeout(timeout);
          res(Number(match[1]));
        }
      });
      proc.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        if (text.trim()) {
          clearTimeout(timeout);
          rej(new Error(text));
        }
      });
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await expect(page.locator('#workspace-content')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('heading', { name: 'Your first run starts here' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No candidates evaluated yet' })).toBeVisible();

    // Navigate to Local AI and persist model change with CSRF header
    await page.locator('a[data-view="local-ai"]').click();
    await expect(page.getByText('Ready for inference', { exact: true })).toBeVisible();
    await page.getByLabel('Model for next run', { exact: true }).selectOption('qwen2.5-coder:14b');
    const saveResponsePromise = page.waitForResponse((r) => r.url().endsWith('/api/local-ai/settings'));
    await page.getByRole('button', { name: 'Save for next run', exact: true }).click();
    const saveResponse = await saveResponsePromise;
    expect(saveResponse.status()).toBe(200);
    expect(errors).toEqual([]);
    await context.close();
  } finally {
    proc.kill();
    rmSync(workDir, { recursive: true, force: true });
  }
});
