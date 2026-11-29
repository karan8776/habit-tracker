import { createContext, type ReactNode, useContext } from 'react';

export interface ToastOptions {
  message: ReactNode;
  /** `celebrate` stays longer and stands out (milestones). */
  tone?: 'default' | 'celebrate';
  /** e.g. Undo. Pressing it also dismisses the toast. */
  action?: { label: string; onClick: () => void };
}

export interface ToastApi {
  show(toast: ToastOptions): void;
}

export const ToastContext = createContext<ToastApi | null>(null);

/** Short, dismissible messages ("🔥 13 · +1 vote for I am a runner", Undo). */
export function useToast(): ToastApi {
  const toasts = useContext(ToastContext);
  if (!toasts) throw new Error('useToast must be used inside <ToastProvider>');
  return toasts;
}
