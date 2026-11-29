import { type ReactNode, use } from 'react';
import { FlowContext } from './flow-context';

interface ActionBarProps {
  children: ReactNode;
}

/**
 * A form's buttons (Back · Next, Cancel · Save). In a FlowLayout it's pinned to the bottom of the
 * screen, above the keyboard (`--keyboard-inset`, from useKeyboardInset), so the next step is
 * always in reach of a thumb, however short or long the form. It stays inside the form (only its
 * position is fixed), so a submit button still submits it. Anywhere else (a sheet, an inline
 * edit) it's a plain row. Either way the main action goes last, on the right.
 */
export function ActionBar({ children }: ActionBarProps) {
  const inFlow = use(FlowContext);
  if (!inFlow) {
    return <div className="flex flex-wrap items-center justify-between gap-2">{children}</div>;
  }
  // Lined up with the screen's content column (the sidebar is 15rem wide from md up).
  return (
    <div
      data-action-bar=""
      className="fixed inset-x-0 bottom-(--keyboard-inset,0px) z-20 border-t border-line bg-canvas/85 backdrop-blur-xl md:left-60"
    >
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 pt-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-var(--keyboard-inset,0px)))] md:px-8">
        {children}
      </div>
    </div>
  );
}
