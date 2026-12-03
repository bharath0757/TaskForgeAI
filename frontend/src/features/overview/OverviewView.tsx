import {
  Activity,
  AlertTriangle,
  Anchor,
  CheckCircle2,
  Cpu,
  FileArchive,
  FolderGit2,
  Layers,
  Play,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { EmptyState, MetricCard, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import type { LocalAIResponse, WorkspaceState } from '../../api/types';
import {
  formatDuration,
  formatPercent,
  formatTimestamp,
  repoShortName,
  shortSha,
} from '../../lib/format';
import { GATE_DEFINITIONS } from '../../lib/gates';
import { useStudio } from '../../state/StudioContext';
import { RECORDED_MODE, EXECUTION_UNAVAILABLE } from '../../api/mode';

export function OverviewView({
  state,
  localAI,
}: {
  state: WorkspaceState | undefined;
  localAI: LocalAIResponse | undefined;
}) {
  const { navigate, setRunFilter, setSelectedCandidate, setWorkflowDialogOpen, setRunLaunchDialogOpen } =
    useStudio();

  if (!state) {
    return (
      <Panel title="Connecting to local evidence" subtitle="Waiting for /api/state response">
        <EmptyState
          icon={Activity}
          title="Waiting for your local workspace"
          description="TaskForge Studio connects to /api/state on the TaskForge local server. No benchmark metrics are fabricated before live evidence arrives."
          action={
            <button
              type="button"
              onClick={() => setWorkflowDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3.5 py-2 text-[12px] font-medium text-[var(--tf-text)]"
            >
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              Open workflow guide
            </button>
          }
        />
      </Panel>
    );
  }

  const summary = state.summary;
  const acceptanceRate =
    summary.candidates > 0 ? summary.accepted / summary.candidates : null;
  const mutationRate =
    summary.mutation_total > 0 ? summary.mutation_killed / summary.mutation_total : null;

  const oracleCount = state.candidates.filter((c) => c.oracle_reward !== null && c.oracle_reward !== undefined).length;
  const oraclePassing = state.candidates.filter((c) => c.oracle_reward === 1).length;
  const nopZero = state.candidates.filter((c) => c.nop_reward === 0).length;

  const latestErrors = state.candidates
    .flatMap((c) =>
      c.gates
        .filter((g) => g.status === 'fail' || g.status === 'infrastructure_error')
        .map((g) => ({ candidateId: c.id, gate: g.name, status: g.status, reason: g.reason || g.actual })),
    )
    .slice(0, 5);

  const envEntries = Object.entries(state.environment?.checks ?? {});
  const envReadyCount = envEntries.filter(([, v]) => v.ok).length;

  return (
    <div className="space-y-6">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Discovered candidates"
          value={summary.candidates}
          note={`${summary.runs} total run(s) · ${summary.active} active`}
          icon={Layers}
          tone="accent"
        />
        <MetricCard
          title="Accepted tasks"
          value={summary.accepted}
          note={
            acceptanceRate !== null
              ? `${formatPercent(acceptanceRate)} acceptance rate`
              : 'All 12 mandatory gates required'
          }
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          title="Rejected / blocked"
          value={summary.rejected}
          note={
            mutationRate !== null
              ? `Mutation detection: ${formatPercent(mutationRate)}`
              : 'No mutation evidence yet'
          }
          icon={XCircle}
          tone="warning"
        />
        <MetricCard
          title="Harbor Oracle & NOP"
          value={oracleCount > 0 ? `${oraclePassing} / ${oracleCount}` : '—'}
          note={
            oracleCount > 0
              ? `Oracle=1.0 (${oraclePassing}) · NOP=0.0 (${nopZero})`
              : `Harbor ${state.project.harbor_version ?? '0.25.0'} awaiting trials`
          }
          icon={Anchor}
          tone="neutral"
        />
      </div>

      {/* Environment readiness setup callout when incomplete */}
      {!state.environment?.ready ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] text-[var(--tf-warning)]"
              aria-hidden="true"
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <strong className="block text-[13px] font-semibold text-[var(--tf-text)]">
                {state.environment?.checking
                  ? 'Checking your execution environment…'
                  : 'Workspace ready to inspect. Complete environment prerequisites to run full Docker & Harbor validation.'}
              </strong>
              <p className="mt-0.5 text-[12px] text-[var(--tf-muted)]">
                Verify the pinned Click baseline SHA, immutable validation image, Docker Linux engine, and Harbor 0.25.0.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRunLaunchDialogOpen(true)}
              disabled={RECORDED_MODE}
              title={RECORDED_MODE ? EXECUTION_UNAVAILABLE : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tf-accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--tf-accent-fg)] hover:bg-[var(--tf-accent-hover)]"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Configure run
            </button>
            <button
              type="button"
              onClick={() => setWorkflowDialogOpen(true)}
              className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface)]"
            >
              Setup guide →
            </button>
          </div>
        </div>
      ) : null}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.75fr)_minmax(300px,1fr)]">
        <div className="space-y-6 min-w-0">
          {/* Gate Outcomes Summary */}
          <Panel
            title="Validation gate outcomes"
            subtitle="Fail-closed summary across G01–G12"
            action={
              <button
                type="button"
                onClick={() => navigate('gates')}
                className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
              >
                Open Validation Lab →
              </button>
            }
          >
            <div className="grid grid-cols-3 gap-2 p-4 sm:grid-cols-4 md:grid-cols-6">
              {GATE_DEFINITIONS.map((gate) => {
                const records = state.candidates.flatMap((c) =>
                  c.gates.filter((g) => g.name === gate.id),
                );
                const passed = records.filter((g) => g.status === 'pass').length;
                const failed = records.filter(
                  (g) => g.status === 'fail' || g.status === 'infrastructure_error',
                ).length;

                return (
                  <button
                    key={gate.id}
                    type="button"
                    onClick={() => navigate('gates')}
                    className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-2.5 text-left transition-colors hover:border-[var(--tf-border-strong)] hover:bg-[var(--tf-surface-elevated)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-[var(--tf-accent)]">
                        {gate.id}
                      </span>
                      <ShieldCheck
                        className={`h-3.5 w-3.5 ${
                          failed > 0
                            ? 'text-[var(--tf-error)]'
                            : passed > 0
                              ? 'text-[var(--tf-success)]'
                              : 'text-[var(--tf-muted)]'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="mt-1 truncate text-[11px] font-medium text-[var(--tf-text)]">
                      {gate.name}
                    </div>
                    <div className="mt-1.5 font-mono text-[10px] text-[var(--tf-muted)] tabular-nums">
                      {records.length === 0 ? 'Not run' : `${passed}P / ${failed}F`}
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>

          {/* Recent Generation Runs */}
          <Panel
            title="Recent generation runs"
            subtitle="Execution duration, requested count, and acceptance outcomes"
            action={
              <button
                type="button"
                onClick={() => navigate('runs')}
                className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
              >
                View all runs →
              </button>
            }
          >
            {state.runs.length === 0 ? (
              <EmptyState
                icon={Play}
                title="Your first run starts here"
                description="Generate a candidate from the pinned repository. Its progress, durations, and validation outcomes will appear here automatically."
                action={
                  <button
                    type="button"
                    onClick={() => setWorkflowDialogOpen(true)}
                    className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3.5 py-2 text-[12px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface)]"
                  >
                    Open workflow guide ↗
                  </button>
                }
              />
            ) : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Recent generation runs">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Recent generation runs</caption>
                  <thead>
                    <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                      <th scope="col" className="px-4 py-2.5 font-medium">Run ID</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Accepted / Req</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tf-border)] text-[12.5px]">
                    {state.runs.slice(0, 5).map((run) => (
                      <tr key={run.run_id} className="hover:bg-[var(--tf-surface-elevated)]/60">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setRunFilter(run.run_id);
                              navigate('candidates');
                            }}
                            className="font-mono text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
                          >
                            {run.run_id}
                          </button>
                          <div className="text-[11px] text-[var(--tf-muted)]">
                            {formatTimestamp(run.started_at)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={run.status} />
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] tabular-nums">
                          {run.accepted} / {run.requested}
                          {run.mock ? ' · mock' : ''}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[var(--tf-muted)]">
                          {formatDuration(run.duration_seconds)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {/* Candidate Outcomes */}
          <Panel
            title="Candidate outcomes"
            subtitle="Transparent decision and exported artifact status for each candidate"
            action={
              <button
                type="button"
                onClick={() => navigate('candidates')}
                className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
              >
                Explore candidates →
              </button>
            }
          >
            {state.candidates.length === 0 ? (
              <EmptyState
                icon={FileArchive}
                title="No candidates evaluated yet"
                description="There are no accepted tasks, mutation scores, or Harbor rewards to report. New evidence will appear as your pipeline executes."
              />
            ) : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Candidate outcomes">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Candidate outcomes</caption>
                  <thead>
                    <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                      <th scope="col" className="px-4 py-2.5 font-medium">Candidate</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Outcome</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Mode</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Gates</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tf-border)] text-[12.5px]">
                    {state.candidates.slice(0, 5).map((c) => {
                      const passed = c.gates.filter((g) => g.status === 'pass').length;
                      return (
                        <tr key={`${c.id}-${c.attempt}`} className="hover:bg-[var(--tf-surface-elevated)]/60">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedCandidate(c)}
                              className="text-left font-medium text-[var(--tf-text)] hover:text-[var(--tf-accent)] hover:underline"
                            >
                              {c.title}
                            </button>
                            <div className="font-mono text-[11px] text-[var(--tf-muted)]">
                              {c.id} · {c.family}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={c.status} />
                          </td>
                          <td className="px-4 py-3">
                            <Chip tone={c.mock ? 'warning' : 'accent'}>
                              {c.mock ? 'Mock' : 'Live'}
                            </Chip>
                          </td>
                          <td className="px-4 py-3 font-mono text-[12px] text-[var(--tf-muted)] tabular-nums">
                            {passed} / 12
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        {/* Right Sidebar Stack */}
        <div className="space-y-6 min-w-0">
          {/* Repository & AI Runtime Identity */}
          <Panel
            title="Workspace & AI context"
            subtitle="Pinned target and active local runtime"
            action={
              <button
                type="button"
                onClick={() => navigate('repository')}
                className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
              >
                Inspect →
              </button>
            }
          >
            <div className="p-5 space-y-3 text-[12px]">
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] text-[var(--tf-secondary)]">
                  <FolderGit2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--tf-text)] truncate">
                    {repoShortName(state.project.repository_url)}
                  </div>
                  <div className="text-[11px] text-[var(--tf-muted)]">
                    Target Python repository
                  </div>
                </div>
              </div>

              <dl className="divide-y divide-[var(--tf-border)] border-t border-[var(--tf-border)] pt-2">
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">Baseline SHA</dt>
                  <dd className="font-mono text-[var(--tf-text)]">{shortSha(state.project.baseline)}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">Approval</dt>
                  <dd className="text-[var(--tf-text)] capitalize">{state.project.baseline_status}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">AI provider</dt>
                  <dd className="font-mono text-[var(--tf-text)]">{state.project.provider}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">Active model</dt>
                  <dd className="font-mono text-[var(--tf-accent)]">
                    {localAI?.settings.model ?? state.project.model}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">Harbor version</dt>
                  <dd className="font-mono text-[var(--tf-text)]">
                    {state.project.harbor_version ?? '0.25.0'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">Exported packages</dt>
                  <dd className="font-mono text-[var(--tf-text)]">{summary.accepted} accepted</dd>
                </div>
              </dl>
            </div>
          </Panel>

          {/* Environment Checks */}
          <Panel
            title="Environment readiness"
            subtitle="Prerequisites verified by the local server"
            action={
              <Chip tone={state.environment?.ready ? 'accent' : 'neutral'}>
                {state.environment?.checking
                  ? 'Checking…'
                  : `${envReadyCount}/${envEntries.length} ready`}
              </Chip>
            }
          >
            <div className="divide-y divide-[var(--tf-border)] px-5 py-2">
              {envEntries.length === 0 ? (
                <p className="py-5 text-center text-[12px] text-[var(--tf-muted)]">
                  {state.environment?.checking
                    ? 'Inspecting Python, Git, Docker, and Harbor…'
                    : 'Run `taskforge doctor --json` to verify prerequisites.'}
                </p>
              ) : (
                envEntries.map(([name, check]) => (
                  <div key={name} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium capitalize text-[var(--tf-text)]">
                        {name}
                      </div>
                      <div className="truncate text-[11px] text-[var(--tf-muted)]">
                        {check.detail || check.version || check.status || check.mode || (check.ok ? 'Available' : 'Setup needed')}
                      </div>
                    </div>
                    <StatusBadge
                      status={check.ok ? 'pass' : 'blocked'}
                      label={check.ok ? 'Ready' : 'Needed'}
                    />
                  </div>
                ))
              )}
            </div>
          </Panel>

          {/* Latest Errors & Warnings */}
          <Panel
            title="Latest errors & warnings"
            subtitle="Recent gate failures or infrastructure blocks"
            action={
              <button
                type="button"
                onClick={() => navigate('console')}
                className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
              >
                Logs →
              </button>
            }
          >
            {latestErrors.length === 0 ? (
              <div className="px-5 py-6 text-center text-[12px] text-[var(--tf-muted)]">
                No recent gate failures or infrastructure errors recorded.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--tf-border)] px-5 py-1">
                {latestErrors.map((err, i) => (
                  <li key={i} className="py-2.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[var(--tf-text)]">
                        {err.candidateId} · {err.gate}
                      </span>
                      <StatusBadge status={err.status} />
                    </div>
                    <p className="mt-1 text-[11.5px] text-[var(--tf-muted)]">{err.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Local AI Quick Card */}
          <Panel
            title="Local inference status"
            subtitle="Ollama endpoint & hardware telemetry"
            action={
              <button
                type="button"
                onClick={() => navigate('local-ai')}
                className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
              >
                Configure →
              </button>
            }
          >
            <div className="p-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Cpu className="h-4 w-4 shrink-0 text-[var(--tf-secondary)]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="truncate font-mono text-[12px] text-[var(--tf-text)]">
                    {localAI?.status.endpoint ?? 'http://127.0.0.1:11434'}
                  </div>
                  <div className="text-[11px] text-[var(--tf-muted)]">
                    {localAI?.status.installed_models.length ?? 0} model(s) installed
                  </div>
                </div>
              </div>
              <StatusBadge
                status={
                  localAI?.checking
                    ? 'running'
                    : localAI?.status.ready
                      ? 'pass'
                      : localAI?.status.reachable
                        ? 'blocked'
                        : 'not_run'
                }
                label={
                  localAI?.checking
                    ? 'Probing'
                    : localAI?.status.ready
                      ? 'Ready'
                      : localAI?.status.reachable
                        ? 'Model missing'
                        : 'Offline'
                }
              />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
