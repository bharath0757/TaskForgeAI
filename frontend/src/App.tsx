import React, { Component, Suspense, lazy, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell, VIEW_META } from './components/shell/AppShell';
import { CommandPalette } from './components/shell/CommandPalette';
import { RunConfigDialog } from './components/shell/RunConfigDialog';
import { ToastRegion } from './components/shell/ToastRegion';
import { WorkflowDialog } from './components/shell/WorkflowDialog';
import { HarborView } from './features/harbor/HarborView';
import { LocalAIView } from './features/local-ai/LocalAIView';
import { MutationView } from './features/mutations/MutationView';
import { OverviewView } from './features/overview/OverviewView';
import { ProvenanceView } from './features/provenance/ProvenanceView';
import { RunsView } from './features/runs/RunsView';
import { CandidateDetailDialog } from './features/tasks/CandidateDetailDialog';
import { TaskExplorerView } from './features/tasks/TaskExplorerView';
import { ValidationLabView } from './features/validation/ValidationLabView';
import { StudioProvider, useStudio } from './state/StudioContext';
import { useWorkspaceData } from './state/useWorkspaceData';

// Lazy-loaded heavy modules (React Flow DAG, Virtualized Console, AST Explorer)
const PipelineStudioView = lazy(() =>
  import('./features/pipeline/PipelineStudioView').then((m) => ({ default: m.PipelineStudioView })),
);
const RepositoryExplorerView = lazy(() =>
  import('./features/repository/RepositoryExplorerView').then((m) => ({
    default: m.RepositoryExplorerView,
  })),
);
const ExecutionConsoleView = lazy(() =>
  import('./features/console/ExecutionConsoleView').then((m) => ({
    default: m.ExecutionConsoleView,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2500,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="m-6 rounded-xl border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] p-6 text-[var(--tf-error)]"
        >
          <h2 className="text-[16px] font-semibold">TaskForge Studio encountered a render error</h2>
          <p className="mt-1 text-[13px]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--tf-text)]"
          >
            Recover view
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ViewSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Loading view">
      <div className="h-32 rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)]" />
      <div className="h-64 rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)]" />
    </div>
  );
}

function StudioWorkspace() {
  const { view } = useStudio();
  const {
    state,
    stateError,
    stateLoading,
    stateFetching,
    lastSync,
    localAI,
    localAIError,
    repositoryData,
    saveSettingsMutation,
    testConnectionMutation,
    refreshAll,
  } = useWorkspaceData();

  useEffect(() => {
    document.title = `TaskForge Studio · ${VIEW_META[view].title}`;
  }, [view]);

  const renderView = () => {
    switch (view) {
      case 'overview':
        return <OverviewView state={state} localAI={localAI} />;
      case 'pipeline':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <PipelineStudioView state={state} onStreamRefresh={refreshAll} />
          </Suspense>
        );
      case 'runs':
        return <RunsView state={state} localAI={localAI} onRefresh={refreshAll} />;
      case 'repository':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <RepositoryExplorerView state={state} repositoryData={repositoryData} />
          </Suspense>
        );
      case 'candidates':
        return <TaskExplorerView state={state} />;
      case 'gates':
        return <ValidationLabView state={state} />;
      case 'mutations':
        return <MutationView state={state} />;
      case 'harbor':
        return <HarborView state={state} />;
      case 'console':
        return (
          <Suspense fallback={<ViewSkeleton />}>
            <ExecutionConsoleView state={state} />
          </Suspense>
        );
      case 'provenance':
        return <ProvenanceView state={state} />;
      case 'local-ai':
        return (
          <LocalAIView
            localAI={localAI}
            localAIError={localAIError}
            onSave={(csrfToken, settings) =>
              saveSettingsMutation.mutate({ csrfToken, settings })
            }
            onTest={(csrfToken) => testConnectionMutation.mutate(csrfToken)}
            saving={saveSettingsMutation.isPending}
            testing={testConnectionMutation.isPending}
          />
        );
    }
  };

  return (
    <AppShell
      state={state}
      stateError={stateError}
      stateLoading={stateLoading}
      stateFetching={stateFetching}
      lastSync={lastSync}
      localAI={localAI}
      onRefresh={refreshAll}
    >
      <ErrorBoundary>{renderView()}</ErrorBoundary>
      <CommandPalette candidates={state?.candidates ?? []} onRefresh={refreshAll} />
      <WorkflowDialog />
      <RunConfigDialog state={state} localAI={localAI} onSuccess={refreshAll} />
      <CandidateDetailDialog />
      <ToastRegion />
    </AppShell>
  );
}

export function App({ client = queryClient }: { client?: QueryClient }) {
  return (
    <QueryClientProvider client={client}>
      <StudioProvider>
        <StudioWorkspace />
      </StudioProvider>
    </QueryClientProvider>
  );
}

export default App;
