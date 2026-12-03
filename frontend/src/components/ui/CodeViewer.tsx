import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

/**
 * Renders untrusted code, unified diffs, or generated instructions purely as escaped text nodes.
 * Never evaluates HTML, Markdown scripts, or ANSI injections.
 */
export function CodeViewer({
  title,
  content,
  filename,
  diffMode = false,
  maxHeightClass = 'max-h-96',
}: {
  title: string;
  content: string;
  filename?: string;
  diffMode?: boolean;
  maxHeightClass?: string;
}) {
  const [copied, setCopied] = useState(false);

  const lines = content.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const handleDownload = () => {
    if (!filename) return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-canvas)] overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] px-3 py-2">
        <span className="font-mono text-[11px] font-medium text-[var(--tf-muted)] truncate">
          {title}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${title}`}
            className="inline-flex items-center gap-1 rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-2 py-1 text-[11px] font-medium text-[var(--tf-text)] transition-colors hover:bg-[var(--tf-surface-elevated)]"
          >
            {copied ? <Check className="h-3 w-3 text-[var(--tf-success)]" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {filename ? (
            <button
              type="button"
              onClick={handleDownload}
              aria-label={`Download ${filename}`}
              className="inline-flex items-center gap-1 rounded border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] px-2 py-1 text-[11px] font-medium text-[var(--tf-text)] transition-colors hover:bg-[var(--tf-surface-elevated)]"
            >
              <Download className="h-3 w-3" />
              <span>Download</span>
            </button>
          ) : null}
        </div>
      </div>
      <div
        className={`overflow-auto ${maxHeightClass} p-3 font-mono text-[12px] leading-relaxed`}
        tabIndex={0}
        role="region"
        aria-label={title}
      >
        {lines.map((line, index) => {
          const isAdd = diffMode && line.startsWith('+') && !line.startsWith('+++');
          const isDel = diffMode && line.startsWith('-') && !line.startsWith('---');
          const isHunk = diffMode && (line.startsWith('@@') || line.startsWith('diff --git'));

          return (
            <div
              key={index}
              className={
                isAdd
                  ? 'bg-[var(--tf-success-bg)] text-[var(--tf-success)] px-2 rounded-sm whitespace-pre-wrap break-all'
                  : isDel
                    ? 'bg-[var(--tf-error-bg)] text-[var(--tf-error)] px-2 rounded-sm whitespace-pre-wrap break-all'
                    : isHunk
                      ? 'text-[var(--tf-secondary)] px-2 font-semibold whitespace-pre-wrap break-all'
                      : 'text-[var(--tf-text)] px-2 whitespace-pre-wrap break-all'
              }
            >
              <span className="mr-3 inline-block w-7 select-none text-right text-[var(--tf-muted)] opacity-60">
                {index + 1}
              </span>
              {line}
            </div>
          );
        })}
      </div>
    </div>
  );
}
