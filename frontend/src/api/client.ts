import type {
  BackendCapabilities,
  ExecutionLogEntry,
  GenerationLaunchPayload,
  LocalAIResponse,
  LocalAISettings,
  RepositoryIndexData,
  TaskArtifactData,
  WorkspaceState,
} from './types';
import { RECORDED_MODE, EXECUTION_UNAVAILABLE } from './mode';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;
const MUTATION_TIMEOUT_MS = 15_000;

async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  if (RECORDED_MODE && url !== '/recorded-evidence.json') {
    throw new ApiError(EXECUTION_UNAVAILABLE, 405, 'recorded_mode');
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init.headers ?? {}),
      },
    });

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new ApiError(`Server returned invalid JSON (HTTP ${response.status}).`, response.status);
      }
    }

    if (!response.ok) {
      const errorMsg =
        parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : `Request failed with HTTP ${response.status}.`;
      throw new ApiError(errorMsg, response.status);
    }

    return parsed as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('The local server request timed out.', 408, 'timeout');
    }
    if (error instanceof Error) {
      throw new ApiError(error.message, 0, 'network_error');
    }
    throw new ApiError('Unexpected network error.', 0, 'unknown');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getWorkspaceState(): Promise<WorkspaceState> {
  const data = await fetchJson<WorkspaceState>(RECORDED_MODE ? '/recorded-evidence.json' : '/api/state');
  if (!data || typeof data !== 'object' || !data.project || !Array.isArray(data.candidates) || !Array.isArray(data.runs)) {
    throw new ApiError('The evidence server returned an unexpected /api/state payload.', 502, 'invalid_schema');
  }
  if (RECORDED_MODE && (data._source !== 'recorded' || !data.recording || data.recording.execution_available !== false)) {
    throw new ApiError('Recorded evidence metadata is missing or invalid.', 502, 'invalid_schema');
  }
  return { ...data, _source: RECORDED_MODE ? 'recorded' : 'live' };
}

export async function getLocalAIState(): Promise<LocalAIResponse> {
  const data = await fetchJson<LocalAIResponse>('/api/local-ai');
  if (!data?.settings?.ollama || !data?.settings?.policy || !data.csrf_token) {
    throw new ApiError('The Local AI endpoint returned an unexpected /api/local-ai payload.', 502, 'invalid_schema');
  }
  return data;
}

export async function saveLocalAISettings(
  csrfToken: string,
  settings: LocalAISettings,
): Promise<LocalAIResponse> {
  if (!csrfToken) {
    throw new ApiError('Local AI CSRF token is unavailable. Refresh settings first.', 400, 'missing_csrf');
  }
  const payload: LocalAISettings = {
    provider: 'ollama',
    model: settings.model,
    ollama: settings.ollama,
    policy: settings.policy,
  };
  const data = await fetchJson<LocalAIResponse>(
    '/api/local-ai/settings',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TaskForge-Token': csrfToken,
      },
      body: JSON.stringify(payload),
    },
    MUTATION_TIMEOUT_MS,
  );
  if (!data?.settings?.ollama || !data.csrf_token) {
    throw new ApiError('The Local AI response could not be verified.', 502, 'invalid_schema');
  }
  return data;
}

export async function testLocalAIConnection(csrfToken: string): Promise<LocalAIResponse> {
  if (!csrfToken) {
    throw new ApiError('Local AI CSRF token is unavailable. Refresh settings first.', 400, 'missing_csrf');
  }
  return fetchJson<LocalAIResponse>(
    '/api/local-ai/test',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TaskForge-Token': csrfToken,
      },
      body: JSON.stringify({}),
    },
    MUTATION_TIMEOUT_MS,
  );
}

/**
 * Extended endpoints coordinated with Codex's backend API contract.
 * On the current read-only Python HTTP server, these return 404/405 and are handled gracefully
 * without ever fabricating live evidence.
 */
export async function launchGenerationRun(
  csrfToken: string,
  payload: GenerationLaunchPayload,
): Promise<{ run_id: string; status: string }> {
  return fetchJson<{ run_id: string; status: string }>(
    '/api/runs',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-TaskForge-Token': csrfToken } : {}),
      },
      body: JSON.stringify(payload),
    },
    MUTATION_TIMEOUT_MS,
  );
}

export async function cancelGenerationRun(csrfToken: string, runId: string): Promise<{ status: string }> {
  return fetchJson<{ status: string }>(
    `/api/runs/${encodeURIComponent(runId)}/cancel`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-TaskForge-Token': csrfToken } : {}),
      },
      body: JSON.stringify({}),
    },
    MUTATION_TIMEOUT_MS,
  );
}

export async function getRepositoryIndex(): Promise<RepositoryIndexData | null> {
  try {
    return await fetchJson<RepositoryIndexData>('/api/repository');
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return null;
    }
    throw error;
  }
}

export async function getTaskArtifacts(candidateId: string): Promise<TaskArtifactData | null> {
  try {
    return await fetchJson<TaskArtifactData>(`/api/tasks/${encodeURIComponent(candidateId)}/artifacts`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return null;
    }
    throw error;
  }
}

export async function getExecutionLogs(runId?: string): Promise<ExecutionLogEntry[] | null> {
  try {
    const suffix = runId ? `?run_id=${encodeURIComponent(runId)}` : '';
    const data = await fetchJson<{ entries: ExecutionLogEntry[] }>(`/api/logs${suffix}`);
    return Array.isArray(data?.entries) ? data.entries : null;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return null;
    }
    throw error;
  }
}

export function detectDefaultCapabilities(): BackendCapabilities {
  return {
    runLaunchSupported: false,
    runCancelSupported: false,
    eventsStreamSupported: false,
    repositoryEndpointSupported: false,
    artifactsEndpointSupported: false,
    logsEndpointSupported: false,
  };
}
