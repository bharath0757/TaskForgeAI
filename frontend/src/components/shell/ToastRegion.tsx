import { CheckCircle2, Info, AlertTriangle, X, XCircle } from 'lucide-react';
import { useStudio } from '../../state/StudioContext';

export function ToastRegion() {
  const { toasts, dismissToast } = useStudio();

  return (
    <section
      aria-live="polite"
      aria-label="Workspace notifications"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? XCircle
              : toast.tone === 'warning'
                ? AlertTriangle
                : Info;

        const borderTone =
          toast.tone === 'success'
            ? 'border-[var(--tf-success-border)]'
            : toast.tone === 'error'
              ? 'border-[var(--tf-error-border)]'
              : toast.tone === 'warning'
                ? 'border-[var(--tf-warning-border)]'
                : 'border-[var(--tf-border-strong)]';

        const iconColor =
          toast.tone === 'success'
            ? 'text-[var(--tf-success)]'
            : toast.tone === 'error'
              ? 'text-[var(--tf-error)]'
              : toast.tone === 'warning'
                ? 'text-[var(--tf-warning)]'
                : 'text-[var(--tf-secondary)]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border ${borderTone} bg-[var(--tf-surface)] p-3.5 shadow-xl`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold text-[var(--tf-text)]">{toast.title}</div>
              {toast.description ? (
                <p className="mt-0.5 text-[11.5px] text-[var(--tf-muted)]">{toast.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[var(--tf-muted)] hover:text-[var(--tf-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </section>
  );
}
