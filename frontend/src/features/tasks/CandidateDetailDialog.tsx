import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileCode2, Lock, ShieldCheck } from 'lucide-react';
import { getTaskArtifacts } from '../../api/client';
import { createDemoArtifactData } from '../../api/fixtures';
import type { TaskArtifactData } from '../../api/types';
import { CodeViewer } from '../../components/ui/CodeViewer';
import { NativeDialog } from '../../components/ui/Dialog';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { attemptNumber, formatPercent } from '../../lib/format';
import { GATE_DEFINITIONS } from '../../lib/gates';
import { useStudio } from '../../state/StudioContext';

export function CandidateDetailDialog() {
  const { selectedCandidate, setSelectedCandidate, demoMode } = useStudio();
  const [tab, setTab] = useState<'evidence' | 'artifacts'>('evidence');

  const artifactQuery = useQuery<TaskArtifactData | null>({
    queryKey: ['task-artifacts', selectedCandidate?.id],
    queryFn: () =>
      selectedCandidate ? getTaskArtifacts(selectedCandidate.id) : Promise.resolve(null),
    enabled: Boolean(selectedCandidate) && tab === 'artifacts' && !demoMode,
    retry: false,
  });

  if (!selectedCandidate) {
    return (
      <NativeDialog
        id="candidate-dialog"
        open={false}
        onClose={() => setSelectedCandidate(null)}
        eyebrow="CANDIDATE EVIDENCE"
        title="Candidate details"
        className="candidate-dialog"
      >
        <div id="candidate-detail" />
      </NativeDialog>
    );
  }

  const c = selectedCandidate;
  const passedCount = c.gates.filter((g) => g.status === 'pass').length;
  const artifacts = demoMode ? createDemoArtifactData(c) : artifactQuery.data;

  return (
    <NativeDialog
      id="candidate-dialog"
      open={Boolean(selectedCandidate)}
      onClose={() => {
        setSelectedCandidate(null);
        setTab('evidence');
      }}
      eyebrow="CANDIDATE EVIDENCE & ARTIFACT INSPECTOR"
      title={c.title || c.id}
      className="candidate-dialog"
    >
      <div id="candidate-detail" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={c.status} />
            <Chip tone={c.mock ? 'warning' : 'accent'}>
              {c.mock ? 'Mock generation' : 'Live generation'}
            </Chip>
            <Chip>{c.family || 'Uncategorized'}</Chip>
          </div>

          <div role="tablist" aria-label="Inspector sections" className="flex rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-0.5 text-[12px]">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'evidence'}
              onClick={() => setTab('evidence')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium ${
                tab === 'evidence'
                  ? 'bg-[var(--tf-surface)] text-[var(--tf-text)]'
                  : 'text-[var(--tf-muted)]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Gates &amp; Provenance
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'artifacts'}
              onClick={() => setTab('artifacts')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium ${
                tab === 'artifacts'
                  ? 'bg-[var(--tf-surface)] text-[var(--tf-text)]'
                  : 'text-[var(--tf-muted)]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              Artifact Inspector
            </button>
          </div>
        </div>

        <p className="text-[13px] text-[var(--tf-muted)]">
          {c.rationale || 'No candidate rationale recorded.'}
        </p>

        {tab === 'evidence' ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3.5">
                <span className="text-[11px] text-[var(--tf-muted)]">Gates passed</span>
                <strong className="mt-1 block font-mono text-[18px] text-[var(--tf-text)]">
                  {passedCount} / 12
                </strong>
              </div>
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3.5">
                <span className="text-[11px] text-[var(--tf-muted)]">Mutation score</span>
                <strong className="mt-1 block font-mono text-[18px] text-[var(--tf-text)]">
                  {formatPercent(c.mutation_score)}
                </strong>
              </div>
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3.5">
                <span className="text-[11px] text-[var(--tf-muted)]">Generation attempt</span>
                <strong className="mt-1 block font-mono text-[18px] text-[var(--tf-text)]">
                  {attemptNumber(c.attempt)}
                </strong>
              </div>
            </div>

            <section className="space-y-3">
              <h3 className="text-[14px] font-semibold text-[var(--tf-text)]">
                Quality gate evidence
              </h3>
              {c.gates.length === 0 ? (
                <p className="text-[12px] text-[var(--tf-muted)]">
                  Validation has not recorded any gates yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--tf-border)]" tabIndex={0} role="region" aria-label="Candidate quality gate evidence">
                  <table className="w-full text-left border-collapse">
                    <caption className="sr-only">Candidate quality gate evidence</caption>
                    <thead>
                      <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                        <th scope="col" className="px-3 py-2 font-medium">Gate</th>
                        <th scope="col" className="px-3 py-2 font-medium">Status</th>
                        <th scope="col" className="px-3 py-2 font-medium">Expected / Actual</th>
                        <th scope="col" className="px-3 py-2 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--tf-border)] text-[12px]">
                      {c.gates.map((gate) => {
                        const def = GATE_DEFINITIONS.find((d) => d.id === gate.name);
                        return (
                          <tr key={gate.name}>
                            <td className="px-3 py-2.5 align-top">
                              <span className="font-mono font-semibold text-[var(--tf-text)]">
                                {gate.name}
                              </span>
                              <div className="text-[11px] text-[var(--tf-muted)]">{def?.name ?? ''}</div>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <StatusBadge status={gate.status} />
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <div className="text-[var(--tf-text)]">
                                {gate.expected || 'Not recorded'}
                              </div>
                              <div className="text-[11px] text-[var(--tf-muted)]">
                                {gate.actual || 'Not run'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-top text-[var(--tf-muted)]">
                              {gate.reason || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <dl className="divide-y divide-[var(--tf-border)] rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] px-4 text-[12px]">
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--tf-muted)]">Candidate ID</dt>
                <dd className="font-mono text-[var(--tf-text)]">{c.id}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--tf-muted)]">Run</dt>
                <dd className="font-mono text-[var(--tf-text)]">{c.run_id}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--tf-muted)]">Baseline</dt>
                <dd className="font-mono text-[var(--tf-text)] break-all">
                  {c.baseline ?? 'Not recorded'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--tf-muted)]">Artifact SHA-256</dt>
                <dd className="font-mono text-[var(--tf-text)] break-all">
                  {c.artifact_hash ?? 'Not recorded'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--tf-muted)]">Oracle reward</dt>
                <dd className="font-mono text-[var(--tf-text)]">
                  {c.oracle_reward ?? 'Not recorded'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[var(--tf-muted)]">NOP reward</dt>
                <dd className="font-mono text-[var(--tf-text)]">
                  {c.nop_reward ?? 'Not recorded'}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-subtle)] p-3 text-[12px] text-[var(--tf-muted)]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tf-secondary)]" aria-hidden="true" />
              <span>
                Private bundle files (hidden verifier tests, reference solutions, and raw review transcripts) obey backend authorization policies and are never exposed to evaluated agents. All displayed content is rendered as inert text.
              </span>
            </div>

            {artifactQuery.isLoading ? (
              <p className="py-6 text-center text-[12.5px] text-[var(--tf-muted)]">
                Loading permitted task artifacts…
              </p>
            ) : !artifacts ? (
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-4 space-y-2 text-[12.5px]">
                <strong className="block text-[var(--tf-text)]">
                  Detailed bundle artifacts restricted on read-only server
                </strong>
                <p className="text-[var(--tf-muted)]">
                  The current read-only `/api/state` projection intentionally omits raw `bundle.json` contents to preserve evidence privacy. Recorded provenance checksum:
                </p>
                <code className="block rounded bg-[var(--tf-canvas)] p-2.5 font-mono text-[11.5px] text-[var(--tf-text)] break-all">
                  artifact_sha256 = {c.artifact_hash ?? 'unavailable'}
                </code>
              </div>
            ) : (
              <div className="space-y-4">
                {artifacts.instruction_md ? (
                  <CodeViewer
                    title="instruction.md"
                    content={artifacts.instruction_md}
                    filename={`${c.id}-instruction.md`}
                  />
                ) : null}

                {artifacts.specification ? (
                  <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-4 space-y-3 text-[12.5px]">
                    <h4 className="font-semibold text-[var(--tf-text)]">
                      Structured Specification &amp; Acceptance Criteria
                    </h4>
                    <p className="text-[var(--tf-muted)]">{artifacts.specification.problem}</p>
                    <ul className="space-y-1.5">
                      {artifacts.specification.criteria.map((ac) => (
                        <li key={ac.id} className="flex gap-2">
                          <span className="font-mono font-semibold text-[var(--tf-accent)]">
                            {ac.id}
                          </span>
                          <span className="text-[var(--tf-text)]">{ac.behavior}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {artifacts.permitted_test_preview ? (
                  <CodeViewer
                    title="Authorized feature test preview"
                    content={artifacts.permitted_test_preview}
                    filename={`${c.id}-test_preview.py`}
                  />
                ) : null}

                {artifacts.permitted_patch_preview ? (
                  <CodeViewer
                    title="Authorized reference patch diff preview"
                    content={artifacts.permitted_patch_preview}
                    filename={`${c.id}-patch_preview.diff`}
                    diffMode
                  />
                ) : null}

                {artifacts.checksums ? (
                  <CodeViewer
                    title="Checksums & Harbor provenance"
                    content={JSON.stringify(
                      {
                        checksums: artifacts.checksums,
                        provenance: artifacts.provenance,
                        harbor_metadata: artifacts.harbor_metadata,
                      },
                      null,
                      2,
                    )}
                    filename={`${c.id}-provenance.json`}
                  />
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>
    </NativeDialog>
  );
}
