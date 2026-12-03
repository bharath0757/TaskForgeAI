import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
  PlayCircle,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';

const STATUS_CONFIG: Record<
  string,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  accepted: {
    label: 'Accepted',
    className: 'accepted text-[var(--tf-success)] bg-[var(--tf-success-bg)] border-[var(--tf-success-border)]',
    icon: CheckCircle2,
  },
  pass: {
    label: 'Passed',
    className: 'pass text-[var(--tf-success)] bg-[var(--tf-success-bg)] border-[var(--tf-success-border)]',
    icon: CheckCircle2,
  },
  complete: {
    label: 'Complete',
    className: 'complete text-[var(--tf-success)] bg-[var(--tf-success-bg)] border-[var(--tf-success-border)]',
    icon: CheckCircle2,
  },
  completed: {
    label: 'Completed',
    className: 'completed text-[var(--tf-success)] bg-[var(--tf-success-bg)] border-[var(--tf-success-border)]',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'Rejected',
    className: 'rejected text-[var(--tf-error)] bg-[var(--tf-error-bg)] border-[var(--tf-error-border)]',
    icon: XCircle,
  },
  fail: {
    label: 'Failed',
    className: 'fail text-[var(--tf-error)] bg-[var(--tf-error-bg)] border-[var(--tf-error-border)]',
    icon: XCircle,
  },
  failed: {
    label: 'Failed',
    className: 'failed text-[var(--tf-error)] bg-[var(--tf-error-bg)] border-[var(--tf-error-border)]',
    icon: XCircle,
  },
  error: {
    label: 'Error',
    className: 'error text-[var(--tf-error)] bg-[var(--tf-error-bg)] border-[var(--tf-error-border)]',
    icon: XCircle,
  },
  infrastructure_error: {
    label: 'Infra error',
    className: 'infrastructure_error text-[var(--tf-error)] bg-[var(--tf-error-bg)] border-[var(--tf-error-border)]',
    icon: AlertTriangle,
  },
  blocked: {
    label: 'Blocked',
    className: 'blocked text-[var(--tf-warning)] bg-[var(--tf-warning-bg)] border-[var(--tf-warning-border)]',
    icon: AlertTriangle,
  },
  shortfall: {
    label: 'Shortfall',
    className: 'shortfall text-[var(--tf-warning)] bg-[var(--tf-warning-bg)] border-[var(--tf-warning-border)]',
    icon: AlertTriangle,
  },
  running: {
    label: 'Running',
    className: 'running text-[var(--tf-running)] bg-[var(--tf-running-bg)] border-[var(--tf-running-border)]',
    icon: Loader2,
  },
  cancelled: {
    label: 'Cancelled',
    className: 'cancelled text-[var(--tf-muted)] bg-[var(--tf-surface-elevated)] border-[var(--tf-border-strong)]',
    icon: Ban,
  },
  skipped: {
    label: 'Skipped',
    className: 'skipped text-[var(--tf-muted)] bg-[var(--tf-surface-elevated)] border-[var(--tf-border)]',
    icon: MinusCircle,
  },
  dry_run: {
    label: 'Dry run',
    className: 'dry_run text-[var(--tf-secondary)] bg-[var(--tf-secondary-muted)] border-[var(--tf-border-strong)]',
    icon: PlayCircle,
  },
  pending: {
    label: 'Pending',
    className: 'pending text-[var(--tf-muted)] bg-[var(--tf-surface-elevated)] border-[var(--tf-border)]',
    icon: Clock,
  },
  not_run: {
    label: 'Not run',
    className: 'not_run text-[var(--tf-muted)] bg-[var(--tf-surface-elevated)] border-[var(--tf-border)]',
    icon: Clock,
  },
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending!;
  const Icon = cfg.icon;
  return (
    <span
      className={clsx(
        'status-badge inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-tight whitespace-nowrap',
        cfg.className,
        className,
      )}
    >
      <Icon
        className={clsx('h-3.5 w-3.5 shrink-0', status === 'running' && 'animate-spin')}
        aria-hidden="true"
      />
      <span>{label ?? cfg.label}</span>
    </span>
  );
}

export function Chip({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'secondary' | 'warning';
  className?: string;
}) {
  const toneClass =
    tone === 'accent'
      ? 'blue border-[var(--tf-accent)]/35 bg-[var(--tf-accent-muted)] text-[var(--tf-accent)]'
      : tone === 'secondary'
        ? 'border-[var(--tf-secondary)]/35 bg-[var(--tf-secondary-muted)] text-[var(--tf-secondary)]'
        : tone === 'warning'
          ? 'border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] text-[var(--tf-warning)]'
          : 'border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] text-[var(--tf-muted)]';

  return (
    <span
      className={clsx(
        'chip inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        toneClass,
        className,
      )}
    >
      {children}
    </span>
  );
}
