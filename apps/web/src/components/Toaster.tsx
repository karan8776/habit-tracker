import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon } from './icons';
import { type ToastApi, ToastContext, type ToastOptions } from './toast-context';

interface Toast extends ToastOptions {
  id: string;
}

const DURATION_MS = { default: 6_000, celebrate: 10_000 } as const;
/** Older toasts make way for new ones. */
const MAX_TOASTS = 3;

/**
 * Immediate feedback (Law 4, docs/modules/02-tracker.md §3.3). Toasts sit above the tab bar on
 * phones, are announced politely to screen readers, and go away by themselves.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show(options) {
        const id = crypto.randomUUID();
        setToasts((current) => [...current.slice(-(MAX_TOASTS - 1)), { ...options, id }]);
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), DURATION_MS[options.tone ?? 'default']),
        );
      },
    }),
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return (
    <ToastContext value={api}>
      {children}
      <div
        aria-label="Notifications"
        role="region"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex flex-col items-center gap-2 px-4 [view-transition-name:toasts] md:bottom-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg motion-safe:animate-pop ${
              toast.tone === 'celebrate'
                ? 'border-brand bg-brand-soft text-ink'
                : 'border-line bg-surface text-ink'
            }`}
          >
            <div className="min-w-0 flex-1">{toast.message}</div>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className="press min-h-11 shrink-0 rounded-md px-3 font-semibold text-brand hover:bg-brand-soft"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
              className="press grid size-11 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-surface-muted"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
