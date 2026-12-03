import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Play, Terminal } from 'lucide-react';
import { ApiError, launchGenerationRun } from '../../api/client';
import type { LocalAIResponse, WorkspaceState } from '../../api/types';
import { useStudio } from '../../state/StudioContext';
import { NativeDialog } from '../ui/Dialog';
import { RECORDED_MODE, EXECUTION_UNAVAILABLE } from '../../api/mode';

const SHA_REGEX = /^[0-9a-f]{40}$/;

export function RunConfigDialog({
  state,
  localAI,
  onSuccess,
}: {
  state: WorkspaceState | undefined;
  localAI: LocalAIResponse | undefined;
  onSuccess: () => void;
}) {
  const { runLaunchDialogOpen, setRunLaunchDialogOpen, setWorkflowDialogOpen, pushToast } = useStudio();

  const [repositoryUrl, setRepositoryUrl] = useState(
    state?.project.repository_url ?? 'https://github.com/pallets/click.git',
  );
  const [baseline, setBaseline] = useState(state?.project.baseline ?? '');
  const [model, setModel] = useState(
    localAI?.settings.model ?? state?.project.model ?? 'gemma4:12b',
  );
  const [requestedTasks, setRequestedTasks] = useState(5);
  const [candidateBudget, setCandidateBudget] = useState(15);
  const [maxRepairs, setMaxRepairs] = useState(2);
  const [validationWorkers, setValidationWorkers] = useState(1);
  const [dryRun, setDryRun] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [endpointUnavailable, setEndpointUnavailable] = useState(false);

  useEffect(() => {
    if (state?.project) {
      setRepositoryUrl(state.project.repository_url || 'https://github.com/pallets/click.git');
      setBaseline(state.project.baseline || '');
    }
    if (localAI?.settings.model) {
      setModel(localAI.settings.model);
    }
  }, [state?.project, localAI?.settings.model, runLaunchDialogOpen]);

  const validationError = (() => {
    if (RECORDED_MODE) return EXECUTION_UNAVAILABLE;
    if (!repositoryUrl.trim()) return 'Repository URL is required.';
    if (baseline.trim() && !SHA_REGEX.test(baseline.trim())) {
      return 'Baseline SHA must be a full lowercase 40-character Git commit SHA.';
    }
    if (!baseline.trim()) return 'Set a verified 40-character baseline SHA before launching.';
    if (!model.trim()) return 'Select an Ollama model.';
    if (requestedTasks < 1 || requestedTasks > 20) return 'Requested tasks must be between 1 and 20.';
    if (candidateBudget < requestedTasks || candidateBudget > 60) {
      return 'Candidate budget must be at least requested tasks and at most 60.';
    }
    if (maxRepairs < 0 || maxRepairs > 5) return 'Repair attempts must be between 0 and 5.';
    if (validationWorkers < 1 || validationWorkers > 4) return 'Validation workers must be 1..4.';
    return null;
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || validationError) return;
    setSubmitting(true);
    setErrorMessage(null);
    setEndpointUnavailable(false);

    try {
      const result = await launchGenerationRun(localAI?.csrf_token ?? '', {
        repository_url: repositoryUrl.trim(),
        baseline: baseline.trim(),
        model: model.trim(),
        requested_tasks: requestedTasks,
        candidate_budget: candidateBudget,
        max_repairs: maxRepairs,
        validation_workers: validationWorkers,
        dry_run: dryRun,
      });
      pushToast({
        title: 'Generation run created',
        description: `Run ${result.run_id} queued (${result.status}).`,
        tone: 'success',
      });
      setRunLaunchDialogOpen(false);
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        setEndpointUnavailable(true);
        setErrorMessage(
          'The connected local server is currently read-only for run execution (POST /api/runs returned HTTP ' +
            err.status +
            '). Use the CLI command below in your terminal; TaskForge Studio will track the run live as evidence writes.',
        );
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to create generation run.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const cliPreview = `uv run --no-sync taskforge generate --config configs/click.toml --count ${requestedTasks} --model ${model} --max-retries ${maxRepairs}${dryRun ? ' --dry-run' : ''} --json`;

  return (
    <NativeDialog
      id="run-config-dialog"
      open={runLaunchDialogOpen}
      onClose={() => setRunLaunchDialogOpen(false)}
      eyebrow="GENERATION RUN CONFIGURATION"
      title="Launch feature-task generation"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="run-repo" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Target repository URL
            </label>
            <input
              id="run-repo"
              type="url"
              required
              value={repositoryUrl}
              onChange={(e) => setRepositoryUrl(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="run-baseline" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Baseline commit SHA (40-char lowercase)
            </label>
            <input
              id="run-baseline"
              type="text"
              required
              pattern="[0-9a-f]{40}"
              placeholder="b2e30a175449cfda909ee4fbf4a29a6a071cad53"
              value={baseline}
              onChange={(e) => setBaseline(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
            />
          </div>

          <div>
            <label htmlFor="run-model" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Local Ollama model
            </label>
            <select
              id="run-model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 text-[12px] text-[var(--tf-text)]"
            >
              {Array.from(
                new Set([
                  'qwen2.5-coder:7b',
                  'qwen2.5-coder:14b',
                  'qwen3-coder:30b',
                  ...(localAI?.status.installed_models.map((m) => m.name) ?? []),
                  model,
                ]),
              )
                .filter(Boolean)
                .map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="run-count" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Requested tasks (1–20)
            </label>
            <input
              id="run-count"
              type="number"
              min={1}
              max={20}
              value={requestedTasks}
              onChange={(e) => {
                const next = Number(e.target.value);
                setRequestedTasks(next);
                if (candidateBudget < next) setCandidateBudget(next * 3);
              }}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
            />
          </div>

          <div>
            <label htmlFor="run-budget" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Candidate budget
            </label>
            <input
              id="run-budget"
              type="number"
              min={1}
              max={60}
              value={candidateBudget}
              onChange={(e) => setCandidateBudget(Number(e.target.value))}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
            />
          </div>

          <div>
            <label htmlFor="run-repairs" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Max repair attempts (0–5)
            </label>
            <input
              id="run-repairs"
              type="number"
              min={0}
              max={5}
              value={maxRepairs}
              onChange={(e) => setMaxRepairs(Number(e.target.value))}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
            />
          </div>

          <div>
            <label htmlFor="run-workers" className="block text-[12px] font-medium text-[var(--tf-text)]">
              Local inference / validation workers
            </label>
            <input
              id="run-workers"
              type="number"
              min={1}
              max={4}
              value={validationWorkers}
              onChange={(e) => setValidationWorkers(Number(e.target.value))}
              className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-5">
            <input
              id="run-dry-run"
              type="checkbox"
              checked={dryRun}
              onChange={(e) => setDryRun(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--tf-accent)]"
            />
            <label htmlFor="run-dry-run" className="text-[12px] text-[var(--tf-text)]">
              Dry-run discovery only (skips generation & Docker gates)
            </label>
          </div>
        </div>

        {validationError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] px-3 py-2 text-[12px] text-[var(--tf-warning)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] px-3.5 py-2.5 text-[12px] text-[var(--tf-error)] space-y-2"
          >
            <p>{errorMessage}</p>
            {endpointUnavailable ? (
              <code className="block rounded bg-[var(--tf-canvas)] p-2 font-mono text-[11px] text-[var(--tf-text)] break-all">
                {cliPreview}
              </code>
            ) : null}
          </div>
        ) : null}

        <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3 text-[11.5px] text-[var(--tf-muted)] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--tf-secondary)]" aria-hidden="true" />
          <span>
            Duplicate submissions are prevented while a request is in flight. No generation is ever simulated locally when the backend is unavailable.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--tf-border)] pt-4">
          <button
            type="button"
            onClick={() => {
              setRunLaunchDialogOpen(false);
              setWorkflowDialogOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] px-3 py-2 text-[12px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface)]"
          >
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            Terminal CLI guide
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRunLaunchDialogOpen(false)}
              className="rounded-lg border border-[var(--tf-border)] px-3 py-2 text-[12px] font-medium text-[var(--tf-muted)] hover:text-[var(--tf-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || Boolean(validationError)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tf-accent)] px-4 py-2 text-[12px] font-semibold text-[var(--tf-accent-fg)] transition-colors hover:bg-[var(--tf-accent-hover)] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? 'Submitting run…' : 'Start generation run'}
            </button>
          </div>
        </div>
      </form>
    </NativeDialog>
  );
}
