import { useMemo, useState } from 'react';
import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { formatDuration } from '../../lib/format';
import { GATE_DEFINITIONS } from '../../lib/gates';
import { useStudio } from '../../state/StudioContext';

export function ValidationLabView({ state }: { state: WorkspaceState | undefined }) {
  const { setSelectedCandidate } = useStudio();
  const candidates = useMemo(() => state?.candidates ?? [], [state?.candidates]);
  const [selectedId, setSelectedId] = useState<string>('');

  const activeCandidate = useMemo(() => {
    if (!candidates.length) return null;
    return candidates.find((c) => `${c.id}:${c.attempt}` === selectedId) ?? candidates[0] ?? null;
  }, [candidates, selectedId]);

  const rejectedOrBlocked = useMemo(
    () => candidates.filter((c) => c.status === 'rejected' || c.status === 'blocked'),
    [candidates],
  );

  return (
    <div className="space-y-6">
      {/* 12-Gate Overview Contract Grid */}
      <Panel
        title="The acceptance contract (G01–G12)"
        subtitle="Missing, skipped, or incomplete gates cannot qualify a task. Infrastructure errors stay strictly separate from behavioral failures."
        action={<Chip tone="accent">Fail closed</Chip>}
      >
        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {GATE_DEFINITIONS.map((def) => {
            const records = candidates.flatMap((c) =>
              c.gates.filter((g) => g.name === def.id),
            );
            const passed = records.filter((g) => g.status === 'pass').length;
            const behavioralFailed = records.filter((g) => g.status === 'fail').length;
            const infraErrored = records.filter((g) => g.status === 'infrastructure_error').length;
            const unexecuted = records.length - passed - behavioralFailed - infraErrored;

            return (
              <article
                key={def.id}
                className="rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[var(--tf-accent)]">
                      {def.id}
                    </span>
                    <Chip>{def.category}</Chip>
                  </div>
                  <h3 className="mt-2 text-[13px] font-semibold text-[var(--tf-text)]">
                    {def.name}
                  </h3>
                  <p className="mt-1 text-[11.5px] text-[var(--tf-muted)]">{def.description}</p>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--tf-border)] pt-2.5 font-mono text-[11px]">
                  <span className="text-[var(--tf-success)]">{passed} pass</span>
                  <span className="text-[var(--tf-error)]">{behavioralFailed} fail</span>
                  {infraErrored > 0 ? (
                    <span className="text-[var(--tf-warning)]">{infraErrored} infra</span>
                  ) : null}
                  <span className="text-[var(--tf-muted)]">{unexecuted} pending</span>
                </div>
              </article>
            );
          })}
        </div>
      </Panel>

      {/* Per-candidate 12-Gate Matrix */}
      <Panel
        title="Candidate gate execution trace"
        subtitle="Inspect expected vs. actual outcomes, durations, and failure categories for a candidate"
        action={
          candidates.length > 0 ? (
            <select
              aria-label="Select candidate for gate inspection"
              value={activeCandidate ? `${activeCandidate.id}:${activeCandidate.attempt}` : ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-8 max-w-xs rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-2.5 text-[12px] text-[var(--tf-text)]"
            >
              {candidates.map((c) => (
                <option key={`${c.id}:${c.attempt}`} value={`${c.id}:${c.attempt}`}>
                  {c.id} · {c.status}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        {!activeCandidate ? (
          <EmptyState
            icon={ShieldCheck}
            title="No validation traces recorded"
            description="Run validation on a generated candidate to inspect per-gate durations, expected vs. actual outcomes, and failure categories."
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Per-candidate gate matrix">
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Per-candidate quality gate matrix</caption>
              <thead>
                <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                  <th scope="col" className="px-4 py-2.5 font-medium">Gate</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Failure Class</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Expected</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Actual</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Duration</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Reason / Logs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tf-border)] text-[12px]">
                {GATE_DEFINITIONS.map((def) => {
                  const gate = activeCandidate.gates.find((g) => g.name === def.id);
                  const status = gate?.status ?? 'not_run';
                  const failureClass =
                    status === 'infrastructure_error'
                      ? 'Infrastructure error'
                      : status === 'fail'
                        ? 'Behavioral failure'
                        : status === 'pass'
                          ? 'Verified'
                          : 'Unexecuted';

                  return (
                    <tr key={def.id} className="hover:bg-[var(--tf-surface-elevated)]/50">
                      <td className="px-4 py-3 align-top">
                        <span className="font-mono font-semibold text-[var(--tf-text)]">
                          {def.id}
                        </span>
                        <div className="text-[11px] text-[var(--tf-muted)]">{def.name}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge status={status} />
                      </td>
                      <td className="px-4 py-3 align-top text-[11.5px]">
                        <span
                          className={
                            status === 'infrastructure_error'
                              ? 'font-semibold text-[var(--tf-warning)]'
                              : status === 'fail'
                                ? 'font-semibold text-[var(--tf-error)]'
                                : 'text-[var(--tf-muted)]'
                          }
                        >
                          {failureClass}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top text-[var(--tf-muted)]">
                        {gate?.expected || def.expectedOutcome}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-[11.5px] text-[var(--tf-text)]">
                        {gate?.actual || 'Not run'}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-[11.5px] text-[var(--tf-muted)]">
                        {formatDuration(gate?.duration)}
                      </td>
                      <td className="px-4 py-3 align-top text-[var(--tf-muted)]">
                        {gate?.reason || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Rejected & Blocked Explanations */}
      <Panel
        title="Rejected & blocked candidates"
        subtitle="Audit trail explaining why non-accepted candidates were disqualified"
        action={<Chip>{rejectedOrBlocked.length} non-accepted</Chip>}
      >
        {rejectedOrBlocked.length === 0 ? (
          <EmptyState
            icon={ShieldAlert}
            title="No rejected or blocked candidates"
            description="When validation stops on a failing gate or infrastructure error, the exact gate and failure rationale appear here."
          />
        ) : (
          <div className="divide-y divide-[var(--tf-border)]">
            {rejectedOrBlocked.map((c) => {
              const failingGates = c.gates.filter(
                (g) => g.status === 'fail' || g.status === 'infrastructure_error',
              );
              return (
                <div key={`${c.id}:${c.attempt}`} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCandidate(c)}
                        className="text-left text-[13px] font-semibold text-[var(--tf-text)] hover:text-[var(--tf-accent)] hover:underline"
                      >
                        {c.title}
                      </button>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="space-y-1 pt-1">
                      {failingGates.map((fg) => (
                        <div
                          key={fg.name}
                          className="flex items-start gap-2 text-[12px] text-[var(--tf-muted)]"
                        >
                          <AlertTriangle
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              fg.status === 'infrastructure_error'
                                ? 'text-[var(--tf-warning)]'
                                : 'text-[var(--tf-error)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-mono text-[var(--tf-text)]">{fg.name}</strong> (
                            {fg.status === 'infrastructure_error'
                              ? 'Infrastructure error'
                              : 'Behavioral failure'}
                            ): {fg.reason || fg.actual || 'Stopped at gate'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCandidate(c)}
                    className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface)]"
                  >
                    Inspect details
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
