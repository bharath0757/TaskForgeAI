import { render, screen } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { CodeViewer } from '../../src/components/ui/CodeViewer';
import { HarborView } from '../../src/features/harbor/HarborView';
import { LocalAIView } from '../../src/features/local-ai/LocalAIView';
import { ValidationLabView } from '../../src/features/validation/ValidationLabView';
import { StudioProvider } from '../../src/state/StudioContext';
import type { LocalAIResponse, WorkspaceState } from '../../src/api/types';

function makeEmptyState(): WorkspaceState {
  return {
    project: {
      name: 'TaskForge AI',
      team: 'GB Solutions',
      leader: 'G Bharath',
      repository_url: 'https://github.com/pallets/click.git',
      baseline: 'b2e30a175449cfda909ee4fbf4a29a6a071cad53',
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
}

function makeOfflineLocalAI(reachable: boolean, installed: boolean): LocalAIResponse {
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
      reachable,
      ready: reachable && installed,
      version: reachable ? '0.6.0' : null,
      selected_model: {
        name: 'qwen2.5-coder:7b',
        installed,
        loaded: false,
      },
      installed_models: installed ? [{ name: 'qwen2.5-coder:7b', size_bytes: 1024 }] : [],
      active_models: [],
      hardware: {
        detected: false,
        ram_total_bytes: null,
        ram_available_bytes: null,
        gpus: [],
        recommendation: null,
      },
      errors: [],
      checked_at: '2026-12-03T06:00:00Z',
    },
    checking: false,
    csrf_token: 'test-csrf',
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TaskForge Studio components', () => {
  it('never silently falls back to demo data when backend is unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Connection refused'));
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { unmount } = render(<App client={client} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Connection refused');
    expect(screen.getByText('Waiting for your local workspace')).toBeInTheDocument();
    expect(screen.queryByText(/DEMO \/ MOCK PREVIEW ACTIVE/i)).not.toBeInTheDocument();
    unmount();
    client.clear();
  });

  it('renders untrusted XSS payloads safely as inert text in CodeViewer', () => {
    const xss = '<script>window.__xssFired = true;</script><img src=x onerror=alert(1)>';
    const { container } = render(<CodeViewer title="artifact.diff" content={xss} diffMode />);
    expect(container.querySelectorAll('script')).toHaveLength(0);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(screen.getByText(xss)).toBeInTheDocument();
    expect((window as unknown as { __xssFired?: boolean }).__xssFired).toBeUndefined();
  });

  it('separates infrastructure errors from behavioral failures in Validation Lab', () => {
    const state = makeEmptyState();
    state.candidates = [
      {
        id: 'tf-infra-1',
        run_id: 'r1',
        attempt: 'tf-infra-1-attempt-0',
        title: 'Blocked candidate',
        family: 'src/click/core.py',
        score: 0.7,
        rationale: 'Blocked by Docker absence',
        status: 'blocked',
        mock: false,
        baseline: state.project.baseline,
        artifact_hash: 'a'.repeat(64),
        mutation_total: 0,
        mutation_killed: 0,
        mutation_score: null,
        oracle_reward: null,
        nop_reward: null,
        gates: [
          {
            name: 'G03',
            status: 'infrastructure_error',
            expected: 'all tests pass',
            actual: 'validation stopped',
            reason: 'Docker engine unavailable',
          },
          {
            name: 'G04',
            status: 'not_run',
            expected: 'behavioral failure',
            actual: '',
            reason: null,
          },
        ],
      },
    ];

    render(
      <StudioProvider>
        <ValidationLabView state={state} />
      </StudioProvider>,
    );

    expect(screen.getByText('Infrastructure error')).toBeInTheDocument();
    expect(screen.getByText('Docker engine unavailable')).toBeInTheDocument();
  });

  it('keeps Harbor target rewards distinct from observed trial results when empty', () => {
    const state = makeEmptyState();
    render(
      <StudioProvider>
        <HarborView state={state} />
      </StudioProvider>,
    );

    expect(screen.getByText('No completed Harbor evaluations yet')).toBeInTheDocument();
    expect(screen.getAllByText('required target reward · not an observed result')).toHaveLength(2);
  });

  it('handles Ollama offline and missing-model states honestly', () => {
    const { rerender } = render(
      <LocalAIView
        localAI={makeOfflineLocalAI(false, false)}
        localAIError={null}
        onSave={vi.fn()}
        onTest={vi.fn()}
        saving={false}
        testing={false}
      />,
    );
    expect(screen.getByText('Ollama is not connected')).toBeInTheDocument();
    expect(screen.getByText('Model inventory unavailable')).toBeInTheDocument();

    rerender(
      <LocalAIView
        localAI={makeOfflineLocalAI(true, false)}
        localAIError={null}
        onSave={vi.fn()}
        onTest={vi.fn()}
        saving={false}
        testing={false}
      />,
    );
    expect(screen.getByText('The configured model is not installed')).toBeInTheDocument();
    expect(screen.getByText('No local models found')).toBeInTheDocument();
  });
});
