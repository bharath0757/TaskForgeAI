import {
  Activity,
  Anchor,
  ChevronLeft,
  ChevronRight,
  Command as CommandIcon,
  Cpu,
  Dna,
  FileCheck2,
  FolderGit2,
  GitBranch,
  Layers,
  LayoutGrid,
  Menu,
  Moon,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Terminal,
  Upload,
  Workflow,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { useRef } from 'react';
import type { LocalAIResponse, WorkspaceState } from '../../api/types';
import { DEMO_ENABLED_AT_BUILD } from '../../api/fixtures';
import { RECORDED_MODE, EXECUTION_UNAVAILABLE } from '../../api/mode';
import { repoShortName, shortSha } from '../../lib/format';
import { useStudio, type ViewId } from '../../state/StudioContext';

export const VIEW_META: Record<
  ViewId,
  { title: string; eyebrow: string; description: string; navLabel: string }
> = {
  overview: {
    title: 'Workspace overview',
    eyebrow: 'TASKFORGE STUDIO CONTROL ROOM',
    description:
      'From pinned repository context to verified Harbor 0.25.0 packages. Every number is backed by actual evidence.',
    navLabel: 'Overview',
  },
  pipeline: {
    title: 'Pipeline Studio',
    eyebrow: 'TEN-STAGE ISOLATED GENERATION',
    description:
      'Inspect repository analysis, independent test and reference patch generation, deterministic gates, mutation testing, and Harbor export.',
    navLabel: 'Pipeline Studio',
  },
  runs: {
    title: 'Generation runs',
    eyebrow: 'RUN HISTORY & CONFIGURATION',
    description:
      'Follow generation attempts, candidate budgets, acceptance outcomes, and execution durations.',
    navLabel: 'Generation runs',
  },
  repository: {
    title: 'Repository explorer',
    eyebrow: 'PINNED BASELINE & PUBLIC APIS',
    description:
      'Inspect the verified baseline commit, analyzed Python modules, public symbols, testing conventions, and discovery evidence.',
    navLabel: 'Repository',
  },
  candidates: {
    title: 'Feature candidates',
    eyebrow: 'TASK EXPLORER & ARTIFACT INSPECTOR',
    description:
      'Search, sort, and filter discovered candidates, inspect specifications and traceability, and verify exported packages.',
    navLabel: 'Candidates',
  },
  gates: {
    title: 'Quality gates',
    eyebrow: 'VALIDATION LAB · G01–G12',
    description:
      'Fail-closed gate evaluation. Missing or unexecuted gates never pass, and infrastructure errors stay separate from behavioral failures.',
    navLabel: 'Quality gates',
  },
  mutations: {
    title: 'Mutation testing',
    eyebrow: 'TEST SUITE SENSITIVITY',
    description:
      'Verify that generated feature tests catch plausible incorrect implementations while keeping baseline regressions intact.',
    navLabel: 'Mutation testing',
  },
  harbor: {
    title: 'Harbor evaluations',
    eyebrow: 'BENCHMARK ARENA · HARBOR 0.25.0',
    description:
      'Compare completed Oracle (expected 1.0) and NOP (expected 0.0) trials separately from mutation scores.',
    navLabel: 'Harbor evaluations',
  },
  console: {
    title: 'Execution console',
    eyebrow: 'STRUCTURED EVIDENCE LOGS',
    description:
      'Search, filter by stage or severity, pause auto-scroll, and copy sanitized execution logs.',
    navLabel: 'Execution console',
  },
  provenance: {
    title: 'Reproducibility & provenance',
    eyebrow: 'ARTIFACT & BASELINE IDENTITY',
    description:
      'Trace pinned commits, configuration hashes, provider models, and immutable SHA-256 package bindings.',
    navLabel: 'Provenance',
  },
  'local-ai': {
    title: 'Local AI',
    eyebrow: 'OLLAMA LOCAL RUNTIME',
    description:
      'Configure local inference with Ollama (gemma4:12b default). No model API keys required.',
    navLabel: 'Local AI',
  },
};

const NAV_ITEMS: Array<{ id: ViewId; icon: typeof LayoutGrid; badge?: 'runs' | 'candidates' | 'local' }> = [
  { id: 'overview', icon: LayoutGrid },
  { id: 'pipeline', icon: Workflow },
  { id: 'runs', icon: Play, badge: 'runs' },
  { id: 'repository', icon: FolderGit2 },
  { id: 'candidates', icon: Layers, badge: 'candidates' },
  { id: 'gates', icon: ShieldCheck },
  { id: 'mutations', icon: Dna },
  { id: 'harbor', icon: Anchor },
  { id: 'console', icon: Terminal },
  { id: 'provenance', icon: FileCheck2 },
  { id: 'local-ai', icon: Cpu, badge: 'local' },
];

export function AppShell({
  state,
  stateError,
  stateLoading,
  stateFetching,
  lastSync,
  localAI,
  onRefresh,
  children,
}: {
  state: WorkspaceState | undefined;
  stateError: Error | null;
  stateLoading: boolean;
  stateFetching: boolean;
  lastSync: Date | null;
  localAI: LocalAIResponse | undefined;
  onRefresh: () => void;
  children: React.ReactNode;
}) {
  const {
    view,
    navigate,
    theme,
    toggleTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileMenuOpen,
    setMobileMenuOpen,
    paused,
    setPaused,
    demoMode,
    setDemoMode,
    importedState,
    setImportedState,
    globalSearch,
    setGlobalSearch,
    setCommandPaletteOpen,
    setWorkflowDialogOpen,
    setRunLaunchDialogOpen,
    pushToast,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const meta = VIEW_META[view];
  const runCount = state?.summary?.runs ?? 0;
  const candidateCount = state?.summary?.candidates ?? 0;
  const activeRuns = state?.summary?.active ?? 0;

  const backendStatus = RECORDED_MODE
    ? { label: 'Recorded / offline', tone: 'text-[var(--tf-secondary)]' }
    : importedState
    ? { label: 'Imported', tone: 'text-[var(--tf-secondary)]' }
    : demoMode
      ? { label: 'Demo / Mock', tone: 'text-[var(--tf-warning)]' }
      : stateError
        ? { label: 'Offline', tone: 'text-[var(--tf-error)]' }
        : state
          ? { label: 'Connected', tone: 'text-[var(--tf-success)]' }
          : { label: 'Connecting', tone: 'text-[var(--tf-running)]' };

  const ollamaStatus = localAI?.checking
    ? { label: 'Probing', tone: 'text-[var(--tf-running)]' }
    : localAI?.status?.ready
      ? { label: 'Ollama ready', tone: 'text-[var(--tf-success)]' }
      : localAI?.status?.reachable
        ? { label: 'Model missing', tone: 'text-[var(--tf-warning)]' }
        : { label: 'Ollama offline', tone: 'text-[var(--tf-muted)]' };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5_000_000) {
      pushToast({ title: 'Evidence file too large', description: 'Maximum supported file size is 5 MB.', tone: 'error' });
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as WorkspaceState;
      if (!parsed || typeof parsed !== 'object' || !parsed.project || !Array.isArray(parsed.candidates) || !Array.isArray(parsed.runs)) {
        throw new Error('File must match TaskForge /api/state JSON structure (project, runs, candidates).');
      }
      setDemoMode(false);
      setImportedState(parsed);
      pushToast({
        title: 'Evidence file imported',
        description: `Loaded ${parsed.candidates.length} candidates from ${file.name}.`,
        tone: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Invalid evidence JSON',
        description: err instanceof Error ? err.message : 'Unable to parse file.',
        tone: 'error',
      });
    }
  };

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to workspace
      </a>

      <div
        className={clsx(
          'app-shell min-h-screen grid transition-[grid-template-columns] duration-200',
          sidebarCollapsed
            ? 'lg:grid-cols-[72px_minmax(0,1fr)]'
            : 'lg:grid-cols-[248px_minmax(0,1fr)]',
        )}
      >
        {/* Mobile backdrop */}
        {mobileMenuOpen ? (
          <div
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
        ) : null}

        <aside
          id="sidebar"
          aria-label="Workspace navigation"
          className={clsx(
            'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[var(--tf-border)] bg-[var(--tf-sidebar)] transition-all duration-200 lg:sticky lg:top-0 lg:h-screen',
            sidebarCollapsed ? 'w-[248px] lg:w-[72px]' : 'w-[248px]',
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
          )}
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-3">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                navigate('overview');
              }}
              aria-label={sidebarCollapsed ? 'TaskForge Studio home' : undefined}
              className="flex items-center gap-2.5 min-w-0"
            >
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--tf-accent)] text-[var(--tf-accent-fg)] font-mono text-sm font-bold"
              >
                TF
              </span>
              {!sidebarCollapsed ? (
                <span className="truncate text-[15px] font-semibold tracking-tight text-[var(--tf-text)]">
                  TaskForge <span className="text-[var(--tf-accent)]">Studio</span>
                  <span className="sr-only"> home</span>
                </span>
              ) : null}
            </a>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:grid h-7 w-7 shrink-0 place-items-center rounded-md border border-transparent text-[var(--tf-muted)] transition-colors hover:border-[var(--tf-border)] hover:bg-[var(--tf-surface)] hover:text-[var(--tf-text)]"
            >
              {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="grid lg:hidden h-7 w-7 place-items-center rounded-md text-[var(--tf-muted)] hover:text-[var(--tf-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!sidebarCollapsed ? (
            <div className="mx-3 my-2 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[var(--tf-accent-muted)] font-mono text-[11px] font-bold text-[var(--tf-accent)]">
                  GB
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-[var(--tf-text)]">
                    {state?.project.team ?? 'GB Solutions'}
                  </div>
                  <div className="truncate text-[11px] text-[var(--tf-muted)]">
                    Track 1 · {state?.project.leader ?? 'G Bharath'}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  data-view={item.id}
                  aria-current={active ? 'page' : undefined}
                  title={sidebarCollapsed ? VIEW_META[item.id].navLabel : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(item.id);
                  }}
                  className={clsx(
                    'flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-[12.5px] font-medium transition-colors duration-150',
                    active
                      ? 'border-[var(--tf-accent)]/35 bg-[var(--tf-accent-muted)] text-[var(--tf-text)]'
                      : 'border-transparent text-[var(--tf-muted)] hover:bg-[var(--tf-surface)] hover:text-[var(--tf-text)]',
                    sidebarCollapsed && 'lg:justify-center lg:px-0',
                  )}
                >
                  <Icon
                    className={clsx(
                      'h-4 w-4 shrink-0',
                      active ? 'text-[var(--tf-accent)]' : 'text-[var(--tf-muted)]',
                    )}
                    aria-hidden="true"
                  />
                  {!sidebarCollapsed ? (
                    <>
                      <span className="truncate">{VIEW_META[item.id].navLabel}</span>
                      {item.badge === 'runs' ? (
                        <span
                          id="nav-run-count"
                          className="ml-auto rounded bg-[var(--tf-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--tf-muted)] tabular-nums"
                        >
                          {runCount}
                        </span>
                      ) : item.badge === 'candidates' ? (
                        <span
                          id="nav-candidate-count"
                          className="ml-auto rounded bg-[var(--tf-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--tf-muted)] tabular-nums"
                        >
                          {candidateCount}
                        </span>
                      ) : item.badge === 'local' ? (
                        <span className="ml-auto rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-1.5 py-0.5 font-mono text-[9px] tracking-wider text-[var(--tf-secondary)]">
                          LOCAL
                        </span>
                      ) : null}
                    </>
                  ) : null}
                </a>
              );
            })}
          </nav>

          {!sidebarCollapsed ? (
            <div className="border-t border-[var(--tf-border)] p-3 space-y-2.5">
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-2.5 text-[11px]">
                <div className="font-semibold text-[var(--tf-accent)] tracking-wide text-[10px] uppercase">
                  Innodata AI Hackathon
                </div>
                <p className="mt-1 text-[var(--tf-muted)] leading-snug">
                  Generate with intelligence. Validate with evidence. Benchmark with confidence.
                </p>
              </div>
              <a
                href="https://github.com/bharath0757/TaskForgeAI"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-[11px] text-[var(--tf-muted)] transition-colors hover:bg-[var(--tf-surface)] hover:text-[var(--tf-text)]"
              >
                <span className="flex items-center gap-1.5">
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  TaskForgeAI Repository
                </span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          ) : null}
        </aside>

        <div className="flex min-w-0 flex-col">
          {/* Top Bar */}
          <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tf-border)] bg-[var(--tf-canvas)]/95 px-4 py-2.5 backdrop-blur-sm lg:px-7">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                id="menu-button"
                aria-label="Toggle navigation"
                aria-controls="sidebar"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="grid lg:hidden h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] text-[var(--tf-text)]"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12px] min-w-0">
                <span className="hidden sm:inline text-[var(--tf-muted)]">TaskForge Studio</span>
                <span className="hidden sm:inline text-[var(--tf-border-strong)]">/</span>
                <strong id="breadcrumb-view" className="font-medium text-[var(--tf-text)] truncate">
                  {meta.navLabel}
                </strong>
              </nav>
            </div>

            {/* Global Search & Status Strip */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden xl:flex items-center gap-2 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px]">
                <span className="font-mono text-[var(--tf-text)]">
                  {repoShortName(state?.project.repository_url)}
                </span>
                <span className="text-[var(--tf-border-strong)]">@</span>
                <span className="font-mono text-[var(--tf-secondary)]">
                  {shortSha(state?.project.baseline, 8)}
                </span>
                <span className="rounded bg-[var(--tf-surface-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--tf-muted)]">
                  {state?.project.baseline_status ?? 'provisional'}
                </span>
              </div>

              <div className="hidden md:flex items-center gap-2 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px]">
                <span className={clsx('font-medium', backendStatus.tone)}>
                  ● {backendStatus.label}
                </span>
                <span className="text-[var(--tf-border-strong)]">|</span>
                <span className={clsx('font-medium', ollamaStatus.tone)}>
                  {ollamaStatus.label}
                </span>
                {activeRuns > 0 ? (
                  <>
                    <span className="text-[var(--tf-border-strong)]">|</span>
                    <span className="flex items-center gap-1 text-[var(--tf-running)] font-medium">
                      <Activity className="h-3 w-3 animate-pulse" aria-hidden="true" />
                      {activeRuns} running
                    </span>
                  </>
                ) : null}
              </div>

              <div className="relative hidden sm:block">
                <label htmlFor="global-search" className="sr-only">
                  Global search across tasks and runs
                </label>
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--tf-muted)]"
                  aria-hidden="true"
                />
                <input
                  id="global-search"
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && globalSearch.trim()) {
                      navigate('candidates');
                    }
                  }}
                  placeholder="Filter tasks…"
                  className="h-8 w-36 md:w-44 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] pl-8 pr-2.5 text-[12px] text-[var(--tf-text)] placeholder:text-[var(--tf-muted)] focus:border-[var(--tf-accent)]"
                />
              </div>

              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                title="Open command palette (Ctrl+K)"
                className="hidden sm:inline-flex items-center gap-1.5 h-8 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] px-2.5 text-[11px] text-[var(--tf-muted)] transition-colors hover:border-[var(--tf-border-strong)] hover:text-[var(--tf-text)]"
              >
                <CommandIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">Command palette </span>
                <kbd className="font-mono text-[10px]">Ctrl+K</kbd>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] text-[var(--tf-muted)] transition-colors hover:border-[var(--tf-border-strong)] hover:text-[var(--tf-text)]"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                id="refresh-button"
                aria-label="Refresh evidence"
                disabled={stateFetching}
                onClick={onRefresh}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] text-[var(--tf-muted)] transition-colors hover:border-[var(--tf-border-strong)] hover:text-[var(--tf-text)] disabled:opacity-50"
              >
                <RefreshCw className={clsx('h-4 w-4', stateFetching && 'animate-spin')} aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={RECORDED_MODE}
                title={RECORDED_MODE ? EXECUTION_UNAVAILABLE : undefined}
                onClick={() => setRunLaunchDialogOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-[var(--tf-accent)] bg-[var(--tf-accent)] px-3 text-[12px] font-semibold text-[var(--tf-accent-fg)] transition-colors hover:bg-[var(--tf-accent-hover)]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New run</span>
              </button>

              <button
                type="button"
                id="workflow-button"
                onClick={() => setWorkflowDialogOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] px-2.5 text-[12px] font-medium text-[var(--tf-text)] transition-colors hover:bg-[var(--tf-surface-elevated)]"
              >
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run workflow</span>
              </button>
            </div>
          </header>

          {/* Mode Banners (Demo / Imported / Connection Error) */}
          <div className="px-4 pt-4 lg:px-7 space-y-2.5">
            {RECORDED_MODE ? (
              <div role="status" className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface)] px-4 py-3 text-[12px] text-[var(--tf-text)]">
                <strong>RECORDED EVIDENCE / EXECUTION OFFLINE</strong>
                <p>{EXECUTION_UNAVAILABLE}</p>
                <p>Snapshot exported: {state?.recording?.exported_at ?? 'Loading timestamp'}.
                  {' '}Execution timestamps are listed with each recorded run. Manual fixtures never count as generated tasks.</p>
              </div>
            ) : null}
            {demoMode && DEMO_ENABLED_AT_BUILD ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] px-4 py-2.5 text-[12px] text-[var(--tf-warning)]"
              >
                <span>
                  <strong>DEMO / MOCK PREVIEW ACTIVE:</strong> Showing isolated synthetic UI fixtures. These are not real benchmark or Harbor results.
                </span>
                <button
                  type="button"
                  onClick={() => setDemoMode(false)}
                  className="rounded border border-[var(--tf-warning-border)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--tf-text)] hover:bg-[var(--tf-surface-elevated)]"
                >
                  Exit demo mode
                </button>
              </div>
            ) : null}

            {importedState ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--tf-secondary)]/35 bg-[var(--tf-secondary-muted)] px-4 py-2.5 text-[12px] text-[var(--tf-secondary)]"
              >
                <span>
                  <strong>IMPORTED EVIDENCE FILE:</strong> Viewing client-imported evidence snapshot rather than live server polling.
                </span>
                <button
                  type="button"
                  onClick={() => setImportedState(null)}
                  className="rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--tf-text)] hover:bg-[var(--tf-surface-elevated)]"
                >
                  Return to live server
                </button>
              </div>
            ) : null}

            <div
              id="connection-banner"
              role="alert"
              hidden={!stateError || demoMode || Boolean(importedState)}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] px-4 py-2.5 text-[12px] text-[var(--tf-error)]"
            >
              <span>
                {stateError?.message ?? 'Evidence server unavailable.'}{' '}
                {state
                  ? 'Showing the last successfully loaded evidence.'
                  : 'Start the local TaskForge server and refresh to connect.'}
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportFile}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface-elevated)]"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  Import JSON
                </button>
                {DEMO_ENABLED_AT_BUILD ? (
                  <button
                    type="button"
                    onClick={() => setDemoMode(true)}
                    className="rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface-elevated)]"
                  >
                    Preview demo fixture
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 lg:px-7 max-w-[1600px] w-full mx-auto">
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p
                  id="page-eyebrow"
                  className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tf-accent)]"
                >
                  {meta.eyebrow}
                </p>
                <h1
                  id="page-title"
                  className="mt-1 text-[24px] font-semibold tracking-tight text-[var(--tf-text)]"
                >
                  {meta.title}
                </h1>
                <p id="page-description" className="mt-1 max-w-2xl text-[13px] text-[var(--tf-muted)]">
                  {meta.description}
                </p>
              </div>
              <div className="flex items-center gap-3 sm:flex-col sm:items-end shrink-0">
                <span
                  id="sync-status"
                  role="status"
                  aria-live="polite"
                  className="text-[11px] text-[var(--tf-muted)]"
                  title={lastSync ? `Last refresh: ${lastSync.toLocaleTimeString()}` : undefined}
                >
                  {RECORDED_MODE
                    ? 'Recorded snapshot / local engine offline'
                    : demoMode
                    ? 'Demo preview mode'
                    : importedState
                      ? 'Imported evidence snapshot'
                      : paused
                        ? 'Automatic updates paused'
                        : stateError
                          ? 'Evidence connection unavailable'
                          : lastSync
                            ? `Live evidence · ${lastSync.toLocaleTimeString()}`
                            : 'Connecting to evidence…'}
                </span>
                <button
                  type="button"
                  id="poll-button"
                  disabled={RECORDED_MODE}
                  aria-pressed={paused}
                  onClick={() => setPaused(!paused)}
                  className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
                >
                  {paused ? 'Resume updates' : 'Pause updates'}
                </button>
              </div>
            </div>

            {state?.warnings?.length ? (
              <div id="warnings" aria-live="polite" className="mb-5 space-y-2">
                {state.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] px-4 py-2 text-[12px] text-[var(--tf-warning)]"
                  >
                    {typeof w === 'string' ? w : w.message ?? 'Evidence warning recorded.'}
                  </div>
                ))}
              </div>
            ) : (
              <div id="warnings" aria-live="polite" />
            )}

            <div id="workspace-content" aria-busy={stateLoading ? 'true' : 'false'}>
              {children}
            </div>
          </main>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--tf-border)] px-4 py-3 text-[11px] text-[var(--tf-muted)] lg:px-7">
            <span>Generate with intelligence. Validate with evidence. Benchmark with confidence.</span>
            <span>TaskForge Studio · GB Solutions · Team Lead: G Bharath</span>
          </footer>
        </div>
      </div>
    </>
  );
}
