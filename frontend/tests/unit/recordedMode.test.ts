import { afterEach, expect, test, vi } from 'vitest';
import { derivePipelineStages } from '../../src/api/fixtures';
import type { WorkspaceState } from '../../src/api/types';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

test('cancelled discovery with no candidates never displays completion', () => {
  const state = {project: {baseline:'a'.repeat(40)}, candidates: [], runs: [{
    run_id:'cancelled-run', status:'cancelled', requested:1, accepted:0,
    mock:false, dry_run:false, duration_seconds:1, candidate_count:null,
  }]} as unknown as WorkspaceState;
  const stages = derivePipelineStages(state, null);
  expect(stages.find(s=>s.id==='candidate_discovery')?.status).toBe('cancelled');
  expect(stages.find(s=>s.id==='repository_analysis')?.status).not.toBe('completed');
});

test('recorded mode blocks execution and private artifact requests before any network call', async () => {
  vi.stubEnv('VITE_RECORDED_MODE', 'true');
  vi.resetModules();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const client = await import('../../src/api/client');
  await expect(client.cancelGenerationRun('not-a-real-token', 'run')).rejects.toMatchObject({ code: 'recorded_mode' });
  await expect(client.testLocalAIConnection('not-a-real-token')).rejects.toMatchObject({ code: 'recorded_mode' });
  await expect(client.getTaskArtifacts('candidate')).resolves.toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('recorded mode rejects a live payload instead of labeling it recorded', async () => {
  vi.stubEnv('VITE_RECORDED_MODE', 'true');
  vi.resetModules();
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({project: {}, candidates: [], runs: [], _source: 'live'})));
  vi.stubGlobal('fetch', fetch);
  const { getWorkspaceState } = await import('../../src/api/client');
  await expect(getWorkspaceState()).rejects.toMatchObject({ code: 'invalid_schema' });
  expect(fetch.mock.calls[0]?.[0]).toBe('/recorded-evidence.json');
});
