import type { LucideIcon } from 'lucide-react';
import clsx from 'clsx';

export function Panel({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={clsx(
        'panel rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)] overflow-hidden min-w-0',
        className,
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tf-border)] px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold tracking-tight text-[var(--tf-text)]">{title}</h2>
          {subtitle ? (
            <p className="mt-0.5 text-[12px] text-[var(--tf-muted)]">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div className="flex items-center gap-2 shrink-0">{action}</div> : null}
      </header>
      <div>{children}</div>
    </section>
  );
}

export function MetricCard({
  title,
  value,
  note,
  icon: Icon,
  tone = 'neutral',
}: {
  title: string;
  value: string | number;
  note: string;
  icon: LucideIcon;
  tone?: 'neutral' | 'success' | 'warning' | 'accent' | 'error';
}) {
  const iconStyle =
    tone === 'success'
      ? 'border-[var(--tf-success-border)] bg-[var(--tf-success-bg)] text-[var(--tf-success)]'
      : tone === 'warning'
        ? 'border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] text-[var(--tf-warning)]'
        : tone === 'error'
          ? 'border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] text-[var(--tf-error)]'
          : tone === 'accent'
            ? 'border-[var(--tf-accent)]/35 bg-[var(--tf-accent-muted)] text-[var(--tf-accent)]'
            : 'border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] text-[var(--tf-secondary)]';

  return (
    <div className="metric-card rounded-xl border border-[var(--tf-border)] bg-[var(--tf-surface)] p-4 transition-colors duration-150 hover:border-[var(--tf-border-strong)]">
      <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--tf-muted)]">
        <span>{title}</span>
        <span
          className={clsx('grid h-7 w-7 place-items-center rounded-lg border', iconStyle)}
          aria-hidden="true"
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="mt-2.5 font-mono text-[26px] font-semibold tracking-tight text-[var(--tf-text)] tabular-nums">
        {value}
      </div>
      <p className="mt-1.5 text-[12px] text-[var(--tf-muted)]">{note}</p>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'empty-state flex flex-col items-center justify-center px-6 py-10 text-center',
        className,
      )}
    >
      <div
        className="mb-4 grid h-12 w-12 place-items-center rounded-xl border border-[var(--tf-border-strong)] bg-[var(--tf-surface-elevated)] text-[var(--tf-accent)]"
        aria-hidden="true"
      >
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-[14px] font-semibold text-[var(--tf-text)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-[12px] leading-relaxed text-[var(--tf-muted)]">
        {description}
      </p>
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
