import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getLocalAIState,
  getRepositoryIndex,
  getWorkspaceState,
  saveLocalAISettings,
  testLocalAIConnection,
} from '../api/client';
import {
  createDemoLocalAI,
  createDemoWorkspaceState,
  DEMO_ENABLED_AT_BUILD,
} from '../api/fixtures';
import type { LocalAIResponse, LocalAISettings, WorkspaceState } from '../api/types';
import { useStudio } from '../state/StudioContext';
import { RECORDED_MODE } from '../api/mode';

export function useWorkspaceData() {
  const { paused, demoMode, importedState, pushToast, view } = useStudio();
  const queryClient = useQueryClient();
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const isVirtualSource = Boolean(importedState) || (demoMode && DEMO_ENABLED_AT_BUILD);

  const stateQuery = useQuery<WorkspaceState, Error>({
    queryKey: ['workspace-state'],
    queryFn: async () => {
      const data = await getWorkspaceState();
      setLastSync(new Date());
      return data;
    },
    enabled: !isVirtualSource,
    refetchInterval: !RECORDED_MODE && !isVirtualSource && !paused ? 5000 : false,
    refetchOnWindowFocus: !RECORDED_MODE && !isVirtualSource && !paused,
  });

  const localAIQuery = useQuery<LocalAIResponse, Error>({
    queryKey: ['local-ai-state'],
    queryFn: getLocalAIState,
    enabled: !RECORDED_MODE && !(demoMode && DEMO_ENABLED_AT_BUILD),
    refetchInterval: !RECORDED_MODE && !(demoMode && DEMO_ENABLED_AT_BUILD) && !paused ? 5000 : false,
  });

  const repositoryQuery = useQuery({
    queryKey: ['repository-index'],
    queryFn: getRepositoryIndex,
    enabled: !RECORDED_MODE && !isVirtualSource && view === 'repository',
    staleTime: 30_000,
    retry: false,
  });

  const saveSettingsMutation = useMutation({
    mutationFn: ({ csrfToken, settings }: { csrfToken: string; settings: LocalAISettings }) =>
      saveLocalAISettings(csrfToken, settings),
    onSuccess: (updated) => {
      queryClient.setQueryData(['local-ai-state'], updated);
      void queryClient.invalidateQueries({ queryKey: ['workspace-state'] });
      pushToast({
        title: 'Local AI settings saved',
        description: 'Settings saved for subsequent CLI runs. Ongoing generation is unchanged.',
        tone: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'Could not save Local AI settings',
        description: err.message,
        tone: 'error',
      });
    },
  });

  const testConnectionMutation = useMutation({
    mutationFn: (csrfToken: string) => testLocalAIConnection(csrfToken),
    onSuccess: (updated) => {
      queryClient.setQueryData(['local-ai-state'], updated);
      pushToast({
        title: 'Connection check requested',
        description: 'Status updates automatically as the local Ollama probe completes.',
        tone: 'info',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'Ollama connection test failed',
        description: err.message,
        tone: 'error',
      });
    },
  });

  const refreshAll = useCallback(async () => {
    if (isVirtualSource) return;
    await Promise.all([
      stateQuery.refetch(),
      ...(!RECORDED_MODE ? [localAIQuery.refetch()] : []),
      ...(!RECORDED_MODE && view === 'repository' ? [repositoryQuery.refetch()] : []),
    ]);
  }, [isVirtualSource, stateQuery, localAIQuery, repositoryQuery, view]);

  const effectiveState: WorkspaceState | undefined = importedState
    ? { ...importedState, _source: 'imported' }
    : demoMode && DEMO_ENABLED_AT_BUILD
      ? createDemoWorkspaceState()
      : stateQuery.data;

  const effectiveLocalAI: LocalAIResponse | undefined =
    demoMode && DEMO_ENABLED_AT_BUILD ? createDemoLocalAI() : localAIQuery.data;

  return {
    state: effectiveState,
    stateError: isVirtualSource ? null : stateQuery.error,
    stateLoading: isVirtualSource ? false : stateQuery.isLoading,
    stateFetching: isVirtualSource ? false : stateQuery.isFetching,
    lastSync,
    localAI: effectiveLocalAI,
    localAIError: demoMode && DEMO_ENABLED_AT_BUILD ? null : localAIQuery.error,
    localAILoading: demoMode && DEMO_ENABLED_AT_BUILD ? false : localAIQuery.isLoading,
    repositoryData: repositoryQuery.data ?? null,
    saveSettingsMutation,
    testConnectionMutation,
    refreshAll,
  };
}

export interface StreamStatus {
  connected: boolean;
  reconnecting: boolean;
  attempt: number;
  lastEventAt: string | null;
  unsupported: boolean;
}

/**
 * EventSource client with automatic backoff reconnect for Codex's SSE event stream
 * (`/api/runs/:id/events`). Gracefully marks `unsupported` if endpoint returns 404/405.
 */
export function useRunEventStream(
  runId: string | null,
  enabled: boolean,
  onEvent?: (payload: unknown) => void,
) {
  const [status, setStatus] = useState<StreamStatus>({
    connected: false,
    reconnecting: false,
    attempt: 0,
    lastEventAt: null,
    unsupported: false,
  });

  const [reconnectTick, setReconnectTick] = useState(0);

  const reconnect = useCallback(() => {
    setStatus((prev) => ({ ...prev, unsupported: false, attempt: 0 }));
    setReconnectTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (RECORDED_MODE || !runId || !enabled || typeof EventSource === 'undefined') {
      setStatus({
        connected: false,
        reconnecting: false,
        attempt: 0,
        lastEventAt: null,
        unsupported: false,
      });
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const url = `/api/runs/${encodeURIComponent(runId)}/events`;
      source = new EventSource(url);

      source.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setStatus({
          connected: true,
          reconnecting: false,
          attempt: 0,
          lastEventAt: new Date().toISOString(),
          unsupported: false,
        });
      };

      source.onmessage = (event) => {
        if (cancelled) return;
        setStatus((prev) => ({ ...prev, lastEventAt: new Date().toISOString() }));
        if (onEvent && event.data) {
          try {
            onEvent(JSON.parse(event.data));
          } catch {
            // Ignore malformed stream frames safely
          }
        }
      };

      source.onerror = () => {
        if (cancelled) return;
        source?.close();
        source = null;
        attempt += 1;
        if (attempt >= 3) {
          setStatus({
            connected: false,
            reconnecting: false,
            attempt,
            lastEventAt: null,
            unsupported: true,
          });
          return;
        }
        const delayMs = Math.min(1000 * 2 ** (attempt - 1), 8000);
        setStatus((prev) => ({
          ...prev,
          connected: false,
          reconnecting: true,
          attempt,
        }));
        retryTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      source?.close();
    };
  }, [runId, enabled, reconnectTick, onEvent]);

  return { streamStatus: status, reconnect };
}
