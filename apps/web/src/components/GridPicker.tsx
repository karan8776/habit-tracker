import { AnimatePresence } from 'motion/react';
import { type ReactNode, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRightIcon } from './icons';
import { Sheet } from './Sheet';

export interface GridOption<T extends string> {
  value: T;
  /** Its accessible name ("Icon 📖", "Teal"). */
  label: string;
  /** What its tile shows. */
  content: ReactNode;
}

export interface GridGroup<T extends string> {
  /** A small heading over the group's tiles. */
  title?: string;
  options: readonly GridOption<T>[];
}

const COLUMNS = {
  4: 'grid-cols-4',
  6: 'grid-cols-6',
} as const;

interface GridPickerProps<T extends string> {
  /** The field's name: the row's label, and the sheet's title ("Icon", "Colour"). */
  label: string;
  value: T;
  groups: readonly GridGroup<T>[];
  onChange: (value: T) => void;
  /** The current choice as the row shows it: the emoji, or a swatch and its name. */
  display: ReactNode;
  /** Tiles per row in the sheet. */
  columns?: keyof typeof COLUMNS;
  /** Round tiles (colours) instead of rounded squares (emoji). */
  round?: boolean;
}

/**
 * A choice from a grid (docs/08-mobile-app-experience.md §4.6): the field is one row with its
 * current value and a chevron, and tapping it opens a sheet of tiles (an emoji, a colour). Tapping
 * a tile chooses it and closes the sheet. They're radio buttons: with a keyboard, arrows choose and
 * Enter (or Escape) closes it. The sheet is rendered at the end of the page, outside any form, so
 * Enter there never submits the form behind it.
 */
export function GridPicker<T extends string>({
  label,
  value,
  groups,
  onChange,
  display,
  columns = 6,
  round = false,
}: GridPickerProps<T>) {
  const name = useId();
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(crypto.randomUUID())}
        className="press flex min-h-14 w-full items-center gap-3 rounded-control border border-line bg-surface px-4 text-left hover:bg-surface-muted"
      >
        <span className="text-sm font-medium">{label}</span>
        <span className="ml-auto flex min-w-0 items-center gap-2 text-sm text-ink-muted">
          {display}
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-ink-muted" />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <Sheet key={open} title={label} onClose={close}>
              <fieldset className="flex flex-col gap-4">
                <legend className="sr-only">{label}</legend>
                {groups.map((group, index) => (
                  <div key={group.title ?? index} className="flex flex-col gap-2">
                    {group.title && (
                      <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                        {group.title}
                      </p>
                    )}
                    <div className={`grid gap-2 ${COLUMNS[columns]}`}>
                      {group.options.map((option) => (
                        <label
                          key={option.value}
                          className={`press relative flex aspect-square min-h-11 cursor-pointer items-center justify-center border-2 border-transparent has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${
                            round ? 'rounded-full' : 'rounded-control bg-surface-muted'
                          }`}
                        >
                          <input
                            type="radio"
                            name={name}
                            aria-label={option.label}
                            checked={option.value === value}
                            // The sheet opens on the current choice.
                            autoFocus={option.value === value}
                            onChange={() => onChange(option.value)}
                            // A tap (not an arrow key, whose click has no `detail`) closes it.
                            onClick={(event) => {
                              if (event.detail > 0) close();
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                close();
                              }
                            }}
                            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
                          />
                          {option.content}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </fieldset>
            </Sheet>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
