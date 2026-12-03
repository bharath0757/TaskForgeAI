import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { CandidateRecord, WorkspaceState } from '../api/types';
import { DEMO_ENABLED_AT_BUILD } from '../api/fixtures';

export type ViewId =
  | 'overview'
  | 'pipeline'
  | 'runs'
  | 'repository'
  | 'candidates'
  | 'gates'
  | 'mutations'
  | 'harbor'
  | 'console'
  | 'provenance'
  | 'local-ai';

export type ThemeMode = 'dark' | 'light';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface StudioContextValue {
  view: ViewId;
  navigate: (view: ViewId) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  demoMode: boolean;
  setDemoMode: (enabled: boolean) => void;
  importedState: WorkspaceState | null;
  setImportedState: (state: WorkspaceState | null) => void;
  globalSearch: string;
  setGlobalSearch: (query: string) => void;
  runFilter: string;
  setRunFilter: (runId: string) => void;
  selectedCandidate: CandidateRecord | null;
  setSelectedCandidate: (candidate: CandidateRecord | null) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  workflowDialogOpen: boolean;
  setWorkflowDialogOpen: (open: boolean) => void;
  runLaunchDialogOpen: boolean;
  setRunLaunchDialogOpen: (open: boolean) => void;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const VALID_VIEWS = new Set<ViewId>([
  'overview',
  'pipeline',
  'runs',
  'repository',
  'candidates',
  'gates',
  'mutations',
  'harbor',
  'console',
  'provenance',
  'local-ai',
]);

function readHashView(): ViewId {
  const raw = window.location.hash.replace(/^#/, '') as ViewId;
  return VALID_VIEWS.has(raw) ? raw : 'overview';
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<ViewId>(() => readHashView());
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const stored = window.localStorage.getItem('taskforge-theme');
    return stored === 'light' ? 'light' : 'dark';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [demoMode, setDemoModeState] = useState(false);
  const [importedState, setImportedState] = useState<WorkspaceState | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [runFilter, setRunFilter] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateRecord | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [workflowDialogOpen, setWorkflowDialogOpen] = useState(false);
  const [runLaunchDialogOpen, setRunLaunchDialogOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    // Apply foreground and surface tokens in the same paint. Interpolating
    // sidebar backgrounds against immediately changed text loses AA contrast.
    root.classList.add('tf-theme-changing');
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    window.localStorage.setItem('taskforge-theme', theme);
    void root.offsetHeight;
    const frame = window.requestAnimationFrame(() => root.classList.remove('tf-theme-changing'));
    return () => {
      window.cancelAnimationFrame(frame);
      root.classList.remove('tf-theme-changing');
    };
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => {
      setView(readHashView());
      setMobileMenuOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = useCallback((target: ViewId) => {
    window.location.hash = target;
    setView(target);
    setMobileMenuOpen(false);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setDemoMode = useCallback((enabled: boolean) => {
    if (!DEMO_ENABLED_AT_BUILD && enabled) return;
    setDemoModeState(enabled);
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const value = useMemo<StudioContextValue>(
    () => ({
      view,
      navigate,
      theme,
      toggleTheme,
      sidebarCollapsed,
      setSidebarCollapsed,
      mobileMenuOpen,
      setMobileMenuOpen,
      paused,
      setPaused,
      demoMode,
      setDemoMode,
      importedState,
      setImportedState,
      globalSearch,
      setGlobalSearch,
      runFilter,
      setRunFilter,
      selectedCandidate,
      setSelectedCandidate,
      commandPaletteOpen,
      setCommandPaletteOpen,
      workflowDialogOpen,
      setWorkflowDialogOpen,
      runLaunchDialogOpen,
      setRunLaunchDialogOpen,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      view,
      navigate,
      theme,
      toggleTheme,
      sidebarCollapsed,
      mobileMenuOpen,
      paused,
      demoMode,
      setDemoMode,
      importedState,
      globalSearch,
      runFilter,
      selectedCandidate,
      commandPaletteOpen,
      workflowDialogOpen,
      runLaunchDialogOpen,
      toasts,
      pushToast,
      dismissToast,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
