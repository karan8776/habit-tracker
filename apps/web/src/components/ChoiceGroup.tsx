import { useId } from 'react';
import { CheckIcon } from './icons';

interface ChoiceGroupProps<T extends string | number> {
  legend: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

/**
 * A choice of a few short options, as chips (docs/08-mobile-app-experience.md §4.6): the chosen one
 * fills with the brand colour and gets a check mark. They're radio buttons (keyboard: Tab, then
 * the arrow keys).
 */
export function ChoiceGroup<T extends string | number>({
  legend,
  value,
  options,
  onChange,
  disabled,
}: ChoiceGroupProps<T>) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={String(option.value)}
            className="group press relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <input
              type="radio"
              name={name}
              // Invisible but covering the whole chip: the real input takes the click and focus.
              className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-not-allowed"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <CheckIcon
              strokeWidth={3}
              className="-ml-1 hidden size-4 shrink-0 group-has-checked:block"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
