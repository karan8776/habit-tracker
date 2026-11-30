import { type ReactNode, useId } from 'react';
import { Button } from './Button';
import { Link } from './Link';
import { SheetFrame } from './Sheet';

interface SheetActionBase {
  label: string;
  /** A second line: what it does, or what it currently says. */
  detail?: ReactNode;
  icon?: ReactNode;
  /** The current choice (e.g. what the day is logged as). */
  current?: boolean;
  /** Deletes or throws something away: listed last, in a group of its own. */
  destructive?: boolean;
}

export type SheetAction = SheetActionBase &
  (
    | {
        /**
         * Runs the action. The sheet doesn't close by itself: close it here, or show the next step
         * (⋯ → Skip opens the reasons).
         */
        onSelect: () => void;
        to?: undefined;
      }
    | {
        /** Opens this screen: the action is a link (the screen it leaves takes the sheet away). */
        to: string;
        onSelect?: () => void;
      }
  );

interface ActionSheetProps {
  title: string;
  description?: ReactNode;
  actions: readonly SheetAction[];
  onClose: () => void;
  cancelLabel?: string;
}

/**
 * A short list of actions, or a confirmation (docs/08-mobile-app-experience.md §4.7): each
 * action with its icon, destructive ones in a separate group at the end, then Cancel. A bottom
 * sheet on phones (drag it down to close), a centred dialog from `sm` up; Escape and the backdrop
 * cancel too. Used by ⋯ on Today and Habits, "+" on Habits (whose actions are links), and to confirm
 * archiving, discarding a draft or logging out.
 */
export function ActionSheet({
  title,
  description,
  actions,
  onClose,
  cancelLabel = 'Cancel',
}: ActionSheetProps) {
  const titleId = useId();
  const descriptionId = useId();
  const groups = [
    actions.filter((action) => !action.destructive),
    actions.filter((action) => action.destructive),
  ].filter((group) => group.length > 0);

  return (
    <SheetFrame
      labelledBy={titleId}
      describedBy={description ? descriptionId : undefined}
      onClose={onClose}
      header={
        <div className="px-6 pt-3 pb-4 text-center sm:pt-6">
          <h2 id={titleId} className="text-headline">
            {title}
          </h2>
          {description && (
            <div id={descriptionId} className="mt-1 text-sm text-ink-muted">
              {description}
            </div>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {groups.map((group) => (
          <ul
            key={group[0]!.label}
            className="divide-y divide-line overflow-hidden rounded-card bg-surface-muted"
          >
            {group.map((action) => (
              <li key={action.label}>
                <ActionRow action={action} />
              </li>
            ))}
          </ul>
        ))}
        <Button variant="secondary" onClick={onClose} className="min-h-12 w-full rounded-card">
          {cancelLabel}
        </Button>
      </div>
    </SheetFrame>
  );
}

function ActionRow({ action }: { action: SheetAction }) {
  const labelId = useId();
  const detailId = useId();
  const { label, detail, icon, current = false, destructive = false } = action;
  const iconStyle = destructive
    ? 'bg-danger/10 text-danger'
    : current
      ? 'bg-brand text-on-brand'
      : 'bg-surface text-brand';

  const row = {
    onClick: action.onSelect,
    'aria-labelledby': labelId,
    'aria-describedby': detail ? detailId : undefined,
    'aria-current': current || undefined,
    className: `press flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-line/40 focus-visible:-outline-offset-2 ${
      destructive ? 'text-danger' : 'text-ink'
    } ${current ? 'bg-brand-soft' : ''}`,
  };
  const content = (
    <>
      {icon && (
        <span
          aria-hidden="true"
          className={`grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-5 ${iconStyle}`}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2">
          <span id={labelId} className="font-semibold">
            {label}
          </span>
          {current && (
            <span aria-hidden="true" className="text-xs font-medium text-brand-strong">
              Current
            </span>
          )}
        </span>
        {detail && (
          <span id={detailId} className="block text-sm text-ink-muted">
            {detail}
          </span>
        )}
      </span>
    </>
  );
  return action.to === undefined ? (
    <button type="button" {...row}>
      {content}
    </button>
  ) : (
    <Link to={action.to} {...row}>
      {content}
    </Link>
  );
}
