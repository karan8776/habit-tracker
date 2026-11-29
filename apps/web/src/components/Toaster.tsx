import { AnimatePresence } from 'motion/react';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { type ToastApi, ToastContext } from './toast-context';
import { type Toast, ToastItem } from './ToastItem';

const DURATION_MS = { default: 6_000, celebrate: 10_000 } as const;
/** Older toasts make way for new ones. */
const MAX_TOASTS = 3;

/**
 * Immediate feedback (Law 4, docs/modules/02-tracker.md §3.3; docs/08-mobile-app-experience.md
 * §4.7). Toasts slide up just above the tab bar (or a flow's action bar) and the home indicator,
 * stack with the newest on top (up to 3), and go away by themselves: swipe one sideways or tap ×
 * to dismiss it sooner. Touching, hovering or focusing one pauses its timer. Each is announced
 * politely to screen readers.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show(options) {
        const toast: Toast = {
          ...options,
          id: crypto.randomUUID(),
          duration: DURATION_MS[options.tone ?? 'default'],
        };
        setToasts((current) => [...current.slice(-(MAX_TOASTS - 1)), toast]);
      },
    }),
    [],
  );

  return (
    <ToastContext value={api}>
      {children}
      <div
        aria-label="Notifications"
        role="region"
        className="pointer-events-none fixed inset-x-0 bottom-toasts z-30 px-4 [view-transition-name:toasts] md:left-60"
      >
        {/* Newest first: a new toast comes in on top, and the ones below stay where they are. */}
        <div className="relative mx-auto flex max-w-md flex-col gap-2">
          <AnimatePresence initial={false} mode="popLayout">
            {[...toasts].reverse().map((toast) => (
              <ToastItem key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
            ))}
          </AnimatePresence>
        </div>
      </div>
    </ToastContext>
  );
}
