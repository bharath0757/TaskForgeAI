export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}m ${secs}s`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable';
  }
  return `${Math.round(value * 100)}%`;
}

export function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Not detected';
  }
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(0)} MiB`;
  return `${Math.round(value / 1024)} KiB`;
}

export function formatNumber(value: number | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value)}${suffix}`;
}

export function formatTimestamp(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function shortSha(sha: string | null | undefined, length = 12): string {
  if (!sha) return 'Not configured';
  return sha.slice(0, length);
}

export function attemptNumber(attempt: string | number | null | undefined): string {
  if (typeof attempt === 'number') return String(attempt + 1);
  if (typeof attempt === 'string') {
    const match = attempt.match(/-attempt-(\d+)$/);
    if (match?.[1]) return String(Number(match[1]) + 1);
    if (attempt) return attempt;
  }
  return 'Revalidation';
}

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function repoShortName(url: string | null | undefined): string {
  if (!url) return 'Repository not configured';
  try {
    return new URL(url).pathname.replace(/^\//, '').replace(/\.git$/, '') || url;
  } catch {
    return url;
  }
}
