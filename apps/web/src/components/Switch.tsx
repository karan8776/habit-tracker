import { type InputHTMLAttributes, type ReactNode, useId } from 'react';

interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

/**
 * A native switch (docs/08-mobile-app-experience.md §4.8): a checkbox with `role="switch"`, so
 * keyboard and screen readers work as for any checkbox, drawn as an iOS-style track and thumb.
 * The whole row is the tap target.
 */
export function Switch({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  ...props
}: SwitchProps) {
  const id = useId();
  const descriptionId = description ? `${id}-description` : undefined;
  return (
    <label
      htmlFor={id}
      className="press flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-2.5 has-disabled:cursor-default has-disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        {description && (
          <span id={descriptionId} className="block text-sm text-ink-muted">
            {description}
          </span>
        )}
      </span>
      <input
        {...props}
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={descriptionId}
        onChange={(event) => onCheckedChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative inline-block h-8 w-13 shrink-0 rounded-full bg-line transition-colors duration-(--duration-fast) peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand after:absolute after:top-1 after:left-1 after:size-6 after:rounded-full after:bg-white after:shadow-raised after:transition-transform after:duration-(--duration-base) after:ease-(--ease-standard) peer-checked:after:translate-x-5 motion-reduce:transition-none motion-reduce:after:transition-none"
      />
    </label>
  );
}
