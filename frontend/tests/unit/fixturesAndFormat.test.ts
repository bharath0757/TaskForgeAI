import { describe, expect, it } from 'vitest';
import {
  createDemoWorkspaceState,
  deriveLogsFromState,
  derivePipelineStages,
  deriveRepositoryFromState,
} from '../../src/api/fixtures';
import { formatBytes, formatDuration, formatPercent, shortSha } from '../../src/lib/format';
import type { WorkspaceState } from '../../src/api/types';

describe('format utilities', () => {
  it('formats durations, bytes, percentages, and SHAs safely', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(0.42)).toBe('420ms');
    expect(formatDuration(12.34)).toBe('12.3s');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.0 GiB');
    expect(formatPercent(null)).toBe('Unavailable');
    expect(formatPercent(0.75)).toBe('75%');
    expect(shortSha('')).toBe('Not configured');
    expect(shortSha('b2e30a175449cfda909ee4fbf4a29a6a071cad53')).toBe('b2e30a175449');
  });
});

describe('pipeline and log derivation', () => {
  it('keeps missing or empty states strictly pending (never fabricated as completed)', () => {
    const emptyState: WorkspaceState = {
      project: {
        name: 'TaskForge AI',
        team: 'GB Solutions',
        leader: 'G Bharath',
        repository_url: 'https://github.com/pallets/click.git',
        baseline: '',
        baseline_status: 'provisional',
        provider: 'ollama',
        model: 'qwen2.5-coder:7b',
      },
      environment: { ready: false, checks: {} },
      runs: [],
      candidates: [],
      summary: {
        runs: 0,
        candidates: 0,
        accepted: 0,
        rejected: 0,
        active: 0,
        mutation_total: 0,
        mutation_killed: 0,
      },
      warnings: [],
    };

    const stages = derivePipelineStages(emptyState, null);
    expect(stages).toHaveLength(10);
    expect(stages.every((s) => s.status === 'pending')).toBe(true);
    expect(stages.some((s) => s.id === 'test_generation')).toBe(true);
    expect(stages.some((s) => s.id === 'patch_generation')).toBe(true);
  });

  it('distinguishes blocked infrastructure errors from rejected behavioral failures', () => {
    const demo = createDemoWorkspaceState();
    const rejected = demo.candidates.find((c) => c.status === 'rejected')!;
    const blocked = demo.candidates.find((c) => c.status === 'blocked')!;

    const rejectedStages = derivePipelineStages(demo, rejected);
    expect(rejectedStages.find((s) => s.id === 'mutation_testing')?.status).toBe('rejected');
    expect(rejectedStages.find((s) => s.id === 'final_export')?.status).toBe('rejected');

    const blockedStages = derivePipelineStages(demo, blocked);
    expect(blockedStages.find((s) => s.id === 'deterministic_validation')?.status).toBe('blocked');
    expect(blockedStages.find((s) => s.id === 'final_export')?.status).toBe('blocked');
  });

  it('derives repository families and structured logs from real state', () => {
    const demo = createDemoWorkspaceState();
    const repo = deriveRepositoryFromState(demo);
    expect(repo.feature_families.length).toBeGreaterThan(0);
    const logs = deriveLogsFromState(demo);
    expect(logs.some((l) => l.level === 'error')).toBe(true);
  });
});
