import { FileCheck2 } from 'lucide-react';
import type { WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip } from '../../components/ui/StatusBadge';
import { useStudio } from '../../state/StudioContext';

export function ProvenanceView({ state }: { state: WorkspaceState | undefined }) {
  const { setSelectedCandidate } = useStudio();
  const project = state?.project;
  const candidates = state?.candidates ?? [];

  const entries: Array<[string, string, boolean]> = [
    ['Project', project?.name || 'TaskForge AI', false],
    ['Team', project?.team || 'GB Solutions', false],
    ['Team leader', project?.leader || 'G Bharath', false],
    ['Repository', project?.repository_url || 'Unavailable', true],
    ['Baseline SHA', project?.baseline || 'Not configured', true],
    ['Baseline approval', project?.baseline_status || 'Provisional', false],
    ['Provider', project?.provider || 'Unavailable', false],
    ['Model', project?.model || 'Unavailable', true],
    ['Evaluation framework', `Harbor ${project?.harbor_version ?? '0.25.0'}`, false],
    ['Evidence handling', 'Local atomic JSON · SHA-256 binding · isolated generation stages', false],
  ];

  return (
    <div className="space-y-6">
      {state?.recording ? <Panel title="Recorded source fingerprints" subtitle="Hashes identify private source records; their contents are not published. These are not signed attestations.">
        <dl className="p-5 space-y-3 text-[12px] text-[var(--tf-text)]">
          {state.recording.source_records.map((source, index) => <div key={index}>
            <dt>{source.record} {source.run_id ?? ''}</dt>
            <dd className="font-mono break-all">{source.sha256}</dd>
          </div>)}
        </dl>
      </Panel> : null}
      <Panel
        title="Workspace configuration"
        subtitle="Configuration identifies context; execution evidence establishes results"
        action={<Chip>{project?.baseline_status || 'Provisional'}</Chip>}
      >
        <dl className="divide-y divide-[var(--tf-border)] px-5 py-2 text-[12.5px]">
          {entries.map(([key, value, mono]) => (
            <div key={key} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-4">
              <dt className="text-[var(--tf-muted)]">{key}</dt>
              <dd className={`${mono ? 'font-mono text-[12px]' : ''} text-[var(--tf-text)] break-all`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel
        title="Artifact identities"
        subtitle="SHA-256 digests bind each validation decision to its exact generated artifacts"
        action={<Chip>{candidates.length} artifacts</Chip>}
      >
        {candidates.length === 0 ? (
          <EmptyState
            icon={FileCheck2}
            title="No artifact identities yet"
            description="Each generated candidate records its baseline commit and artifact SHA-256 hash. Private tests, reference patches, and credentials are excluded from this dashboard."
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Artifact provenance">
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Artifact provenance</caption>
              <thead>
                <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                  <th scope="col" className="px-5 py-3 font-medium">Candidate</th>
                  <th scope="col" className="px-5 py-3 font-medium">Baseline</th>
                  <th scope="col" className="px-5 py-3 font-medium">Artifact SHA-256</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tf-border)] text-[12px]">
                {candidates.map((c) => (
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
                    <td className="px-5 py-3 font-mono text-[11.5px] text-[var(--tf-muted)] break-all">
                      {c.baseline ?? 'Unavailable'}
                    </td>
                    <td className="px-5 py-3 font-mono text-[11.5px] text-[var(--tf-secondary)] break-all">
                      {c.artifact_hash ?? 'Unavailable'}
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
