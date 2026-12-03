import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowUpDown, ChevronDown, ChevronRight, Layers, Search } from 'lucide-react';
import type { CandidateRecord, WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { formatDuration, formatPercent, formatTimestamp } from '../../lib/format';
import { useStudio } from '../../state/StudioContext';

const columnHelper = createColumnHelper<CandidateRecord>();

function lifecycleStage(c: CandidateRecord): string {
  if (c.status === 'accepted') return 'Exported package';
  if (c.gates.some((g) => g.status !== 'not_run')) return 'Validated';
  return 'Generated candidate';
}

function estimatedComplexityTier(score: number | null): string {
  if (score === null || !Number.isFinite(score)) return 'Unscored';
  if (score >= 0.8) return 'High fit (est.)';
  if (score >= 0.55) return 'Medium fit (est.)';
  return 'Low fit (est.)';
}

export function TaskExplorerView({ state }: { state: WorkspaceState | undefined }) {
  const {
    globalSearch,
    setGlobalSearch,
    runFilter,
    setRunFilter,
    setSelectedCandidate,
    setWorkflowDialogOpen,
  } = useStudio();

  const [statusFilter, setStatusFilter] = useState('all');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const allCandidates = useMemo(() => state?.candidates ?? [], [state?.candidates]);

  const filtered = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    return allCandidates.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (runFilter && c.run_id !== runFilter) return false;
      if (!q) return true;
      return [c.id, c.title, c.family, c.run_id].some((v) =>
        String(v ?? '').toLowerCase().includes(q),
      );
    });
  }, [allCandidates, globalSearch, statusFilter, runFilter]);

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: 'expand',
        header: () => <span className="sr-only">Expand row</span>,
        cell: ({ row }) => {
          const key = `${row.original.id}:${row.original.attempt}`;
          const expanded = Boolean(expandedRows[key]);
          return (
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={`Toggle details for ${row.original.id}`}
              onClick={() =>
                setExpandedRows((prev) => ({ ...prev, [key]: !prev[key] }))
              }
              className="grid h-6 w-6 place-items-center rounded text-[var(--tf-muted)] hover:bg-[var(--tf-surface-elevated)] hover:text-[var(--tf-text)]"
            >
              {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          );
        },
      }),
      columnHelper.accessor('title', {
        header: 'Task / Candidate',
        cell: (info) => {
          const c = info.row.original;
          return (
            <div className="min-w-[220px]">
              <button
                type="button"
                onClick={() => setSelectedCandidate(c)}
                className="candidate-link text-left font-medium text-[var(--tf-text)] hover:text-[var(--tf-accent)] hover:underline"
              >
                {c.title}
              </button>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--tf-muted)]">
                <span>{c.id}</span>
                <span>·</span>
                <span>{c.family}</span>
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor('status', {
        header: 'Acceptance',
        cell: (info) => {
          const c = info.row.original;
          return (
            <div className="space-y-1">
              <StatusBadge status={c.status} />
              <div className="text-[10.5px] text-[var(--tf-muted)]">{lifecycleStage(c)}</div>
            </div>
          );
        },
      }),
      columnHelper.accessor('mock', {
        header: 'Origin',
        cell: (info) => (
          <Chip tone={info.getValue() ? 'warning' : 'accent'}>
            {info.getValue() ? 'Mock' : 'Live'}
          </Chip>
        ),
      }),
      columnHelper.accessor('score', {
        header: 'Est. Discovery Fit',
        cell: (info) => {
          const val = info.getValue();
          return (
            <div className="font-mono text-[12px]">
              <div>{val !== null ? val.toFixed(2) : '—'}</div>
              <div className="text-[10.5px] text-[var(--tf-muted)]">
                {estimatedComplexityTier(val)}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.gates.filter((g) => g.status === 'pass').length, {
        id: 'gates_passed',
        header: 'Gates',
        cell: (info) => (
          <span className="font-mono text-[12px] tabular-nums">{info.getValue()} / 12</span>
        ),
      }),
      columnHelper.accessor('mutation_score', {
        header: 'Mutation',
        cell: (info) => (
          <span className="font-mono text-[12px] tabular-nums">
            {formatPercent(info.getValue())}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'harbor',
        header: 'Harbor (O / N)',
        cell: ({ row }) => {
          const c = row.original;
          if (c.oracle_reward === null && c.nop_reward === null) {
            return <span className="font-mono text-[11.5px] text-[var(--tf-muted)]">Not run</span>;
          }
          return (
            <span className="font-mono text-[12px] tabular-nums">
              {c.oracle_reward ?? '—'} / {c.nop_reward ?? '—'}
            </span>
          );
        },
      }),
      columnHelper.accessor('duration_seconds', {
        header: 'Duration',
        cell: (info) => (
          <span className="font-mono text-[12px] text-[var(--tf-muted)]">
            {formatDuration(info.getValue())}
          </span>
        ),
      }),
    ],
    [expandedRows, setSelectedCandidate],
  );

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 15 } },
  });

  useEffect(() => {
    table.setPageIndex(0);
  }, [globalSearch, statusFilter, runFilter, table]);

  return (
    <Panel
      title="Candidate & Task Explorer"
      subtitle="Inspect generated candidates, validation outcomes, mutation scores, and exported packages"
      action={<Chip>{allCandidates.length} candidates</Chip>}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--tf-border)] px-5 py-3.5">
        <div className="flex items-center gap-1 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-0.5 text-[11.5px]">
          {(
            [
              ['all', 'All'],
              ['accepted', 'Accepted'],
              ['rejected', 'Rejected'],
              ['blocked', 'Blocked'],
              ['pending', 'Pending'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                statusFilter === val
                  ? 'bg-[var(--tf-surface)] text-[var(--tf-text)] shadow-xs'
                  : 'text-[var(--tf-muted)] hover:text-[var(--tf-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="relative flex-1 min-w-[200px] max-w-sm">
          <span className="sr-only">Search candidates</span>
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--tf-muted)]"
            aria-hidden="true"
          />
          <input
            id="candidate-search"
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search name, ID, or feature family…"
            autoComplete="off"
            className="h-8 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] pl-8 pr-3 text-[12px] text-[var(--tf-text)]"
          />
        </label>

        <label className="flex items-center gap-2 text-[12px]">
          <span className="sr-only">Filter candidate status</span>
          <select
            id="candidate-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="filter-select h-8 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-2.5 text-[12px] text-[var(--tf-text)]"
          >
            <option value="all">All outcomes</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
            <option value="blocked">Blocked</option>
            <option value="pending">Pending</option>
          </select>
        </label>
      </div>

      {runFilter ? (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] px-5 py-2 text-[12px]">
          <span className="font-mono text-[var(--tf-text)]">Showing run: {runFilter}</span>
          <button
            type="button"
            onClick={() => setRunFilter('')}
            className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
          >
            Clear run filter
          </button>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={allCandidates.length ? 'No matching candidates' : 'No candidates to inspect yet'}
          description={
            allCandidates.length
              ? 'Try another search query or clear the outcome and run filters.'
              : 'Candidates appear after discovery and generation. Accepted tasks require all 12 mandatory gates to pass.'
          }
          action={
            !allCandidates.length ? (
              <button
                type="button"
                onClick={() => setWorkflowDialogOpen(true)}
                className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3.5 py-2 text-[12px] font-medium text-[var(--tf-text)]"
              >
                Open workflow guide ↗
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="table-scroll overflow-x-auto" tabIndex={0} role="region" aria-label="Feature candidate outcomes">
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Feature candidate outcomes</caption>
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr
                    key={hg.id}
                    className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]"
                  >
                    {hg.headers.map((header) => {
                      const sorted = header.column.getIsSorted();
                      return (
                        <th
                          key={header.id}
                          scope="col"
                          aria-sort={
                            sorted === 'asc'
                              ? 'ascending'
                              : sorted === 'desc'
                                ? 'descending'
                                : header.column.getCanSort()
                                  ? 'none'
                                  : undefined
                          }
                          className="px-4 py-2.5 font-medium whitespace-nowrap"
                        >
                          {header.isPlaceholder ? null : header.column.getCanSort() ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-[var(--tf-text)]"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-[var(--tf-border)] text-[12.5px]">
                {table.getRowModel().rows.map((row) => {
                  const c = row.original;
                  const rowKey = `${c.id}:${c.attempt}`;
                  const isExpanded = Boolean(expandedRows[rowKey]);
                  return (
                    <Fragment key={rowKey}>
                      <tr className="hover:bg-[var(--tf-surface-elevated)]/60">
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="px-4 py-3 align-top">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                      {isExpanded ? (
                        <tr className="bg-[var(--tf-surface-subtle)]/70">
                          <td colSpan={columns.length} className="px-6 py-4">
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-[12px]">
                              <div>
                                <div className="font-semibold text-[var(--tf-text)]">Rationale</div>
                                <p className="mt-1 text-[var(--tf-muted)]">{c.rationale}</p>
                              </div>
                              <div>
                                <div className="font-semibold text-[var(--tf-text)]">Provenance</div>
                                <p className="mt-1 font-mono text-[11px] text-[var(--tf-muted)] break-all">
                                  Run: {c.run_id}
                                  <br />
                                  Baseline: {c.baseline ?? 'Not recorded'}
                                  <br />
                                  Created: {formatTimestamp(c.created_at)}
                                </p>
                              </div>
                              <div className="flex items-center justify-end">
                                <button
                                  type="button"
                                  onClick={() => setSelectedCandidate(c)}
                                  className="rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--tf-accent)] hover:bg-[var(--tf-surface-elevated)]"
                                >
                                  Open Artifact &amp; Gate Inspector →
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tf-border)] px-5 py-3 text-[12px] text-[var(--tf-muted)]">
            <span>
              {filtered.length} of {allCandidates.length} candidates
            </span>
            {table.getPageCount() > 1 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!table.getCanPreviousPage()}
                  onClick={() => table.previousPage()}
                  className="rounded border border-[var(--tf-border)] px-2.5 py-1 text-[11px] disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="font-mono text-[11px]">
                  Page {table.getState().pagination.pageIndex + 1} / {table.getPageCount()}
                </span>
                <button
                  type="button"
                  disabled={!table.getCanNextPage()}
                  onClick={() => table.nextPage()}
                  className="rounded border border-[var(--tf-border)] px-2.5 py-1 text-[11px] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            ) : null}
          </div>
        </>
      )}
    </Panel>
  );
}
