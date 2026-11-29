import { useId } from 'react';

interface ChoiceGroupProps<T extends string | number> {
  legend: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** A row of radio buttons styled as a segmented control (keyboard: Tab, then arrow keys). */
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
            className="press relative inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-4 text-sm font-medium has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-strong has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <input
              type="radio"
              name={name}
              // Invisible but covering the whole label: the real input takes the click and focus.
              className="absolute inset-0 cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
