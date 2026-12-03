import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { RefreshCw, Radio, Split, Terminal } from 'lucide-react';
import { derivePipelineStages } from '../../api/fixtures';
import type { PipelineStageId, PipelineStageState, WorkspaceState } from '../../api/types';
import { Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { formatDuration } from '../../lib/format';
import { useRunEventStream } from '../../state/useWorkspaceData';
import { useStudio } from '../../state/StudioContext';

interface StageNodeData extends Record<string, unknown> {
  stage: PipelineStageState;
  selected: boolean;
}

function PipelineStageNode({ data }: NodeProps<Node<StageNodeData>>) {
  const { stage, selected } = data;
  const borderClass =
    stage.status === 'completed'
      ? 'border-[var(--tf-success-border)]'
      : stage.status === 'running'
        ? 'border-[var(--tf-running)]'
        : stage.status === 'failed' || stage.status === 'rejected'
          ? 'border-[var(--tf-error-border)]'
          : stage.status === 'blocked'
            ? 'border-[var(--tf-warning-border)]'
            : 'border-[var(--tf-border-strong)]';

  return (
    <div
      className={`w-[210px] rounded-xl border bg-[var(--tf-surface)] px-3.5 py-3 shadow-md transition-colors ${borderClass} ${
        selected ? 'ring-2 ring-[var(--tf-accent)]' : ''
      }`}
    >
      <Handle type="target" position={Position.Left} className="!bg-[var(--tf-accent)] !w-2 !h-2" />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold text-[var(--tf-muted)]">
          STAGE {String(stage.order).padStart(2, '0')}
        </span>
        <StatusBadge status={stage.status} />
      </div>
      <div className="mt-1.5 text-[12.5px] font-semibold text-[var(--tf-text)] leading-snug">
        {stage.label}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-[var(--tf-muted)]">
        <span>{formatDuration(stage.durationSeconds)}</span>
        {stage.independentGroup ? (
          <span className="text-[var(--tf-secondary)]">Isolated</span>
        ) : null}
      </div>
      <Handle type="source" position={Position.Right} className="!bg-[var(--tf-accent)] !w-2 !h-2" />
    </div>
  );
}

const nodeTypes = { stageNode: PipelineStageNode };

const POSITIONS: Record<PipelineStageId, { x: number; y: number }> = {
  repository_analysis: { x: 0, y: 120 },
  candidate_discovery: { x: 260, y: 120 },
  candidate_ranking: { x: 520, y: 120 },
  specification_generation: { x: 780, y: 120 },
  test_generation: { x: 1050, y: 20 },
  patch_generation: { x: 1050, y: 220 },
  deterministic_validation: { x: 1320, y: 120 },
  mutation_testing: { x: 1580, y: 120 },
  harbor_evaluation: { x: 1840, y: 120 },
  final_export: { x: 2100, y: 120 },
};

const EDGE_PAIRS: Array<[PipelineStageId, PipelineStageId]> = [
  ['repository_analysis', 'candidate_discovery'],
  ['candidate_discovery', 'candidate_ranking'],
  ['candidate_ranking', 'specification_generation'],
  ['specification_generation', 'test_generation'],
  ['specification_generation', 'patch_generation'],
  ['test_generation', 'deterministic_validation'],
  ['patch_generation', 'deterministic_validation'],
  ['deterministic_validation', 'mutation_testing'],
  ['mutation_testing', 'harbor_evaluation'],
  ['harbor_evaluation', 'final_export'],
];

export function PipelineStudioView({
  state,
  onStreamRefresh,
}: {
  state: WorkspaceState | undefined;
  onStreamRefresh: () => void;
}) {
  const { demoMode } = useStudio();
  const candidates = useMemo(() => state?.candidates ?? [], [state?.candidates]);
  const [selectedCandidateKey, setSelectedCandidateKey] = useState<string>('');
  const [selectedStageId, setSelectedStageId] = useState<PipelineStageId>('specification_generation');

  const selectedCandidate = useMemo(() => {
    if (!candidates.length) return null;
    return (
      candidates.find((c) => `${c.id}:${c.attempt}` === selectedCandidateKey) ?? candidates[0] ?? null
    );
  }, [candidates, selectedCandidateKey]);

  const activeRun = state?.runs.find((r) => r.status === 'running') ?? null;

  const handleStreamEvent = useCallback(() => {
    onStreamRefresh();
  }, [onStreamRefresh]);

  const { streamStatus, reconnect } = useRunEventStream(
    activeRun?.run_id ?? null,
    Boolean(activeRun) && !demoMode,
    handleStreamEvent,
  );

  const stages = useMemo(
    () => derivePipelineStages(state ?? null, selectedCandidate),
    [state, selectedCandidate],
  );

  useEffect(() => {
    if (!stages.some((s) => s.id === selectedStageId)) {
      setSelectedStageId('repository_analysis');
    }
  }, [stages, selectedStageId]);

  const selectedStage = stages.find((s) => s.id === selectedStageId) ?? stages[0]!;

  const nodes = useMemo<Array<Node<StageNodeData>>>(
    () =>
      stages.map((stage) => ({
        id: stage.id,
        type: 'stageNode',
        position: POSITIONS[stage.id],
        data: { stage, selected: stage.id === selectedStageId },
      })),
    [stages, selectedStageId],
  );

  const edges = useMemo<Edge[]>(
    () =>
      EDGE_PAIRS.map(([source, target]) => {
        const srcStage = stages.find((s) => s.id === source);
        const active = srcStage?.status === 'running';
        const completed = srcStage?.status === 'completed';
        return {
          id: `${source}->${target}`,
          source,
          target,
          animated: active,
          style: {
            stroke: completed ? '#34d399' : active ? '#60a5fa' : '#3a3a46',
            strokeWidth: 2,
          },
        };
      }),
    [stages],
  );

  return (
    <div className="space-y-6">
      {/* Controls & Stream Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="pipeline-candidate-select" className="text-[12px] font-medium text-[var(--tf-muted)]">
              Inspect candidate:
            </label>
            <select
              id="pipeline-candidate-select"
              value={selectedCandidate ? `${selectedCandidate.id}:${selectedCandidate.attempt}` : ''}
              onChange={(e) => setSelectedCandidateKey(e.target.value)}
              disabled={!candidates.length}
              className="h-8 max-w-[340px] rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-2.5 text-[12px] text-[var(--tf-text)]"
            >
              {candidates.length === 0 ? (
                <option value="">No candidates recorded yet</option>
              ) : (
                candidates.map((c) => (
                  <option key={`${c.id}:${c.attempt}`} value={`${c.id}:${c.attempt}`}>
                    {c.id} · {c.title} ({c.status})
                  </option>
                ))
              )}
            </select>
          </div>
          <Chip tone="secondary">
            <Split className="h-3 w-3" aria-hidden="true" />
            Test &amp; Patch generation strictly isolated
          </Chip>
        </div>

        <div className="flex items-center gap-2 text-[12px]">
          <span className="inline-flex items-center gap-1.5 text-[var(--tf-muted)]">
            <Radio
              className={`h-3.5 w-3.5 ${
                streamStatus.connected
                  ? 'text-[var(--tf-success)]'
                  : streamStatus.reconnecting
                    ? 'text-[var(--tf-running)] animate-pulse'
                    : 'text-[var(--tf-muted)]'
              }`}
              aria-hidden="true"
            />
            {activeRun
              ? streamStatus.connected
                ? `SSE connected (${activeRun.run_id})`
                : streamStatus.reconnecting
                  ? `Reconnecting stream (attempt ${streamStatus.attempt})…`
                  : 'Polling /api/state every 5s (SSE endpoint unavailable)'
              : 'Idle · tracking /api/state'}
          </span>
          {activeRun && !streamStatus.connected ? (
            <button
              type="button"
              onClick={reconnect}
              className="inline-flex items-center gap-1 rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--tf-text)]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Reconnect stream
            </button>
          ) : null}
        </div>
      </div>

      {/* Interactive React Flow Graph */}
      <Panel
        title="Ten-stage execution graph"
        subtitle="Click any stage node to inspect execution status, duration, repair attempts, logs, and artifact metadata"
      >
        <div className="h-[370px] w-full">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => setSelectedStageId(node.id as PipelineStageId)}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            nodesDraggable={false}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} size={1} color="var(--tf-border)" />
            <Controls showInteractive={false} />
            <MiniMap zoomable pannable nodeStrokeWidth={2} />
          </ReactFlow>
        </div>
      </Panel>

      {/* Accessible Stage List + Selected Stage Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,1.25fr)]">
        <Panel
          title="Stage breakdown"
          subtitle="Keyboard-accessible view of all 10 pipeline stages"
        >
          <div className="divide-y divide-[var(--tf-border)]">
            {stages.map((stage) => {
              const isSelected = stage.id === selectedStageId;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setSelectedStageId(stage.id)}
                  aria-current={isSelected ? 'step' : undefined}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-[var(--tf-accent-muted)]'
                      : 'hover:bg-[var(--tf-surface-elevated)]/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[var(--tf-accent)]">
                        {String(stage.order).padStart(2, '0')}
                      </span>
                      <span className="truncate text-[13px] font-medium text-[var(--tf-text)]">
                        {stage.label}
                      </span>
                      {stage.independentGroup ? (
                        <Chip tone="secondary">Isolated</Chip>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-[11px] text-[var(--tf-muted)]">
                      {formatDuration(stage.durationSeconds)}
                    </span>
                    <StatusBadge status={stage.status} />
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel
          title={`Stage ${String(selectedStage.order).padStart(2, '0')}: ${selectedStage.label}`}
          subtitle={selectedStage.description}
          action={<StatusBadge status={selectedStage.status} />}
        >
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3">
                <div className="text-[11px] text-[var(--tf-muted)]">Status</div>
                <div className="mt-1 font-mono text-[13px] font-semibold text-[var(--tf-text)] capitalize">
                  {selectedStage.status}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3">
                <div className="text-[11px] text-[var(--tf-muted)]">Duration</div>
                <div className="mt-1 font-mono text-[13px] font-semibold text-[var(--tf-text)]">
                  {formatDuration(selectedStage.durationSeconds)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3">
                <div className="text-[11px] text-[var(--tf-muted)]">Repair attempts</div>
                <div className="mt-1 font-mono text-[13px] font-semibold text-[var(--tf-text)]">
                  {selectedStage.repairAttempts}
                </div>
              </div>
            </div>

            {selectedStage.errorDetail ? (
              <div
                role="alert"
                className="rounded-lg border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] px-3.5 py-2.5 text-[12px] text-[var(--tf-error)]"
              >
                <strong className="block font-semibold">Error / rejection detail</strong>
                <p className="mt-0.5">{selectedStage.errorDetail}</p>
              </div>
            ) : null}

            {Object.keys(selectedStage.artifactMetadata).length > 0 ? (
              <div>
                <h3 className="text-[12px] font-semibold text-[var(--tf-text)] mb-2">
                  Artifact metadata
                </h3>
                <dl className="divide-y divide-[var(--tf-border)] rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] px-3.5">
                  {Object.entries(selectedStage.artifactMetadata).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 py-2 text-[12px]">
                      <dt className="font-mono text-[var(--tf-muted)]">{k}</dt>
                      <dd className="font-mono text-[var(--tf-text)] break-all text-right">
                        {v === null || v === undefined ? '—' : String(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            <div>
              <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--tf-text)] mb-2">
                <Terminal className="h-3.5 w-3.5 text-[var(--tf-muted)]" aria-hidden="true" />
                Stage logs
              </h3>
              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-canvas)] p-3 font-mono text-[11.5px] text-[var(--tf-text)] space-y-1">
                {selectedStage.logs.length > 0 ? (
                  selectedStage.logs.map((line, i) => <div key={i}>{line}</div>)
                ) : (
                  <div className="text-[var(--tf-muted)]">No logs recorded for this stage yet.</div>
                )}
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
