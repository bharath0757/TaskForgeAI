import { useState } from 'react';
import { RECORDED_MODE, EXECUTION_UNAVAILABLE } from '../../api/mode';
import { Ban, Play } from 'lucide-react';
import { ApiError, cancelGenerationRun } from '../../api/client';
import type { LocalAIResponse, WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { formatDuration, formatTimestamp } from '../../lib/format';
import { useStudio } from '../../state/StudioContext';

export function RunsView({
  state,
  localAI,
  onRefresh,
}: {
  state: WorkspaceState | undefined;
  localAI: LocalAIResponse | undefined;
  onRefresh: () => void;
}) {
  const { navigate, setRunFilter, setRunLaunchDialogOpen, setWorkflowDialogOpen, pushToast } =
    useStudio();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const runs = state?.runs ?? [];

  const handleCancel = async (runId: string) => {
    if (cancellingId) return;
    setCancellingId(runId);
    try {
      await cancelGenerationRun(localAI?.csrf_token ?? '', runId);
      pushToast({
        title: 'Cancellation requested',
        description: `Sent cancel signal for run ${runId}.`,
        tone: 'info',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Run cancellation unavailable',
        description:
          err instanceof ApiError && (err.status === 404 || err.status === 405)
            ? 'Backend cancellation endpoint (POST /api/runs/:id/cancel) is not enabled on the current server. Stop CLI runs with Ctrl+C in the terminal.'
            : err instanceof Error
              ? err.message
              : 'Cancellation failed.',
        tone: 'warning',
      });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <Panel
      title="Run history"
      subtitle="Each run retains its configuration hash, attempts, duration, and actual acceptance outcomes"
      action={
        <div className="flex items-center gap-2">
          <Chip>{runs.length} runs</Chip>
          <button
            type="button"
            onClick={() => setRunLaunchDialogOpen(true)}
            disabled={RECORDED_MODE}
            title={RECORDED_MODE ? EXECUTION_UNAVAILABLE : undefined}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tf-accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--tf-accent-fg)] hover:bg-[var(--tf-accent-hover)]"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            New run
          </button>
        </div>
      }
    >
      {runs.length === 0 ? (
        <EmptyState
          icon={Play}
          title="No generation runs yet"
          description="Configure a new generation run or run the CLI workflow in your terminal. TaskForge Studio updates automatically as evidence is written."
          action={
            <>
              <button
                type="button"
                onClick={() => setRunLaunchDialogOpen(true)}
                disabled={RECORDED_MODE}
                title={RECORDED_MODE ? EXECUTION_UNAVAILABLE : undefined}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tf-accent)] px-3.5 py-2 text-[12px] font-semibold text-[var(--tf-accent-fg)]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Configure generation run
              </button>
              <button
                type="button"
                onClick={() => setWorkflowDialogOpen(true)}
                className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3.5 py-2 text-[12px] font-medium text-[var(--tf-text)]"
              >
                Open workflow guide ↗
              </button>
            </>
          }
        />
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Generation run history">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">Generation run history</caption>
            <thead>
              <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                <th scope="col" className="px-5 py-3 font-medium">Run ID</th>
                <th scope="col" className="px-5 py-3 font-medium">Status</th>
                <th scope="col" className="px-5 py-3 font-medium">Accepted / Requested</th>
                <th scope="col" className="px-5 py-3 font-medium">Candidates</th>
                <th scope="col" className="px-5 py-3 font-medium">Duration</th>
                <th scope="col" className="px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--tf-border)] text-[12.5px]">
              {runs.map((run) => (
                <tr key={run.run_id} className="hover:bg-[var(--tf-surface-elevated)]/60">
                  <td className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRunFilter(run.run_id);
                        navigate('candidates');
                      }}
                      className="font-mono text-[12px] font-semibold text-[var(--tf-accent)] hover:underline"
                    >
                      {run.run_id}
                    </button>
                    <div className="mt-0.5 text-[11px] text-[var(--tf-muted)]">
                      {formatTimestamp(run.started_at)}
                      {run.finished_at ? <div>Completed: {formatTimestamp(run.finished_at)}</div> : null}
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={run.status} />
                  </td>
                  <td className="px-5 py-3.5 font-mono tabular-nums">
                    {run.accepted} / {run.requested}
                    {run.mock ? ' · mock' : ''}
                    {run.dry_run ? ' · dry-run' : ''}
                  </td>
                  <td className="px-5 py-3.5 font-mono tabular-nums text-[var(--tf-muted)]">
                    {run.candidate_count ?? '—'}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[var(--tf-muted)]">
                    {formatDuration(run.duration_seconds)}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRunFilter(run.run_id);
                          navigate('candidates');
                        }}
                        className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
                      >
                        Inspect tasks
                      </button>
                      {run.status === 'running' ? (
                        <button
                          type="button"
                          disabled={RECORDED_MODE || cancellingId === run.run_id}
                          onClick={() => handleCancel(run.run_id)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] px-2 py-1 text-[11px] font-medium text-[var(--tf-error)]"
                        >
                          <Ban className="h-3 w-3" aria-hidden="true" />
                          {cancellingId === run.run_id ? 'Cancelling…' : 'Cancel'}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
