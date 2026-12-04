import { useMemo, useState } from 'react';
import { Code2, ExternalLink, FileCode2, FolderTree, Search } from 'lucide-react';
import { deriveRepositoryFromState } from '../../api/fixtures';
import type { RepositoryIndexData, WorkspaceState } from '../../api/types';
import { EmptyState, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { safeExternalUrl } from '../../lib/format';
import { useStudio } from '../../state/StudioContext';

export function RepositoryExplorerView({
  state,
  repositoryData,
}: {
  state: WorkspaceState | undefined;
  repositoryData: RepositoryIndexData | null;
}) {
  const { navigate, setSelectedCandidate } = useStudio();
  const [query, setQuery] = useState('');
  const [familyFilter, setFamilyFilter] = useState('all');

  const repo = useMemo(() => {
    const base = deriveRepositoryFromState(state ?? null);
    if (!repositoryData) return base;
    const raw = repositoryData as unknown as Record<string, unknown>;
    const files = Array.isArray(repositoryData.files) ? repositoryData.files : base.files;
    const modules = Array.isArray(repositoryData.modules) ? repositoryData.modules : files;
    const rawSymbols = Array.isArray(repositoryData.symbols) ? repositoryData.symbols : [];
    const symbols = rawSymbols.map((s) => {
      const sym = s as unknown as Record<string, unknown>;
      return {
        name: String(sym.name ?? ''),
        kind: String(sym.kind ?? 'symbol'),
        file: String(sym.file ?? sym.module ?? ''),
        line: typeof sym.line === 'number' ? sym.line : 0,
        signature: typeof sym.signature === 'string' ? sym.signature : '',
        docstring: typeof sym.docstring === 'string' ? sym.docstring : '',
      };
    });
    return {
      ...base,
      ...repositoryData,
      available: typeof raw.available === 'boolean' ? raw.available : true,
      repository_url: repositoryData.repository_url ?? base.repository_url,
      baseline: repositoryData.baseline ?? base.baseline,
      baseline_status: repositoryData.baseline_status ?? base.baseline_status,
      files,
      modules,
      documents: Array.isArray(repositoryData.documents) ? repositoryData.documents : base.documents,
      tests: Array.isArray(repositoryData.tests) ? repositoryData.tests : base.tests,
      symbols,
      testing_conventions: Array.isArray(repositoryData.testing_conventions)
        ? repositoryData.testing_conventions
        : base.testing_conventions,
      feature_families: Array.isArray(repositoryData.feature_families)
        ? repositoryData.feature_families
        : base.feature_families,
      evidence_references: Array.isArray(repositoryData.evidence_references)
        ? repositoryData.evidence_references
        : base.evidence_references,
    };
  }, [repositoryData, state]);

  const safeUrl = safeExternalUrl(repo.repository_url);
  const q = query.trim().toLowerCase();

  const filteredModules = useMemo(
    () => repo.modules.filter((m) => !q || m.toLowerCase().includes(q)),
    [repo.modules, q],
  );

  const filteredSymbols = useMemo(
    () =>
      repo.symbols.filter(
        (s) =>
          (!q ||
            s.name.toLowerCase().includes(q) ||
            s.file.toLowerCase().includes(q) ||
            s.docstring.toLowerCase().includes(q)) &&
          (familyFilter === 'all' || s.file === familyFilter),
      ),
    [repo.symbols, q, familyFilter],
  );

  const filteredEvidence = useMemo(
    () =>
      repo.evidence_references.filter(
        (e) =>
          (!q ||
            e.title.toLowerCase().includes(q) ||
            e.candidate_id.toLowerCase().includes(q) ||
            e.files.some((f) => f.toLowerCase().includes(q))) &&
          (familyFilter === 'all' || e.files.includes(familyFilter)),
      ),
    [repo.evidence_references, q, familyFilter],
  );

  return (
    <div className="space-y-6">
      {/* Repository Identity Card */}
      <Panel
        title="Pinned repository target"
        subtitle="TaskForge reads committed Git objects directly — never uncommitted working tree files"
        action={
          <StatusBadge
            status={repo.baseline_status === 'organizer-approved' ? 'accepted' : 'blocked'}
            label={repo.baseline_status === 'organizer-approved' ? 'Organizer approved' : 'Provisional baseline'}
          />
        }
      >
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
          <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3.5">
            <div className="text-[11px] text-[var(--tf-muted)]">Repository URL</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-[12px] text-[var(--tf-text)] break-all">
              <span>{repo.repository_url}</span>
              {safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open target repository on GitHub"
                  className="text-[var(--tf-accent)] hover:underline shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : null}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3.5">
            <div className="text-[11px] text-[var(--tf-muted)]">Exact Baseline SHA</div>
            <div className="mt-1 font-mono text-[12px] text-[var(--tf-secondary)] break-all">
              {repo.baseline || 'Not configured in configs/click.toml'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3.5">
            <div className="text-[11px] text-[var(--tf-muted)]">Testing conventions</div>
            <ul className="mt-1 space-y-0.5 text-[11.5px] text-[var(--tf-text)]">
              {repo.testing_conventions.map((conv, i) => (
                <li key={i}>• {conv}</li>
              ))}
            </ul>
          </div>
        </div>
      </Panel>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)] px-4 py-3">
        <label className="relative flex-1 min-w-[220px]">
          <span className="sr-only">Search modules, public APIs, and discovery evidence</span>
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--tf-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter modules, symbols, or source references…"
            className="h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] pl-9 pr-3 text-[12.5px] text-[var(--tf-text)]"
          />
        </label>
        <label className="flex items-center gap-2 text-[12px] text-[var(--tf-muted)]">
          <span>Feature family:</span>
          <select
            value={familyFilter}
            onChange={(e) => setFamilyFilter(e.target.value)}
            className="h-9 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-2.5 text-[12px] text-[var(--tf-text)]"
          >
            <option value="all">All modules / families</option>
            {repo.feature_families.map((f) => (
              <option key={f.family} value={f.family}>
                {f.family} ({f.count})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Analyzed Modules & Feature Families */}
        <Panel
          title="Analyzed modules & feature families"
          subtitle="Observed source modules and candidate distribution"
          action={<Chip>{filteredModules.length} module(s)</Chip>}
        >
          {repo.feature_families.length === 0 && filteredModules.length === 0 ? (
            <EmptyState
              icon={FolderTree}
              title="Repository AST tree not yet loaded"
              description="Run `uv run --no-sync taskforge analyze --config configs/click.toml --json` or expose GET /api/repository to inspect the full Click AST index."
            />
          ) : (
            <div className="divide-y divide-[var(--tf-border)]">
              {repo.feature_families.map((f) => (
                <div key={f.family} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCode2 className="h-4 w-4 shrink-0 text-[var(--tf-secondary)]" aria-hidden="true" />
                    <span className="font-mono text-[12px] text-[var(--tf-text)] truncate">{f.family}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Chip>{f.count} candidate(s)</Chip>
                    <Chip tone={f.accepted > 0 ? 'accent' : 'neutral'}>{f.accepted} accepted</Chip>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        {/* Public APIs */}
        <Panel
          title="Public APIs (AST symbols)"
          subtitle="Indexed public functions, classes, and methods from source_dir"
          action={<Chip>{filteredSymbols.length} symbol(s)</Chip>}
        >
          {filteredSymbols.length === 0 ? (
            <EmptyState
              icon={Code2}
              title="Public symbol index unavailable from /api/state"
              description="The read-only summary server does not publish full AST symbol tables yet. When /api/repository is available, searchable signatures and docstrings render here."
            />
          ) : (
            <div className="max-h-96 overflow-y-auto divide-y divide-[var(--tf-border)]">
              {filteredSymbols.slice(0, 100).map((sym, idx) => (
                <div key={`${sym.file}-${sym.name}-${idx}`} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-semibold text-[var(--tf-accent)]">
                      {sym.name}({sym.signature})
                    </span>
                    <span className="font-mono text-[11px] text-[var(--tf-muted)]">
                      {sym.file}:{sym.line}
                    </span>
                  </div>
                  {sym.docstring ? (
                    <p className="mt-1 text-[11.5px] text-[var(--tf-muted)] line-clamp-2">
                      {sym.docstring}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Candidate Discovery Evidence */}
      <Panel
        title="Candidate discovery evidence & source references"
        subtitle="Repository paths cited by discovered feature candidates"
        action={<Chip>{filteredEvidence.length} reference(s)</Chip>}
      >
        {filteredEvidence.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No discovery evidence references"
            description="Run candidate discovery to inspect which repository files and public symbols grounded each proposed feature."
          />
        ) : (
          <div className="divide-y divide-[var(--tf-border)]">
            {filteredEvidence.map((item) => (
              <div
                key={item.candidate_id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      const cand = state?.candidates.find((c) => c.id === item.candidate_id);
                      if (cand) {
                        setSelectedCandidate(cand);
                      } else {
                        navigate('candidates');
                      }
                    }}
                    className="text-left text-[13px] font-medium text-[var(--tf-text)] hover:text-[var(--tf-accent)] hover:underline"
                  >
                    {item.title}
                  </button>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--tf-muted)]">
                    {item.candidate_id}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {item.files.map((file) => (
                    <Chip key={file} tone="secondary">
                      {file}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
