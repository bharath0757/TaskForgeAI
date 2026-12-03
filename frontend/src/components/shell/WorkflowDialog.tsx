import { useState } from 'react';
import { NativeDialog } from '../ui/Dialog';
import { useStudio } from '../../state/StudioContext';

const COMMANDS = [
  {
    step: '01',
    title: 'Check your environment',
    command: 'uv run --no-sync taskforge doctor --json',
    label: 'Copy environment check command',
  },
  {
    step: '02',
    title: 'Inspect the pinned repository',
    command: 'uv run --no-sync taskforge analyze --config configs/click.toml --json',
    label: 'Copy repository analysis command',
  },
  {
    step: '03',
    title: 'Generate and validate tasks',
    command: 'uv run --no-sync taskforge generate --config configs/click.toml --count 3 --json',
    label: 'Copy generation command',
  },
];

export function WorkflowDialog() {
  const { workflowDialogOpen, setWorkflowDialogOpen } = useStudio();
  const [copyStatus, setCopyStatus] = useState('');

  const handleCopy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopyStatus('Command copied. Paste it into your terminal.');
    } catch {
      setCopyStatus('Copy is unavailable in this browser. Select and copy the command text above.');
    }
  };

  return (
    <NativeDialog
      id="workflow-dialog"
      open={workflowDialogOpen}
      onClose={() => setWorkflowDialogOpen(false)}
      eyebrow="TERMINAL WORKFLOW"
      title="Start with real evidence."
      className="workflow-dialog"
    >
      <p className="text-[13px] text-[var(--tf-muted)]">
        Run these commands from the project folder. TaskForge Studio refreshes evidence automatically as runs write artifacts; the read-only local server never executes arbitrary shell commands or stores API keys.
      </p>

      <ol className="mt-5 space-y-4">
        {COMMANDS.map((item) => (
          <li key={item.step} className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="rounded border border-[var(--tf-accent)]/35 bg-[var(--tf-accent-muted)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--tf-accent)]">
                {item.step}
              </span>
              <h3 className="text-[13px] font-semibold text-[var(--tf-text)]">{item.title}</h3>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-[var(--tf-border)] bg-[var(--tf-canvas)] px-3 py-2.5">
              <code className="flex-1 font-mono text-[12px] text-[var(--tf-text)] break-all">
                {item.command}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(item.command)}
                aria-label={item.label}
                className="copy-button shrink-0 rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--tf-text)] hover:bg-[var(--tf-surface-elevated)]"
              >
                Copy
              </button>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-5 rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-surface-subtle)] p-3.5 text-[12px]">
        <strong className="block font-semibold text-[var(--tf-text)]">Before live generation</strong>
        <p className="mt-1 text-[var(--tf-muted)]">
          Configure the verified baseline SHA, immutable Docker image, provider endpoint, and model. Mock artifacts are always labeled and cannot qualify as accepted tasks.
        </p>
      </div>

      <p id="copy-status" role="status" aria-live="polite" className="mt-3 min-h-5 text-[12px] text-[var(--tf-success)]">
        {copyStatus}
      </p>
    </NativeDialog>
  );
}
