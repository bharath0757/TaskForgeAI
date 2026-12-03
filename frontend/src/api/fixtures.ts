import type {
  CandidateRecord,
  ExecutionLogEntry,
  LocalAIResponse,
  PipelineStageId,
  PipelineStageState,
  PipelineStageStatus,
  RepositoryIndexData,
  TaskArtifactData,
  WorkspaceState,
} from './types';
import { STAGE_METADATA } from '../lib/gates';

export const DEMO_ENABLED_AT_BUILD = import.meta.env.VITE_DISABLE_DEMO !== 'true';

/**
 * Explicitly synthetic Demo/Mock fixture — NEVER returned automatically in live mode.
 * Only used when the operator explicitly switches into Demo Preview mode.
 */
export function createDemoWorkspaceState(): WorkspaceState {
  const baseline = 'b2e30a175449cfda909ee4fbf4a29a6a071cad53';
  const candidates: CandidateRecord[] = [
    {
      id: 'tf-demo-8a3f1c',
      run_id: 'demo-20261203T101500',
      attempt: 'tf-demo-8a3f1c-attempt-0',
      title: 'DEMO: Support deterministic JSON error formatting on ClickException',
      family: 'src/click/exceptions.py',
      score: 0.86,
      rationale: 'DEMO FIXTURE: Illustrates an accepted pipeline flow for UI preview only.',
      status: 'accepted',
      mock: true,
      baseline,
      artifact_hash: '3c91f4d0e7b18a62d1c43b8c9a92f01809f743b2c66d8e4b52a7d9f01e1c4a12',
      mutation_total: 3,
      mutation_killed: 3,
      mutation_score: 1.0,
      oracle_reward: 1.0,
      nop_reward: 0.0,
      created_at: '2026-12-03T04:45:12Z',
      duration_seconds: 94.2,
      harbor_trial_status: 'completed',
      harbor_duration_seconds: 38.4,
      gates: [
        { name: 'G01', status: 'pass', expected: 'valid typed artifacts', actual: 'schema satisfied', reason: null, duration: 0.2 },
        { name: 'G02', status: 'pass', expected: 'reviewed novel live task', actual: 'Review pass (demo)', reason: 'Demo preview fixture only', duration: 1.1 },
        { name: 'G03', status: 'pass', expected: 'all tests pass', actual: 'tests=482, failures=0, errors=0, skipped=0', reason: null, duration: 11.4 },
        { name: 'G04', status: 'pass', expected: 'behavioral failure', actual: 'tests=4, failures=4, errors=0, skipped=0', reason: null, duration: 2.1 },
        { name: 'G05', status: 'pass', expected: 'applicable valid Python patch', actual: 'applied cleanly', reason: null, duration: 0.4 },
        { name: 'G06', status: 'pass', expected: 'all tests pass', actual: 'tests=4, failures=0, errors=0, skipped=0', reason: null, duration: 2.0 },
        { name: 'G07', status: 'pass', expected: 'all tests pass', actual: 'tests=482, failures=0, errors=0, skipped=0', reason: null, duration: 11.6 },
        { name: 'G08', status: 'pass', expected: 'all valid behavioral mutants detected', actual: '3/3', reason: null, duration: 14.8 },
        { name: 'G09', status: 'pass', expected: 'all requirements mapped to asserting tests', actual: 'traceability checked', reason: null, duration: 0.1 },
        { name: 'G10', status: 'pass', expected: 'security and leakage review', actual: 'Review pass (demo)', reason: null, duration: 0.9 },
        { name: 'G11', status: 'pass', expected: 'repeatable clean executions', actual: '2 clean repetitions', reason: null, duration: 11.2 },
        { name: 'G12', status: 'pass', expected: 'Oracle=1.0 and NOP=0.0', actual: 'Oracle=1.0, NOP=0.0', reason: null, duration: 38.4 },
      ],
    },
    {
      id: 'tf-demo-4b92e1',
      run_id: 'demo-20261203T101500',
      attempt: 'tf-demo-4b92e1-attempt-1',
      title: 'DEMO: Add case-insensitive prefix matching to Choice option type',
      family: 'src/click/types.py',
      score: 0.74,
      rationale: 'DEMO FIXTURE: Illustrates surviving mutant rejection at Gate G08.',
      status: 'rejected',
      mock: true,
      baseline,
      artifact_hash: '89f1b2c0d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901',
      mutation_total: 2,
      mutation_killed: 1,
      mutation_score: 0.5,
      oracle_reward: null,
      nop_reward: null,
      created_at: '2026-12-03T04:48:30Z',
      duration_seconds: 41.7,
      gates: [
        { name: 'G01', status: 'pass', expected: 'valid typed artifacts', actual: 'schema satisfied', reason: null, duration: 0.2 },
        { name: 'G02', status: 'pass', expected: 'reviewed novel live task', actual: 'Review pass (demo)', reason: null, duration: 1.0 },
        { name: 'G03', status: 'pass', expected: 'all tests pass', actual: 'tests=482, failures=0, errors=0, skipped=0', reason: null, duration: 11.2 },
        { name: 'G04', status: 'pass', expected: 'behavioral failure', actual: 'tests=3, failures=3, errors=0, skipped=0', reason: null, duration: 1.9 },
        { name: 'G05', status: 'pass', expected: 'applicable valid Python patch', actual: 'applied cleanly', reason: null, duration: 0.3 },
        { name: 'G06', status: 'pass', expected: 'all tests pass', actual: 'tests=3, failures=0, errors=0, skipped=0', reason: null, duration: 1.8 },
        { name: 'G07', status: 'pass', expected: 'all tests pass', actual: 'tests=482, failures=0, errors=0, skipped=0', reason: null, duration: 11.5 },
        { name: 'G08', status: 'fail', expected: 'all valid behavioral mutants detected', actual: '1/2 killed', reason: 'Mutant missing_case_fold survived feature assertions', duration: 13.8 },
        { name: 'G09', status: 'pass', expected: 'all requirements mapped', actual: 'traceability checked', reason: null, duration: 0.1 },
        { name: 'G10', status: 'pass', expected: 'security and leakage review', actual: 'Review pass (demo)', reason: null, duration: 0.8 },
        { name: 'G11', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G12', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
      ],
    },
    {
      id: 'tf-demo-7e10d9',
      run_id: 'demo-20261203T101500',
      attempt: 'tf-demo-7e10d9-attempt-0',
      title: 'DEMO: Environment-variable prefix fallback for OptionGroup',
      family: 'src/click/core.py',
      score: 0.61,
      rationale: 'DEMO FIXTURE: Illustrates Docker infrastructure error vs behavioral failure.',
      status: 'blocked',
      mock: true,
      baseline,
      artifact_hash: 'aa22bb33cc44dd55ee66ff77889900112233445566778899aabbccddeeff0011',
      mutation_total: 0,
      mutation_killed: 0,
      mutation_score: null,
      oracle_reward: null,
      nop_reward: null,
      created_at: '2026-12-03T04:50:11Z',
      duration_seconds: 6.4,
      gates: [
        { name: 'G01', status: 'pass', expected: 'valid typed artifacts', actual: 'schema satisfied', reason: null, duration: 0.2 },
        { name: 'G02', status: 'pass', expected: 'reviewed novel live task', actual: 'Review pass (demo)', reason: null, duration: 0.9 },
        { name: 'G03', status: 'infrastructure_error', expected: 'all tests pass', actual: 'validation stopped', reason: 'Docker Linux engine unavailable in demo environment', duration: 5.1 },
        { name: 'G04', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G05', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G06', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G07', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G08', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G09', status: 'pass', expected: 'all requirements mapped', actual: 'traceability checked', reason: null, duration: 0.1 },
        { name: 'G10', status: 'pass', expected: 'security and leakage review', actual: 'Review pass (demo)', reason: null, duration: 0.8 },
        { name: 'G11', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
        { name: 'G12', status: 'not_run', expected: '', actual: '', reason: null, duration: 0 },
      ],
    },
  ];

  return {
    _source: 'demo',
    project: {
      name: 'TaskForge AI',
      team: 'GB Solutions',
      leader: 'G Bharath',
      repository_url: 'https://github.com/pallets/click.git',
      baseline,
      baseline_status: 'provisional',
      provider: 'ollama (DEMO)',
      model: 'qwen2.5-coder:7b',
      harbor_version: '0.25.0',
    },
    environment: {
      ready: false,
      checking: false,
      checks: {
        python: { ok: true, version: '3.13.7 (demo)' },
        baseline: { ok: true, status: 'provisional' },
        provider: { ok: false, mode: 'demo-fixture', detail: 'Demo preview mode active' },
        docker: { ok: false, detail: 'Demo fixture — engine not probed' },
        harbor: { ok: false, detail: 'Demo fixture — Harbor 0.25.0 required' },
      },
    },
    runs: [
      {
        run_id: 'demo-20261203T101500',
        status: 'shortfall',
        requested: 3,
        accepted: 1,
        mock: true,
        dry_run: false,
        duration_seconds: 142.3,
        candidate_count: 3,
        started_at: '2026-12-03T04:45:00Z',
      },
    ],
    candidates,
    summary: {
      runs: 1,
      candidates: candidates.length,
      accepted: 1,
      rejected: 2,
      active: 0,
      mutation_total: 5,
      mutation_killed: 4,
    },
    warnings: ['DEMO / MOCK MODE ACTIVE: Displaying synthetic preview fixture, not real benchmark evidence.'],
  };
}

export function createDemoLocalAI(): LocalAIResponse {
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
        temperature: 0.0,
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
      reachable: false,
      ready: false,
      version: null,
      selected_model: {
        name: 'qwen2.5-coder:7b',
        installed: false,
        loaded: false,
        size_bytes: null,
        digest: null,
        details: {},
      },
      installed_models: [],
      active_models: [],
      hardware: {
        detected: false,
        ram_total_bytes: null,
        ram_available_bytes: null,
        gpus: [],
        recommendation: 'DEMO MODE: Hardware telemetry is unavailable without live server connection.',
      },
      errors: [{ code: 'demo_mode', message: 'DEMO MODE: Connect to TaskForge local server for actual Ollama checks.' }],
      checked_at: null,
    },
    checking: false,
    csrf_token: 'demo-readonly-token',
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
      scope: 'demo',
      session_id: null,
    },
  };
}

export function createDemoArtifactData(candidate: CandidateRecord): TaskArtifactData {
  return {
    available: true,
    candidate_id: candidate.id,
    visibility_restricted: false,
    restriction_note: 'DEMO FIXTURE: Public specification, provenance, and permitted preview excerpts.',
    instruction_md: `# ${candidate.title}\n\nImplement the requested Click public behavior cleanly and preserve all existing CLI semantics.\n\n## Acceptance Criteria\n- AC-1: Public API exposes deterministic expected behavior\n- AC-2: Edge cases raise documented Click errors without breaking existing options\n`,
    specification: {
      title: candidate.title,
      problem: candidate.rationale,
      current_behavior: 'Baseline Click commit does not implement this behavior.',
      required_behavior: 'Implement backward-compatible behavior matching AC-1 and AC-2.',
      public_api: `${candidate.family} public symbols`,
      scope: [candidate.family],
      non_goals: ['Breaking existing Click CLI compatibility', 'Adding third-party runtime dependencies'],
      criteria: [
        { id: 'AC-1', behavior: 'Default behavior maintains full backward compatibility.' },
        { id: 'AC-2', behavior: 'Opt-in feature flag enables documented structured behavior.' },
      ],
      edge_cases: ['Empty input strings', 'Non-TTY stderr output'],
      error_behavior: 'Raise ClickException cleanly on invalid arguments.',
      compatibility: 'Python 3.10+ and Click 8.x test suite compatible.',
      complexity: 'Localized single-module change',
    },
    traceability: {
      'AC-1': ['test_default_behavior_preserved'],
      'AC-2': ['test_opt_in_feature_behavior', 'test_edge_cases'],
    },
    provenance: {
      baseline: candidate.baseline ?? 'Not recorded',
      artifact_hash: candidate.artifact_hash,
      package_hash: candidate.status === 'accepted' ? '7e21d9f0a4b6c8e0123456789abcdef0123456789abcdef0123456789abcdef0' : null,
      image_id: candidate.status === 'accepted' ? 'sha256:9f8e7d6c5b4a392817161514131211109f8e7d6c5b4a39281716151413121110' : null,
      provider: candidate.mock ? 'mock (demo)' : 'ollama',
      model: 'qwen2.5-coder:7b',
      prompt_version: 'taskforge-1',
    },
    harbor_metadata: {
      schema_version: '1.4',
      oracle_reward: candidate.oracle_reward,
      nop_reward: candidate.nop_reward,
    },
    permitted_test_preview:
      '# DEMO PREVIEW (Permitted post-evaluation excerpt)\nimport click\n\ndef test_default_behavior_preserved():\n    assert hasattr(click, "ClickException")\n',
    permitted_patch_preview:
      `--- a/${candidate.family}\n+++ b/${candidate.family}\n@@ -10,3 +10,6 @@\n+# Demo preview diff excerpt\n`,
    checksums: {
      artifact_sha256: candidate.artifact_hash ?? 'unavailable',
    },
  };
}

/**
 * Derive honest 10-stage Pipeline Studio states from real `/api/state` run + candidate evidence.
 * Missing or unexecuted stages remain `pending` / `skipped` — never fabricated as `completed`.
 */
export function derivePipelineStages(
  state: WorkspaceState | null,
  selectedCandidate: CandidateRecord | null,
): PipelineStageState[] {
  const hasRuns = (state?.runs.length ?? 0) > 0;
  const activeRun = state?.runs.find((r) => r.status === 'running') ?? state?.runs[0] ?? null;
  const candidate = selectedCandidate ?? state?.candidates[0] ?? null;
  const gates = candidate?.gates ?? [];
  const gateMap = new Map(gates.map((g) => [g.name, g]));

  const g01 = gateMap.get('G01');
  const g02 = gateMap.get('G02');
  const g05 = gateMap.get('G05');
  const g08 = gateMap.get('G08');
  const g09 = gateMap.get('G09');
  const g11 = gateMap.get('G11');
  const g12 = gateMap.get('G12');

  const execGates = ['G03', 'G04', 'G05', 'G06', 'G07', 'G09', 'G10', 'G11']
    .map((id) => gateMap.get(id))
    .filter((g): g is NonNullable<typeof g> => Boolean(g));

  const mapGateStatus = (status: string | undefined): PipelineStageStatus => {
    if (!status || status === 'not_run') return 'pending';
    if (status === 'pass') return 'completed';
    if (status === 'fail') return 'rejected';
    if (status === 'infrastructure_error') return 'blocked';
    if (status === 'skipped') return 'skipped';
    return 'pending';
  };

  const repairMatch = candidate?.attempt.match(/-attempt-(\d+)$/);
  const repairAttempts = repairMatch?.[1] ? Number(repairMatch[1]) : 0;

  return STAGE_METADATA.map((meta) => {
    let status: PipelineStageStatus = 'pending';
    let durationSeconds: number | null = null;
    let errorDetail: string | null = null;
    const logs: string[] = [];
    const artifactMetadata: Record<string, string | number | boolean | null> = {};

    const id: PipelineStageId = meta.id;

    if (!state || (!hasRuns && !candidate)) {
      return {
        ...meta,
        status: 'pending',
        durationSeconds: null,
        repairAttempts: 0,
        artifactMetadata,
        logs: ['No execution recorded yet. Start a run to observe stage evidence.'],
        errorDetail: null,
      };
    }

    switch (id) {
      case 'repository_analysis': {
        status = typeof activeRun?.candidate_count === 'number' || state.candidates.length > 0 ? 'completed' : 'pending';
        artifactMetadata.baseline = state.project.baseline || 'Unconfigured';
        artifactMetadata.baseline_status = state.project.baseline_status;
        logs.push(`Pinned repository: ${state.project.repository_url || 'Not configured'}`);
        break;
      }
      case 'candidate_discovery': {
        const count = activeRun?.candidate_count ?? state.candidates.length;
        status = count > 0 || typeof activeRun?.candidate_count === 'number'
          ? 'completed'
          : activeRun?.status === 'running'
            ? 'running'
            : activeRun?.status === 'cancelled'
              ? 'cancelled'
              : activeRun?.status === 'error' || activeRun?.status === 'blocked'
                ? 'blocked'
                : 'pending';
        artifactMetadata.discovered = count;
        logs.push(`Discovered candidates: ${count}`);
        break;
      }
      case 'candidate_ranking': {
        const count = state.candidates.length;
        status = count > 0 ? 'completed' : activeRun?.dry_run ? 'skipped' : 'pending';
        if (candidate?.score !== null && candidate?.score !== undefined) {
          artifactMetadata.top_score = Number(candidate.score.toFixed(3));
        }
        if (candidate?.family) artifactMetadata.family = candidate.family;
        break;
      }
      case 'specification_generation': {
        if (candidate) {
          status = g01 ? mapGateStatus(g01.status) : activeRun?.status === 'running' ? 'running' : 'pending';
          durationSeconds = g01?.duration ?? null;
          artifactMetadata.candidate_id = candidate.id;
          artifactMetadata.mock = candidate.mock;
          if (g01?.reason) errorDetail = g01.reason;
        }
        break;
      }
      case 'test_generation': {
        if (candidate) {
          status = g09 ? mapGateStatus(g09.status) : g01?.status === 'pass' ? 'completed' : 'pending';
          durationSeconds = g09?.duration ?? null;
          artifactMetadata.isolated_context = true;
          artifactMetadata.sees_reference_patch = false;
          logs.push('Test generation receives specification + repository context only (never reference patch).');
          if (g09?.actual) logs.push(`G09: ${g09.actual}`);
        }
        break;
      }
      case 'patch_generation': {
        if (candidate) {
          status = g05 ? mapGateStatus(g05.status) : g01?.status === 'pass' ? 'completed' : 'pending';
          durationSeconds = g05?.duration ?? null;
          artifactMetadata.isolated_context = true;
          artifactMetadata.sees_feature_tests = false;
          logs.push('Reference patch generation receives specification + repository context only (never tests).');
          if (g05?.actual) logs.push(`G05: ${g05.actual}`);
        }
        break;
      }
      case 'deterministic_validation': {
        if (candidate && execGates.length > 0) {
          const anyInfra = execGates.find((g) => g.status === 'infrastructure_error');
          const anyFail = execGates.find((g) => g.status === 'fail');
          const anyPending = execGates.some((g) => g.status === 'not_run');
          if (anyInfra) {
            status = 'blocked';
            errorDetail = anyInfra.reason ?? `${anyInfra.name}: infrastructure error`;
          } else if (anyFail) {
            status = 'rejected';
            errorDetail = anyFail.reason ?? `${anyFail.name}: behavioral failure`;
          } else if (anyPending) {
            status = activeRun?.status === 'running' ? 'running' : 'pending';
          } else {
            status = 'completed';
          }
          durationSeconds = execGates.reduce((acc, g) => acc + (g.duration ?? 0), 0);
          for (const g of execGates) {
            logs.push(`${g.name}: ${g.status}${g.actual ? ` (${g.actual})` : ''}`);
          }
          if (g02?.status === 'fail') {
            status = 'rejected';
            errorDetail = g02.reason ?? 'Novelty or live-generation gate failed (G02)';
          }
          if (g11?.actual) artifactMetadata.repeatability = g11.actual;
        }
        break;
      }
      case 'mutation_testing': {
        if (candidate) {
          status = mapGateStatus(g08?.status);
          durationSeconds = g08?.duration ?? null;
          artifactMetadata.mutants_total = candidate.mutation_total;
          artifactMetadata.mutants_killed = candidate.mutation_killed;
          if (g08?.reason) errorDetail = g08.reason;
          logs.push(
            candidate.mutation_total > 0
              ? `Killed ${candidate.mutation_killed} / ${candidate.mutation_total} valid behavioral mutants.`
              : 'No mutation runs recorded for this attempt.',
          );
        }
        break;
      }
      case 'harbor_evaluation': {
        if (candidate) {
          status = mapGateStatus(g12?.status);
          durationSeconds = g12?.duration ?? candidate.harbor_duration_seconds ?? null;
          artifactMetadata.harbor_version = state.project.harbor_version ?? '0.25.0';
          artifactMetadata.oracle_reward = candidate.oracle_reward;
          artifactMetadata.nop_reward = candidate.nop_reward;
          if (g12?.reason) errorDetail = g12.reason;
          if (g12?.actual) logs.push(g12.actual);
        }
        break;
      }
      case 'final_export': {
        if (candidate) {
          if (candidate.status === 'accepted') {
            status = 'completed';
            artifactMetadata.artifact_hash = candidate.artifact_hash;
            logs.push('Package digest verified; task promoted atomically to accepted-task/.');
          } else if (candidate.status === 'rejected') {
            status = 'rejected';
            errorDetail = 'Task did not satisfy all 12 mandatory gates; export denied.';
          } else if (candidate.status === 'blocked') {
            status = 'blocked';
            errorDetail = 'Validation blocked by infrastructure error; export denied.';
          } else {
            status = 'pending';
          }
        }
        break;
      }
    }

    return {
      ...meta,
      status,
      durationSeconds,
      repairAttempts,
      artifactMetadata,
      logs,
      errorDetail,
    };
  });
}

export function deriveRepositoryFromState(state: WorkspaceState | null): RepositoryIndexData {
  const project = state?.project;
  const candidates = state?.candidates ?? [];
  const familyStats = new Map<string, { count: number; accepted: number }>();
  const evidenceRefs: RepositoryIndexData['evidence_references'] = [];
  const filesSet = new Set<string>();

  for (const c of candidates) {
    const fam = c.family || 'Uncategorized';
    const current = familyStats.get(fam) ?? { count: 0, accepted: 0 };
    current.count += 1;
    if (c.status === 'accepted') current.accepted += 1;
    familyStats.set(fam, current);
    if (fam.endsWith('.py')) filesSet.add(fam);
    evidenceRefs.push({
      candidate_id: c.id,
      title: c.title,
      files: fam.endsWith('.py') ? [fam] : [],
    });
  }

  return {
    available: Boolean(project),
    repository_url: project?.repository_url ?? 'https://github.com/pallets/click.git',
    baseline: project?.baseline ?? '',
    baseline_status: project?.baseline_status ?? 'provisional',
    files: Array.from(filesSet).sort(),
    modules: Array.from(filesSet).sort(),
    documents: [],
    tests: [],
    symbols: [],
    testing_conventions: [
      'pytest with observable behavior assertions',
      'click.testing.CliRunner for CLI invocation verification',
      'No pytest.skip / pytest.xfail markers permitted',
    ],
    feature_families: Array.from(familyStats.entries()).map(([family, stats]) => ({
      family,
      ...stats,
    })),
    evidence_references: evidenceRefs,
  };
}

export function deriveLogsFromState(state: WorkspaceState | null): ExecutionLogEntry[] {
  if (!state) return [];
  const entries: ExecutionLogEntry[] = [];

  for (const warning of state.warnings) {
    const msg = typeof warning === 'string' ? warning : warning.message ?? 'Workspace warning';
    entries.push({
      id: `warn-${entries.length}`,
      timestamp: state.recording?.exported_at ?? new Date().toISOString(),
      level: 'warn',
      stage: 'system',
      message: msg,
    });
  }

  for (const run of state.runs) {
    entries.push({
      id: `run-${run.run_id}`,
      timestamp: run.finished_at ?? run.started_at ?? state.recording?.exported_at ?? new Date().toISOString(),
      level: run.status === 'error' ? 'error' : run.status === 'shortfall' ? 'warn' : 'info',
      stage: 'candidate_discovery',
      run_id: run.run_id,
      message: `Run ${run.run_id} status=${run.status} accepted=${run.accepted}/${run.requested}${run.mock ? ' [MOCK]' : ''}`,
    });
  }

  for (const candidate of state.candidates) {
    for (const gate of candidate.gates) {
      if (gate.status === 'not_run') continue;
      entries.push({
        id: `${candidate.id}-${candidate.attempt}-${gate.name}`,
        timestamp: candidate.created_at ?? state.recording?.exported_at ?? new Date().toISOString(),
        level:
          gate.status === 'infrastructure_error' || gate.status === 'fail'
            ? 'error'
            : gate.status === 'skipped'
              ? 'warn'
              : 'info',
        stage:
          gate.name === 'G08'
            ? 'mutation_testing'
            : gate.name === 'G12'
              ? 'harbor_evaluation'
              : 'deterministic_validation',
        run_id: candidate.run_id,
        candidate_id: candidate.id,
        message: `[${gate.name}] ${gate.status.toUpperCase()} — ${gate.actual || gate.expected}${gate.reason ? ` (${gate.reason})` : ''}`,
      });
    }
  }

  return entries;
}
