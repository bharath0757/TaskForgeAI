import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Check, Copy, Pause, Play, Search, Terminal } from 'lucide-react';
import { getExecutionLogs } from '../../api/client';
import { deriveLogsFromState } from '../../api/fixtures';
import type { ExecutionLogEntry, WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip } from '../../components/ui/StatusBadge';
import { useStudio } from '../../state/StudioContext';
import { RECORDED_MODE } from '../../api/mode';

export function ExecutionConsoleView({ state }: { state: WorkspaceState | undefined }) {
  const { demoMode } = useStudio();
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [streamPaused, setStreamPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);

  const logsQuery = useQuery<ExecutionLogEntry[] | null>({
    queryKey: ['execution-logs'],
    queryFn: () => getExecutionLogs(),
    enabled: !RECORDED_MODE && !demoMode && !streamPaused,
    refetchInterval: !RECORDED_MODE && !demoMode && !streamPaused ? 5000 : false,
    retry: false,
  });

  const entries = useMemo(() => {
    if (logsQuery.data && logsQuery.data.length > 0) return logsQuery.data;
    return deriveLogsFromState(state ?? null);
  }, [logsQuery.data, state]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (stageFilter !== 'all' && entry.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        (entry.candidate_id?.toLowerCase().includes(q) ?? false) ||
        (entry.run_id?.toLowerCase().includes(q) ?? false) ||
        entry.stage.toLowerCase().includes(q)
      );
    });
  }, [entries, search, levelFilter, stageFilter]);

  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 10,
  });

  useEffect(() => {
    if (autoScroll && !streamPaused && filtered.length > 0) {
      virtualizer.scrollToIndex(filtered.length - 1, { align: 'end' });
    }
  }, [filtered.length, autoScroll, streamPaused, virtualizer]);

  const handleCopyLogs = async () => {
    const text = filtered
      .map(
        (e) =>
          `${e.timestamp} [${e.level.toUpperCase()}] [${e.stage}]${e.candidate_id ? ` (${e.candidate_id})` : ''} ${e.message}`,
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const uniqueStages = useMemo(
    () => Array.from(new Set(entries.map((e) => e.stage))),
    [entries],
  );

  return (
    <Panel
      title="Execution console"
      subtitle="Sanitized, virtualized log entries from runs, gates, and runtime checks"
      action={
        <div className="flex items-center gap-2">
          <Chip>{filtered.length} entries</Chip>
          <button
            type="button"
            onClick={() => setStreamPaused((p) => !p)}
            aria-pressed={streamPaused}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tf-text)]"
          >
            {streamPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            <span>{streamPaused ? 'Resume stream' : 'Pause stream'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLogs}
            disabled={!filtered.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tf-text)] disabled:opacity-40"
          >
            {copied ? <Check className="h-3 w-3 text-[var(--tf-success)]" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy logs'}</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--tf-border)] px-5 py-3">
        <label className="relative flex-1 min-w-[200px]">
          <span className="sr-only">Search execution logs</span>
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--tf-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search log text, gate ID, candidate ID…"
            className="h-8 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] pl-8 pr-3 text-[12px] text-[var(--tf-text)]"
          />
        </label>

        <label className="flex items-center gap-1.5 text-[12px] text-[var(--tf-muted)]">
          <span>Severity:</span>
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="h-8 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-2 text-[12px] text-[var(--tf-text)]"
          >
            <option value="all">All levels</option>
            <option value="info">Info</option>
            <option value="warn">Warning</option>
            <option value="error">Error</option>
            <option value="debug">Debug</option>
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-[12px] text-[var(--tf-muted)]">
          <span>Stage:</span>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="h-8 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-2 text-[12px] text-[var(--tf-text)]"
          >
            <option value="all">All stages</option>
            {uniqueStages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-[12px] text-[var(--tf-text)]">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => setAutoScroll(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--tf-accent)]"
          />
          <span>Auto-scroll</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Terminal}
          title="No execution logs recorded"
          description="Structured logs from generation runs, Docker gates, and Harbor trials appear here as evidence is emitted."
        />
      ) : (
        <div
          ref={scrollRef}
          tabIndex={0}
          role="region"
          aria-label="Structured execution logs"
          className="h-[460px] overflow-auto bg-[var(--tf-canvas)] p-3 font-mono text-[12px]"
        >
          <div
            style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}
          >
            {virtualizer.getVirtualItems().map((vRow) => {
              const entry = filtered[vRow.index]!;
              const levelColor =
                entry.level === 'error'
                  ? 'text-[var(--tf-error)]'
                  : entry.level === 'warn'
                    ? 'text-[var(--tf-warning)]'
                    : entry.level === 'debug'
                      ? 'text-[var(--tf-muted)]'
                      : 'text-[var(--tf-secondary)]';

              return (
                <div
                  key={entry.id}
                  data-index={vRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="flex items-baseline gap-3 border-b border-[var(--tf-border)]/40 px-2 py-1.5 hover:bg-[var(--tf-surface)]/50"
                >
                  <span className="shrink-0 text-[11px] text-[var(--tf-muted)]">
                    {entry.timestamp.replace('T', ' ').slice(0, 19)}
                  </span>
                  <span className={`w-12 shrink-0 text-[11px] font-semibold uppercase ${levelColor}`}>
                    {entry.level}
                  </span>
                  <span className="shrink-0 rounded bg-[var(--tf-surface-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--tf-muted)]">
                    {entry.stage}
                  </span>
                  {entry.candidate_id ? (
                    <span className="shrink-0 text-[11px] text-[var(--tf-accent)]">
                      {entry.candidate_id}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 text-[var(--tf-text)] break-words">
                    {entry.message}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Panel>
  );
}
