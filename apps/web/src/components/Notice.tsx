import type { ReactNode } from 'react';

type Tone = 'info' | 'success' | 'warning' | 'error';

const TONES: Record<Tone, string> = {
  info: 'border-line bg-surface-muted text-ink',
  success: 'border-ok/40 bg-surface-muted text-ink',
  warning: 'border-warn/40 bg-surface-muted text-ink',
  error: 'border-danger/40 bg-surface-muted text-ink',
};

const DOTS: Record<Tone, string> = {
  info: 'bg-brand',
  success: 'bg-ok',
  warning: 'bg-warn',
  error: 'bg-danger',
};

/** An inline message. Errors are announced to screen readers straight away. */
export function Notice({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'note'}
      className={`flex gap-3 rounded-xl border px-4 py-3 text-sm ${TONES[tone]}`}
    >
      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${DOTS[tone]}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
