import { AlertTriangle, CheckCircle2, Dna, Percent } from 'lucide-react';
import type { WorkspaceState } from '../../api/types';
import { EmptyState, MetricCard, Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatPercent } from '../../lib/format';
import { useStudio } from '../../state/StudioContext';

export function MutationView({ state }: { state: WorkspaceState | undefined }) {
  const { setSelectedCandidate } = useStudio();
  const total = state?.summary.mutation_total ?? 0;
  const killed = state?.summary.mutation_killed ?? 0;
  const surviving = Math.max(0, total - killed);
  const items = (state?.candidates ?? []).filter((c) => c.mutation_total > 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Evaluated valid mutants"
          value={total}
          note="Counted in recorded validation reports"
          icon={Dna}
          tone="accent"
        />
        <MetricCard
          title="Detected defects"
          value={killed}
          note="Behavioral failures confirmed"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          title="Surviving mutants"
          value={surviving}
          note="Block acceptance until repaired"
          icon={AlertTriangle}
          tone={surviving > 0 ? 'warning' : 'neutral'}
        />
        <MetricCard
          title="Detection rate"
          value={total > 0 ? formatPercent(killed / total) : '—'}
          note={total > 0 ? 'Across evaluated valid mutants' : 'No mutation evidence yet'}
          icon={Percent}
          tone="neutral"
        />
      </div>

      <Panel
        title="Mutation evidence"
        subtitle="Selected mutants check test suite sensitivity against plausible defects (kept separate from Harbor rewards)"
      >
        {items.length === 0 ? (
          <EmptyState
            icon={Dna}
            title="No mutation results recorded"
            description="After a reference implementation passes G06/G07, the validator evaluates 3–5 plausible incorrect variants against baseline."
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Mutation test results">
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Mutation test results</caption>
              <thead>
                <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                  <th scope="col" className="px-5 py-3 font-medium">Candidate</th>
                  <th scope="col" className="px-5 py-3 font-medium">Valid mutants</th>
                  <th scope="col" className="px-5 py-3 font-medium">Detected</th>
                  <th scope="col" className="px-5 py-3 font-medium">Mutation score</th>
                  <th scope="col" className="px-5 py-3 font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tf-border)] text-[12.5px]">
                {items.map((c) => (
                  <tr key={`${c.id}:${c.attempt}`} className="hover:bg-[var(--tf-surface-elevated)]/60">
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedCandidate(c)}
                        className="text-left font-medium text-[var(--tf-text)] hover:text-[var(--tf-accent)] hover:underline"
                      >
                        {c.title}
                      </button>
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums">{c.mutation_total}</td>
                    <td className="px-5 py-3 font-mono tabular-nums">{c.mutation_killed}</td>
                    <td className="px-5 py-3 font-mono tabular-nums">
                      {formatPercent(c.mutation_score)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
