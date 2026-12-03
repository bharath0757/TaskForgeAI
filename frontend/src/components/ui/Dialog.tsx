import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function NativeDialog({
  id,
  open,
  onClose,
  eyebrow,
  title,
  children,
  className,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        previousFocusRef.current = document.activeElement as HTMLElement | null;
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      previousFocusRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      onClose();
      previousFocusRef.current?.focus();
    };
    const handleClick = (event: MouseEvent) => {
      const rect = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom)
      ) {
        dialog.close();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('click', handleClick);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('click', handleClick);
    };
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={`${id}-title`}
      className={`tf-dialog ${className ?? ''}`}
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--tf-border)] px-6 py-4">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--tf-accent)]">
              {eyebrow}
            </p>
          ) : null}
          <h2
            id={`${id}-title`}
            className="mt-1 text-[18px] font-semibold tracking-tight text-[var(--tf-text)] break-words"
          >
            {title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="dialog-close grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-transparent text-[var(--tf-muted)] transition-colors hover:bg-[var(--tf-surface-elevated)] hover:text-[var(--tf-text)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-[calc(88vh-84px)] overflow-y-auto px-6 py-5">{children}</div>
    </dialog>
  );
}
