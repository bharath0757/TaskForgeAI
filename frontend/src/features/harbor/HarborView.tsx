import { Anchor, CheckCircle2, CircleSlash } from 'lucide-react';
import type { WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { formatDuration, formatPercent } from '../../lib/format';
import { useStudio } from '../../state/StudioContext';

export function HarborView({ state }: { state: WorkspaceState | undefined }) {
  const { setSelectedCandidate, setWorkflowDialogOpen } = useStudio();
  const candidates = state?.candidates ?? [];

  const recordedItems = candidates.filter(
    (c) =>
      (c.oracle_reward !== null && c.oracle_reward !== undefined) ||
      (c.nop_reward !== null && c.nop_reward !== undefined),
  );

  const oracleCompletedCount = candidates.filter(
    (c) => c.oracle_reward !== null && c.oracle_reward !== undefined,
  ).length;
  const nopCompletedCount = candidates.filter(
    (c) => c.nop_reward !== null && c.nop_reward !== undefined,
  ).length;

  return (
    <div className="space-y-6">
      {state?.recording?.manual_harbor_trials.length ? (
        <Panel title="Manual fixture history — excluded from generated-task counts" subtitle="Actual recorded manual-smoke trials; these do not establish generated-task acceptance.">
          <ul className="p-5 space-y-2 text-[13px] text-[var(--tf-text)]">
            {state.recording.manual_harbor_trials.map((trial) => <li key={trial.agent}>
              {trial.agent.toUpperCase()}: reward {trial.reward.toFixed(1)}; completed {trial.finished_at}.
            </li>)}
          </ul>
        </Panel>
      ) : null}
      {/* Evaluation Contract Cards (clearly distinguishing expected vs actual) */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <section className="rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--tf-success-border)] bg-[var(--tf-success-bg)] text-[var(--tf-success)]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <Chip tone={oracleCompletedCount > 0 ? 'accent' : 'neutral'}>
              {oracleCompletedCount} recorded trial(s)
            </Chip>
          </div>
          <h2 className="mt-3 text-[16px] font-semibold text-[var(--tf-text)]">Oracle agent</h2>
          <p className="mt-1 text-[12px] text-[var(--tf-muted)]">
            Applies the reference solution inside Harbor 0.25.0 and executes the trusted feature and regression verifier.
          </p>
          <div className="mt-4 flex items-baseline gap-2.5 border-t border-[var(--tf-border)] pt-3">
            <strong className="font-mono text-[22px] font-semibold text-[var(--tf-text)]">1.0</strong>
            <span className="text-[11.5px] text-[var(--tf-muted)]">
              required target reward · not an observed result
            </span>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] text-[var(--tf-secondary)]">
              <CircleSlash className="h-4 w-4" aria-hidden="true" />
            </span>
            <Chip tone={nopCompletedCount > 0 ? 'accent' : 'neutral'}>
              {nopCompletedCount} recorded trial(s)
            </Chip>
          </div>
          <h2 className="mt-3 text-[16px] font-semibold text-[var(--tf-text)]">NOP agent</h2>
          <p className="mt-1 text-[12px] text-[var(--tf-muted)]">
            Leaves the baseline unmodified. Missing feature assertions must fail legitimately with zero reward and zero exceptions.
          </p>
          <div className="mt-4 flex items-baseline gap-2.5 border-t border-[var(--tf-border)] pt-3">
            <strong className="font-mono text-[22px] font-semibold text-[var(--tf-text)]">0.0</strong>
            <span className="text-[11.5px] text-[var(--tf-muted)]">
              required target reward · not an observed result
            </span>
          </div>
        </section>
      </div>

      {/* Recorded Harbor Results */}
      <Panel
        title="Recorded Harbor 0.25.0 benchmark trials"
        subtitle="Only completed trials without trial/step exceptions qualify. Mutation results are shown separately."
        action={<Chip tone="accent">Harbor 0.25.0 · Oracle + NOP</Chip>}
      >
        {recordedItems.length === 0 ? (
          <EmptyState
            icon={Anchor}
            title="No completed Harbor evaluations yet"
            description="Harbor results appear only after Harbor 0.25.0 and Docker complete fresh Oracle and NOP trials. The manual integration smoke fixture never counts as a generated Click task."
            action={
              <button
                type="button"
                onClick={() => setWorkflowDialogOpen(true)}
                className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3.5 py-2 text-[12px] font-medium text-[var(--tf-text)]"
              >
                Open workflow guide ↗
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Recorded Harbor trials">
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Recorded Oracle and NOP rewards</caption>
              <thead>
                <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                  <th scope="col" className="px-4 py-2.5 font-medium">Candidate</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Trial status</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Oracle reward</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">NOP reward</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Gate G12</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Duration</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Mutation score (sep.)</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Verification errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tf-border)] text-[12.5px]">
                {recordedItems.map((c) => {
                  const g12 = c.gates.find((g) => g.name === 'G12');
                  const trialStatus =
                    c.harbor_trial_status ??
                    (g12?.status === 'pass'
                      ? 'complete'
                      : g12?.status === 'infrastructure_error'
                        ? 'infrastructure_error'
                        : g12?.status === 'fail'
                          ? 'fail'
                          : 'not_run');
                  return (
                    <tr key={`${c.id}:${c.attempt}`} className="hover:bg-[var(--tf-surface-elevated)]/60">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedCandidate(c)}
                          className="text-left font-medium text-[var(--tf-text)] hover:text-[var(--tf-accent)] hover:underline"
                        >
                          {c.title}
                        </button>
                        <div className="font-mono text-[11px] text-[var(--tf-muted)]">{c.id}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={trialStatus} />
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[var(--tf-text)]">
                        {c.oracle_reward ?? 'Not recorded'}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[var(--tf-text)]">
                        {c.nop_reward ?? 'Not recorded'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={g12?.status ?? 'not_run'} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[var(--tf-muted)]">
                        {formatDuration(c.harbor_duration_seconds ?? g12?.duration)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[var(--tf-muted)]">
                        {formatPercent(c.mutation_score)}
                      </td>
                      <td className="px-4 py-3 text-[11.5px] text-[var(--tf-muted)]">
                        {c.harbor_verification_error ?? g12?.reason ?? 'None'}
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
  );
}
