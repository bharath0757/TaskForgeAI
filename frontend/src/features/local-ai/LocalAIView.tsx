import { useEffect, useRef, useState } from 'react';
import { Activity, Clock, Cpu, Gauge, HardDrive, ServerCrash, Zap } from 'lucide-react';
import type { LocalAIResponse, LocalAISettings } from '../../api/types';
import { EmptyState, MetricCard, Panel } from '../../components/ui/Panel';
import { Chip, StatusBadge } from '../../components/ui/StatusBadge';
import { formatBytes, formatDuration, formatNumber, formatTimestamp } from '../../lib/format';
import { RECORDED_MODE, EXECUTION_UNAVAILABLE } from '../../api/mode';

const RECOMMENDED_MODELS = [
  {
    name: 'gemma4:12b',
    tier: 'DEFAULT',
    description: 'Default local coding model. Verify output quality against every gate.',
  },
  {
    name: 'qwen2.5-coder:14b',
    tier: 'OPTIONAL',
    description: 'Higher-quality alternative when memory and observed inference latency allow it.',
  },
  {
    name: 'qwen3-coder:30b',
    tier: 'ADVANCED',
    description: 'Advanced model for larger memory machines after testing actual inference.',
  },
];

export function LocalAIView({
  localAI,
  localAIError,
  onSave,
  onTest,
  saving,
  testing,
}: {
  localAI: LocalAIResponse | undefined;
  localAIError: Error | null;
  onSave: (csrfToken: string, settings: LocalAISettings) => void;
  onTest: (csrfToken: string) => void;
  saving: boolean;
  testing: boolean;
}) {
  const [draft, setDraft] = useState<LocalAISettings | null>(() =>
    localAI?.settings ? structuredClone(localAI.settings) : null,
  );
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const lastSettingsJsonRef = useRef<string>(
    localAI?.settings ? JSON.stringify(localAI.settings) : '',
  );

  useEffect(() => {
    if (!localAI?.settings) return;
    const serialized = JSON.stringify(localAI.settings);
    if (serialized !== lastSettingsJsonRef.current && !dirtyRef.current) {
      lastSettingsJsonRef.current = serialized;
      setDraft(structuredClone(localAI.settings));
      setDirty(false);
    }
  }, [localAI?.settings]);

  if (RECORDED_MODE) {
    return <Panel title="Local engine offline" subtitle="Ollama / gemma4:12b">
      <p className="p-5 text-[13px] text-[var(--tf-text)]">{EXECUTION_UNAVAILABLE} No API key is required. This deployment does not probe your computer or expose its services.</p>
    </Panel>;
  }

  if (!localAI || !draft) {
    return (
      <div className="space-y-4">
        {localAIError ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] p-4 text-[12.5px] text-[var(--tf-error)]"
          >
            {localAIError.message}
          </div>
        ) : null}
        <Panel title="Local AI runtime" subtitle="Connecting to /api/local-ai">
          <EmptyState
            icon={Cpu}
            title="Connecting to Local AI settings"
            description="Reading your local Ollama runtime configuration from the TaskForge backend. Other workspace views remain available."
          />
        </Panel>
      </div>
    );
  }

  const status = localAI.status;
  const selectedModel = status.selected_model;
  const stats = localAI.stats;
  const checking = Boolean(localAI.checking || testing);
  const busy = saving || testing;

  const runtimeLabel = checking
    ? 'Checking connection'
    : status.ready
      ? 'Ready for inference'
      : status.reachable
        ? 'Model not ready'
        : 'Ollama offline';

  const installedSet = new Set(status.installed_models.map((m) => m.name));
  const modelChoices = Array.from(
    new Set([
      draft.model,
      'qwen2.5-coder:7b',
      'qwen2.5-coder:14b',
      'qwen3-coder:30b',
      ...installedSet,
    ]),
  ).filter(Boolean);

  const updateOllama = <K extends keyof LocalAISettings['ollama']>(
    key: K,
    value: LocalAISettings['ollama'][K],
  ) => {
    setDraft((prev) => (prev ? { ...prev, ollama: { ...prev.ollama, [key]: value } } : prev));
    setDirty(true);
  };

  const updatePolicy = <K extends keyof LocalAISettings['policy']>(
    key: K,
    value: LocalAISettings['policy'][K],
  ) => {
    setDraft((prev) => (prev ? { ...prev, policy: { ...prev.policy, [key]: value } } : prev));
    setDirty(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!e.currentTarget.reportValidity() || busy || !dirty) return;
    onSave(localAI.csrf_token, { ...draft, provider: 'ollama' });
    setDirty(false);
  };

  return (
    <div className="space-y-6">
      {localAIError ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] px-4 py-3 text-[12.5px] text-[var(--tf-error)]"
        >
          {localAIError.message}
        </div>
      ) : null}

      {/* Hero Strip */}
      <section className="rounded-xl border border-[var(--tf-border-strong)] bg-[var(--tf-surface)] p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-[var(--tf-accent)]/40 bg-[var(--tf-accent-muted)] text-[var(--tf-accent)]">
              <Cpu className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tf-accent)]">
                LOCAL INFERENCE RUNTIME
              </p>
              <h2 className="mt-1 text-[20px] font-semibold tracking-tight text-[var(--tf-text)]">
                Ollama, on your hardware.
              </h2>
              <p className="mt-1 max-w-2xl text-[12.5px] text-[var(--tf-muted)]">
                Your coding model runs locally via TaskForge&apos;s authorized loopback backend. No API key is required.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <StatusBadge
              status={checking ? 'pending' : status.ready ? 'pass' : 'blocked'}
              label={runtimeLabel}
            />
            <button
              type="button"
              id="local-test"
              disabled={checking || busy}
              onClick={() => onTest(localAI.csrf_token)}
              className="rounded-lg bg-[var(--tf-accent)] px-4 py-2 text-[12.5px] font-semibold text-[var(--tf-accent-fg)] transition-colors hover:bg-[var(--tf-accent-hover)] disabled:opacity-50"
            >
              {checking ? 'Checking connection…' : 'Test connection'}
            </button>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[var(--tf-border)] pt-4 sm:grid-cols-4 text-[12px]">
          <div>
            <dt className="text-[var(--tf-muted)]">Configured model</dt>
            <dd className="mt-1 font-mono font-medium text-[var(--tf-text)]">
              {selectedModel?.name || localAI.settings.model}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--tf-muted)]">Runtime version</dt>
            <dd className="mt-1 font-mono text-[var(--tf-text)]">
              {status.version ?? 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--tf-muted)]">Loaded in memory</dt>
            <dd className="mt-1 text-[var(--tf-text)]">
              {status.reachable ? (selectedModel?.loaded ? 'Yes' : 'No') : 'Unknown'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--tf-muted)]">Last connection check</dt>
            <dd className="mt-1 text-[var(--tf-text)]">{formatTimestamp(status.checked_at)}</dd>
          </div>
        </dl>
      </section>

      {!checking && !status.reachable ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] px-4 py-3 text-[12.5px] text-[var(--tf-warning)]"
        >
          <strong className="block font-semibold">Ollama is not connected</strong>
          <p className="mt-0.5">
            Start Ollama on this computer ({status.endpoint}) and test the connection. You can edit settings while offline; generation cannot run until Ollama and the selected model are available.
          </p>
        </div>
      ) : !checking && !selectedModel?.installed ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--tf-warning-border)] bg-[var(--tf-warning-bg)] px-4 py-3 text-[12.5px] text-[var(--tf-warning)]"
        >
          <strong className="block font-semibold">The configured model is not installed</strong>
          <p className="mt-0.5">
            Run <code className="font-mono">ollama pull {localAI.settings.model}</code> in your terminal, or select an installed model below.
          </p>
        </div>
      ) : null}

      {status.errors.map((err, i) => (
        <div
          key={i}
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--tf-error-border)] bg-[var(--tf-error-bg)] px-4 py-3 text-[12.5px] text-[var(--tf-error)]"
        >
          <ServerCrash className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <strong className="font-mono">{err.code ?? 'runtime_error'}</strong>
            <p>{err.message}</p>
          </div>
        </div>
      ))}

      {/* Live Inference Telemetry */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Inference requests"
          value={stats.available ? formatNumber(stats.requests) : '—'}
          note={
            stats.available
              ? `${formatNumber(stats.failures)} recorded failures`
              : 'No actual inference statistics yet'
          }
          icon={Activity}
          tone="accent"
        />
        <MetricCard
          title="Generated tokens"
          value={stats.available ? formatNumber(stats.completion_tokens) : '—'}
          note="Token counts reported by runtime"
          icon={Zap}
          tone="neutral"
        />
        <MetricCard
          title="Generation speed"
          value={stats.available ? formatNumber(stats.tokens_per_second, ' t/s') : '—'}
          note="Observed throughput, not estimated"
          icon={Gauge}
          tone="success"
        />
        <MetricCard
          title="Last request duration"
          value={stats.available ? formatDuration(stats.last_duration_seconds) : '—'}
          note={stats.available ? stats.current_stage || 'Idle' : 'Waiting for real generation'}
          icon={Clock}
          tone="neutral"
        />
      </div>

      {/* Main Settings & Hardware Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(290px,1fr)]">
        <div className="space-y-6 min-w-0">
          <Panel
            title="Inference settings"
            subtitle="Saved changes apply to subsequent CLI runs. Ongoing runs keep their configuration."
            action={<Chip className="font-mono" >
              <span id="local-pending">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Settings saved'}</span>
            </Chip>}
          >
            <form id="local-settings-form" onSubmit={handleSubmit} className="p-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="local-model" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Model for next run
                  </label>
                  <select
                    id="local-model"
                    disabled={busy}
                    value={draft.model}
                    onChange={(e) => {
                      setDraft((prev) => (prev ? { ...prev, model: e.target.value } : prev));
                      setDirty(true);
                    }}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 text-[12.5px] text-[var(--tf-text)]"
                  >
                    {modelChoices.map((name) => (
                      <option key={name} value={name}>
                        {name}
                        {installedSet.has(name) ? ' · installed' : ' · not installed'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="local-ollama-endpoint" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Ollama endpoint
                  </label>
                  <input
                    id="local-ollama-endpoint"
                    type="url"
                    required
                    disabled={busy}
                    value={draft.ollama.endpoint}
                    onChange={(e) => updateOllama('endpoint', e.target.value)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                  <small className="mt-1 block text-[11px] text-[var(--tf-muted)]">
                    Loopback only. Default: http://127.0.0.1:11434
                  </small>
                </div>

                <div>
                  <label htmlFor="local-policy-request_timeout" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Request timeout (seconds)
                  </label>
                  <input
                    id="local-policy-request_timeout"
                    type="number"
                    required
                    min={1}
                    max={3600}
                    step={1}
                    disabled={busy}
                    value={draft.policy.request_timeout}
                    onChange={(e) => updatePolicy('request_timeout', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-policy-request_retries" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Retry limit
                  </label>
                  <input
                    id="local-policy-request_retries"
                    type="number"
                    required
                    min={0}
                    max={5}
                    step={1}
                    disabled={busy}
                    value={draft.policy.request_retries}
                    onChange={(e) => updatePolicy('request_retries', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-ollama-concurrency" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Concurrent requests
                  </label>
                  <input
                    id="local-ollama-concurrency"
                    type="number"
                    required
                    min={1}
                    max={4}
                    step={1}
                    disabled={busy}
                    value={draft.ollama.concurrency}
                    onChange={(e) => updateOllama('concurrency', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-ollama-context_window" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Context window (tokens)
                  </label>
                  <input
                    id="local-ollama-context_window"
                    type="number"
                    required
                    min={4096}
                    max={262144}
                    step={1}
                    disabled={busy}
                    value={draft.ollama.context_window}
                    onChange={(e) => updateOllama('context_window', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-policy-max_output_tokens" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Maximum output tokens
                  </label>
                  <input
                    id="local-policy-max_output_tokens"
                    type="number"
                    required
                    min={1}
                    max={32768}
                    step={1}
                    disabled={busy}
                    value={draft.policy.max_output_tokens}
                    onChange={(e) => updatePolicy('max_output_tokens', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-ollama-temperature" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Temperature
                  </label>
                  <input
                    id="local-ollama-temperature"
                    type="number"
                    required
                    min={0}
                    max={2}
                    step={0.05}
                    disabled={busy}
                    value={draft.ollama.temperature}
                    onChange={(e) => updateOllama('temperature', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-ollama-top_p" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Top-p
                  </label>
                  <input
                    id="local-ollama-top_p"
                    type="number"
                    required
                    min={0.01}
                    max={1}
                    step={0.01}
                    disabled={busy}
                    value={draft.ollama.top_p}
                    onChange={(e) => updateOllama('top_p', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-ollama-seed" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Seed
                  </label>
                  <input
                    id="local-ollama-seed"
                    type="number"
                    required
                    min={0}
                    max={2147483647}
                    step={1}
                    disabled={busy}
                    value={draft.ollama.seed}
                    onChange={(e) => updateOllama('seed', Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div>
                  <label htmlFor="local-ollama-keep_alive" className="block text-[12px] font-medium text-[var(--tf-text)]">
                    Keep model loaded
                  </label>
                  <input
                    id="local-ollama-keep_alive"
                    type="text"
                    required
                    disabled={busy}
                    value={draft.ollama.keep_alive}
                    onChange={(e) => updateOllama('keep_alive', e.target.value)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-[var(--tf-border-strong)] bg-[var(--tf-canvas)] px-3 font-mono text-[12px] text-[var(--tf-text)]"
                  />
                </div>

                <div className="flex items-center gap-2.5 pt-6">
                  <input
                    id="local-ollama-stream"
                    type="checkbox"
                    disabled={busy}
                    checked={draft.ollama.stream}
                    onChange={(e) => updateOllama('stream', e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--tf-accent)]"
                  />
                  <label htmlFor="local-ollama-stream" className="text-[12px] text-[var(--tf-text)]">
                    Stream inference responses
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tf-border)] pt-4">
                <span className="text-[11.5px] text-[var(--tf-muted)]">
                  Provider: local Ollama · no API key required
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || !dirty}
                    onClick={() => {
                      setDraft(structuredClone(localAI.settings));
                      setDirty(false);
                    }}
                    className="rounded-lg border border-[var(--tf-border-strong)] px-3 py-1.5 text-[12px] font-medium text-[var(--tf-text)] disabled:opacity-40"
                  >
                    Discard changes
                  </button>
                  <button
                    type="submit"
                    id="local-save"
                    disabled={busy || !dirty}
                    className="rounded-lg bg-[var(--tf-accent)] px-4 py-1.5 text-[12px] font-semibold text-[var(--tf-accent-fg)] hover:bg-[var(--tf-accent-hover)] disabled:opacity-40"
                  >
                    {saving ? 'Saving settings…' : 'Save for next run'}
                  </button>
                </div>
              </div>
            </form>
          </Panel>

          {/* Installed Models */}
          <Panel
            title="Installed models"
            subtitle="Model inventory reported by your local Ollama instance"
            action={<Chip>{status.installed_models.length} installed</Chip>}
          >
            {!status.reachable ? (
              <EmptyState
                icon={HardDrive}
                title="Model inventory unavailable"
                description="Ollama could not be reached. Start the local Ollama service and test connection."
              />
            ) : status.installed_models.length === 0 ? (
              <EmptyState
                icon={HardDrive}
                title="No local models found"
                description="Pull a model in your terminal first, e.g. ollama pull qwen2.5-coder:7b"
              />
            ) : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Installed Ollama models">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Installed Ollama models</caption>
                  <thead>
                    <tr className="border-b border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--tf-muted)]">
                      <th scope="col" className="px-4 py-2.5 font-medium">Model</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Size</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Digest</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tf-border)] text-[12px]">
                    {status.installed_models.map((m) => (
                      <tr key={m.name}>
                        <td className="px-4 py-3">
                          <div className="font-mono font-medium text-[var(--tf-text)]">{m.name}</div>
                          <div className="text-[11px] text-[var(--tf-muted)]">
                            {[m.details?.parameter_size, m.details?.quantization_level]
                              .filter(Boolean)
                              .join(' · ') || 'Local weights'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[var(--tf-muted)]">
                          {formatBytes(m.size_bytes)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--tf-muted)] max-w-[140px] truncate">
                          {m.digest ?? 'Unavailable'}
                        </td>
                        <td className="px-4 py-3">
                          {draft.model === m.name ? (
                            <Chip tone="accent">{dirty ? 'Selected in editor' : 'Configured'}</Chip>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setDraft((prev) => (prev ? { ...prev, model: m.name } : prev));
                                setDirty(true);
                              }}
                              className="text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
                            >
                              Use this model
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        {/* Right Column: Hardware Profile + Recommended Models */}
        <div className="space-y-6 min-w-0">
          <Panel
            title="Machine profile"
            subtitle="Detected on the host running TaskForge"
            action={<Chip>{status.hardware.detected ? 'Detected' : 'Unavailable'}</Chip>}
          >
            <div className="p-5 space-y-3 text-[12px]">
              <dl className="divide-y divide-[var(--tf-border)]">
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">System memory</dt>
                  <dd className="font-mono text-[var(--tf-text)]">
                    {formatBytes(status.hardware.ram_total_bytes)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-[var(--tf-muted)]">Available memory</dt>
                  <dd className="font-mono text-[var(--tf-text)]">
                    {formatBytes(status.hardware.ram_available_bytes)}
                  </dd>
                </div>
                {status.hardware.gpus.length > 0 ? (
                  status.hardware.gpus.map((gpu, idx) => (
                    <div key={idx} className="py-2 space-y-1">
                      <div className="font-semibold text-[var(--tf-text)]">{gpu.name || 'Detected GPU'}</div>
                      <div className="flex justify-between text-[11px] text-[var(--tf-muted)]">
                        <span>Total / Free VRAM</span>
                        <span className="font-mono">
                          {formatBytes(gpu.memory_total_bytes)} / {formatBytes(gpu.memory_free_bytes)}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="text-[var(--tf-muted)]">GPU information</dt>
                    <dd className="text-[var(--tf-text)]">Not detected</dd>
                  </div>
                )}
              </dl>

              <div className="rounded-lg border border-[var(--tf-border)] bg-[var(--tf-surface-subtle)] p-3 text-[11.5px] text-[var(--tf-muted)]">
                <strong className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--tf-secondary)]">
                  Hardware guidance
                </strong>
                <p className="mt-1">
                  {status.hardware.recommendation ||
                    'Start with qwen2.5-coder:7b and concurrency 1, then observe actual memory and latency.'}
                </p>
              </div>
            </div>
          </Panel>

          <Panel
            title="Supported coding models"
            subtitle="Recommended starting models for TaskForge AI"
          >
            <div className="divide-y divide-[var(--tf-border)] px-5 py-1">
              {RECOMMENDED_MODELS.map((item) => {
                const isSelected = draft.model === item.name;
                return (
                  <div key={item.name} className="py-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--tf-muted)]">
                        {item.tier}
                      </span>
                      {isSelected ? <Chip tone="accent">Selected</Chip> : null}
                    </div>
                    <h3 className="mt-1 font-mono text-[13px] font-semibold text-[var(--tf-text)]">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-[11.5px] text-[var(--tf-muted)]">{item.description}</p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setDraft((prev) => (prev ? { ...prev, model: item.name } : prev));
                        setDirty(true);
                      }}
                      className="mt-2 text-[12px] font-medium text-[var(--tf-accent)] hover:underline"
                    >
                      {isSelected ? 'Selected in editor' : 'Select model'}
                    </button>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
