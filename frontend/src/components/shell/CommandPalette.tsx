import { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Play, RefreshCw, Search, Sun, Terminal } from 'lucide-react';
import { useStudio, type ViewId } from '../../state/StudioContext';
import type { CandidateRecord } from '../../api/types';
import { VIEW_META } from './AppShell';
import { RECORDED_MODE } from '../../api/mode';

interface PaletteAction {
  id: string;
  group: 'Navigation' | 'Actions' | 'Tasks';
  label: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette({
  candidates,
  onRefresh,
}: {
  candidates: CandidateRecord[];
  onRefresh: () => void;
}) {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    navigate,
    toggleTheme,
    theme,
    setSelectedCandidate,
    setWorkflowDialogOpen,
    setRunLaunchDialogOpen,
  } = useStudio();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [commandPaletteOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    const navActions: PaletteAction[] = (Object.keys(VIEW_META) as ViewId[]).map((id) => ({
      id: `nav-${id}`,
      group: 'Navigation',
      label: `Go to ${VIEW_META[id].navLabel}`,
      hint: `#${id}`,
      run: () => navigate(id),
    }));

    const quickActions: PaletteAction[] = [
      {
        id: 'act-new-run',
        group: 'Actions',
        label: 'Configure & launch generation run',
        hint: 'Generation',
        run: () => setRunLaunchDialogOpen(true),
      },
      {
        id: 'act-refresh',
        group: 'Actions',
        label: 'Refresh workspace evidence',
        hint: 'Sync',
        run: onRefresh,
      },
      {
        id: 'act-workflow',
        group: 'Actions',
        label: 'Open terminal CLI workflow guide',
        hint: 'CLI',
        run: () => setWorkflowDialogOpen(true),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`,
        hint: 'Theme',
        run: toggleTheme,
      },
    ];

    const taskActions: PaletteAction[] = candidates.slice(0, 25).map((c) => ({
      id: `task-${c.id}-${c.attempt}`,
      group: 'Tasks',
      label: c.title,
      hint: `${c.id} · ${c.status}`,
      run: () => {
        navigate('candidates');
        setSelectedCandidate(c);
      },
    }));

    return [...quickActions.filter((a) => !RECORDED_MODE || a.id !== 'act-new-run'), ...navActions, ...taskActions];
  }, [
    candidates,
    navigate,
    onRefresh,
    setRunLaunchDialogOpen,
    setSelectedCandidate,
    setWorkflowDialogOpen,
    theme,
    toggleTheme,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 14);
    return actions
      .filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          (a.hint?.toLowerCase().includes(q) ?? false) ||
          a.group.toLowerCase().includes(q),
      )
      .slice(0, 16);
  }, [actions, query]);

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCommandPaletteOpen(false);
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--tf-border)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--tf-muted)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCommandPaletteOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                filtered[activeIndex].run();
                setCommandPaletteOpen(false);
              }
            }}
            placeholder="Jump to view, task ID, or command…"
            aria-label="Command palette query"
            className="w-full bg-transparent text-[13px] text-[var(--tf-text)] placeholder:text-[var(--tf-muted)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--tf-border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--tf-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2" role="listbox" aria-label="Command results">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-[12px] text-[var(--tf-muted)]">
              No matching views, tasks, or commands.
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  item.run();
                  setCommandPaletteOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[12.5px] transition-colors ${
                  idx === activeIndex
                    ? 'bg-[var(--tf-accent-muted)] text-[var(--tf-text)]'
                    : 'text-[var(--tf-muted)] hover:text-[var(--tf-text)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  {item.id === 'act-theme' ? (
                    theme === 'dark' ? <Sun className="h-3.5 w-3.5 shrink-0" /> : <Moon className="h-3.5 w-3.5 shrink-0" />
                  ) : item.id === 'act-new-run' ? (
                    <Play className="h-3.5 w-3.5 shrink-0 text-[var(--tf-accent)]" />
                  ) : item.id === 'act-refresh' ? (
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  ) : item.id === 'act-workflow' ? (
                    <Terminal className="h-3.5 w-3.5 shrink-0" />
                  ) : null}
                  <span className="truncate font-medium text-[var(--tf-text)]">{item.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--tf-muted)]">
                  {item.hint ?? item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
