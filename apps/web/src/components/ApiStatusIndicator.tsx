import { type ApiStatus, useApiStatus } from '../api/useApiStatus';

const VIEW: Record<ApiStatus['state'], { label: string; dot: string }> = {
  checking: { label: 'API: checking…', dot: 'bg-ink-muted animate-pulse' },
  healthy: { label: 'API: healthy', dot: 'bg-ok' },
  degraded: { label: 'API: degraded', dot: 'bg-warn' },
  unreachable: { label: 'API: unreachable', dot: 'bg-danger' },
};

/** Shows whether the web app can reach the API and its database. */
export function ApiStatusIndicator() {
  const { status, refresh } = useApiStatus();
  const view = VIEW[status.state];

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${view.dot}`} />
        {view.label}
        {status.state === 'degraded' && status.failing.length > 0 && (
          <span className="font-normal text-ink-muted">
            ({status.failing.join(', ')} unavailable)
          </span>
        )}
      </p>
      {status.state !== 'healthy' && status.state !== 'checking' && (
        <button
          type="button"
          onClick={refresh}
          className="press rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-brand-soft"
        >
          Check again
        </button>
      )}
    </div>
  );
}
