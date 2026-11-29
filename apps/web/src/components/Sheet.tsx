import { type ReactNode, useEffect, useId, useRef } from 'react';
import { FlowContext } from './flow-context';
import { CloseIcon } from './icons';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SheetProps {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A modal panel: a bottom sheet on phones (within thumb reach), a centred dialog from `sm` up.
 * Focus moves in, stays in (Tab cycles) and goes back where it was; Escape and the backdrop close it.
 */
export function Sheet({ title, description, onClose, children }: SheetProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => [...(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    // A field that asked for focus (autoFocus) keeps it; otherwise the first option, not Close.
    if (!panel.current?.contains(document.activeElement)) {
      (focusable()[1] ?? focusable()[0] ?? panel.current)?.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
      } else if (event.key === 'Tab') {
        const items = focusable();
        const [first, last] = [items[0], items.at(-1)];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl md:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            {description && <div className="mt-1 text-sm text-ink-muted">{description}</div>}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="press grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>
        {/* A sheet's buttons stay in the sheet, even over a full-screen flow. */}
        <FlowContext value={false}>{children}</FlowContext>
      </div>
    </div>
  );
}
