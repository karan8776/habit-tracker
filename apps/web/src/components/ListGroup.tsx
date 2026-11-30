import { type ReactNode, useId } from 'react';
import { ChevronRightIcon } from './icons';
import { Link } from './Link';

interface ListGroupProps {
  /** A small heading above the group. */
  title?: string;
  /** A note under the group. */
  footer?: ReactNode;
  /** Names the list for screen readers when there is no title. */
  label?: string;
  children: ReactNode;
}

/**
 * An inset grouped list (docs/08-mobile-app-experience.md §4.8): rows in one rounded card,
 * separated by hairlines. Holds `ListRow`s, `Switch`es or any other `<li>`-less row content
 * wrapped in `<ListItem>`.
 */
export function ListGroup({ title, footer, label, children }: ListGroupProps) {
  const titleId = useId();
  return (
    <section>
      {title && (
        <h2 id={titleId} className="mb-2 px-4 text-xs font-medium text-ink-muted uppercase">
          {title}
        </h2>
      )}
      <ul
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : label}
        className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface"
      >
        {children}
      </ul>
      {footer && <div className="mt-2 px-4 text-sm text-ink-muted">{footer}</div>}
    </section>
  );
}

/** A row's own content, when it is neither a link nor a button (a switch, a form). */
export function ListItem({ children }: { children: ReactNode }) {
  return <li>{children}</li>;
}

interface ListRowProps {
  label: string;
  /** What it is now, on the right ("Dark", "Monday"). */
  value?: ReactNode;
  icon?: ReactNode;
  /** Opens this screen: the row is a link with a chevron. */
  to?: string;
  /** Does something: the row is a button. */
  onClick?: () => void;
  disabled?: boolean;
  /** Logs out or deletes: in the danger colour. */
  destructive?: boolean;
}

const ROW =
  'press flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left disabled:cursor-default disabled:opacity-60';

export function ListRow({ label, value, icon, to, onClick, disabled, destructive }: ListRowProps) {
  const content = (
    <>
      {icon && (
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center text-brand">
          {icon}
        </span>
      )}
      <span className={`min-w-0 flex-1 font-medium ${destructive ? 'text-danger' : ''}`}>
        {label}
      </span>
      {value && <span className="max-w-[45%] truncate text-ink-muted">{value}</span>}
      {to && <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />}
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className={ROW}>
          {content}
        </Link>
      ) : (
        <button type="button" className={ROW} disabled={disabled} onClick={onClick}>
          {content}
        </button>
      )}
    </li>
  );
}
