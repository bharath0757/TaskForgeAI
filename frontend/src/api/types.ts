export type GateStatus = 'pass' | 'fail' | 'infrastructure_error' | 'skipped' | 'not_run';

export type CandidateOutcomeStatus = 'accepted' | 'rejected' | 'blocked' | 'pending';

export type RunLifecycleStatus =
  | 'running'
  | 'complete'
  | 'shortfall'
  | 'dry_run'
  | 'error'
  | 'cancelled';

export type PipelineStageId =
  | 'repository_analysis'
  | 'candidate_discovery'
  | 'candidate_ranking'
  | 'specification_generation'
  | 'test_generation'
  | 'patch_generation'
  | 'deterministic_validation'
  | 'mutation_testing'
  | 'harbor_evaluation'
  | 'final_export';

export type PipelineStageStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'rejected'
  | 'blocked'
  | 'cancelled'
  | 'skipped';

export interface GateRecord {
  name: string;
  status: GateStatus;
  expected: string;
  actual: string;
  reason: string | null;
  duration?: number;
}

export interface RunSummary {
  run_id: string;
  status: RunLifecycleStatus | string;
  requested: number;
  accepted: number;
  mock: boolean;
  dry_run: boolean;
  duration_seconds: number | null;
  candidate_count?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface CandidateRecord {
  id: string;
  run_id: string;
  attempt: string;
  title: string;
  family: string;
  score: number | null;
  rationale: string;
  status: CandidateOutcomeStatus;
  mock: boolean;
  baseline: string | null;
  artifact_hash: string | null;
  mutation_total: number;
  mutation_killed: number;
  mutation_score: number | null;
  oracle_reward: number | null;
  nop_reward: number | null;
  gates: GateRecord[];
  created_at?: string | null;
  duration_seconds?: number | null;
  exported_package_path?: string | null;
  harbor_trial_status?: string | null;
  harbor_verification_error?: string | null;
  harbor_duration_seconds?: number | null;
}

export interface EnvironmentCheck {
  ok: boolean;
  version?: string;
  status?: string;
  mode?: string;
  detail?: string;
  local_ai?: unknown;
}

export interface EnvironmentStatus {
  ready: boolean;
  checking?: boolean;
  error?: string;
  checks: Record<string, EnvironmentCheck>;
}

export interface ProjectContext {
  name: string;
  team: string;
  leader: string;
  repository_url: string;
  baseline: string;
  baseline_status: 'provisional' | 'organizer-approved' | string;
  provider: string;
  model: string;
  harbor_version?: string;
}

export interface StateSummary {
  runs: number;
  candidates: number;
  accepted: number;
  rejected: number;
  active: number;
  mutation_total: number;
  mutation_killed: number;
}

export interface WorkspaceState {
  project: ProjectContext;
  environment: EnvironmentStatus;
  runs: RunSummary[];
  candidates: CandidateRecord[];
  summary: StateSummary;
  warnings: Array<string | { message?: string }>;
  _source?: 'live' | 'demo' | 'imported' | 'recorded';
  recording?: {
    exported_at: string;
    execution_available: false;
    source_records: Array<{ record: string; run_id?: string; sha256: string }>;
    manual_harbor_trials: Array<{
      agent: string; reward: number; started_at: string; finished_at: string;
      fixture: string; counts_as_generated: false;
    }>;
  };
}

export interface OllamaModelInfo {
  name: string;
  size_bytes?: number | null;
  size_vram_bytes?: number | null;
  digest?: string | null;
  expires_at?: string | null;
  installed?: boolean;
  loaded?: boolean;
  details?: {
    format?: string | null;
    family?: string | null;
    parameter_size?: string | null;
    quantization_level?: string | null;
  };
}

export interface HardwareGpu {
  name: string | null;
  memory_total_bytes: number | null;
  memory_free_bytes: number | null;
}

export interface HardwareStatus {
  detected: boolean;
  ram_total_bytes: number | null;
  ram_available_bytes: number | null;
  gpus: HardwareGpu[];
  recommendation: string | null;
}

export interface LocalAIStatus {
  backend: 'ollama' | string;
  endpoint: string;
  reachable: boolean | null;
  ready: boolean;
  version: string | null;
  selected_model: OllamaModelInfo;
  installed_models: OllamaModelInfo[];
  active_models: OllamaModelInfo[];
  hardware: HardwareStatus;
  errors: Array<{ code: string | null; message: string | null }>;
  checked_at: string | null;
}

export interface LocalAISettings {
  provider: 'ollama' | string;
  model: string;
  ollama: {
    endpoint: string;
    context_window: number;
    concurrency: number;
    keep_alive: string;
    stream: boolean;
    temperature: number;
    top_p: number;
    seed: number;
  };
  policy: {
    request_timeout: number;
    request_retries: number;
    max_output_tokens: number;
  };
}

export interface InferenceStats {
  available: boolean;
  requests: number;
  failures: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  tokens_per_second: number | null;
  last_duration_seconds: number | null;
  current_stage: string | null;
  state: string | null;
  model: string | null;
  backend: string | null;
  last_error_code: string | null;
  updated_at: string | null;
  generated_characters: number;
  active_requests: number;
  scope: string | null;
  session_id: string | null;
}

export interface LocalAIResponse {
  settings: LocalAISettings;
  status: LocalAIStatus;
  checking: boolean;
  csrf_token: string;
  stats: InferenceStats;
}

export interface PipelineStageState {
  id: PipelineStageId;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
  status: PipelineStageStatus;
  durationSeconds: number | null;
  repairAttempts: number;
  artifactMetadata: Record<string, string | number | boolean | null>;
  logs: string[];
  errorDetail: string | null;
  independentGroup?: 'generation-split';
}

export interface RepositorySymbol {
  name: string;
  file: string;
  line: number;
  kind: string;
  signature: string;
  docstring: string;
}

export interface RepositoryIndexData {
  available: boolean;
  repository_url: string;
  baseline: string;
  baseline_status: string;
  source_hash?: string;
  files: string[];
  modules: string[];
  documents: string[];
  tests: string[];
  symbols: RepositorySymbol[];
  testing_conventions: string[];
  feature_families: Array<{ family: string; count: number; accepted: number }>;
  evidence_references: Array<{ candidate_id: string; title: string; files: string[] }>;
}

export interface TaskArtifactData {
  available: boolean;
  candidate_id: string;
  visibility_restricted: boolean;
  restriction_note?: string;
  instruction_md?: string;
  specification?: {
    title: string;
    problem: string;
    current_behavior: string;
    required_behavior: string;
    public_api: string;
    scope: string[];
    non_goals: string[];
    criteria: Array<{ id: string; behavior: string }>;
    edge_cases: string[];
    error_behavior: string;
    compatibility: string;
    complexity: string;
  };
  traceability?: Record<string, string[]>;
  provenance?: {
    baseline: string;
    artifact_hash: string | null;
    package_hash?: string | null;
    image_id?: string | null;
    provider: string;
    model: string;
    prompt_version?: string;
  };
  harbor_metadata?: {
    schema_version: string;
    task_toml?: string;
    oracle_reward: number | null;
    nop_reward: number | null;
  };
  permitted_test_preview?: string | null;
  permitted_patch_preview?: string | null;
  checksums?: Record<string, string>;
}

export interface ExecutionLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  stage: PipelineStageId | 'system' | 'ollama' | 'harbor';
  run_id?: string;
  candidate_id?: string;
  message: string;
}

export interface GenerationLaunchPayload {
  repository_url: string;
  baseline: string;
  model: string;
  requested_tasks: number;
  candidate_budget: number;
  max_repairs: number;
  validation_workers: number;
  dry_run: boolean;
}

export interface BackendCapabilities {
  runLaunchSupported: boolean;
  runCancelSupported: boolean;
  eventsStreamSupported: boolean;
  repositoryEndpointSupported: boolean;
  artifactsEndpointSupported: boolean;
  logsEndpointSupported: boolean;
}
