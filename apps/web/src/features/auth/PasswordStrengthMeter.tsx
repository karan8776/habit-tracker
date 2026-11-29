import { passwordStrength } from './password-strength';

const BAR_COLOURS = ['bg-line', 'bg-danger', 'bg-warn', 'bg-ok'] as const;

/** Three bars plus a text label (never colour alone). */
export function PasswordStrengthMeter({ password }: { password: string }) {
  const strength = passwordStrength(password);
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="flex flex-1 gap-1">
          {[1, 2, 3].map((bar) => (
            <span
              key={bar}
              className={`h-1.5 flex-1 rounded-full ${
                strength.level >= bar ? BAR_COLOURS[strength.level] : 'bg-line'
              }`}
            />
          ))}
        </span>
        <span className="w-16 text-right font-medium">{strength.label}</span>
      </span>
      {strength.hint && <span>{strength.hint}</span>}
    </span>
  );
}
