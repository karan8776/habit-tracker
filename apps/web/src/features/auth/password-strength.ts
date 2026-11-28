import { PASSWORD_MIN_LENGTH } from '@habit/shared';

export interface PasswordStrength {
  /** 0 = too short, 1 = weak, 2 = fair, 3 = strong */
  level: 0 | 1 | 2 | 3;
  label: 'Too short' | 'Weak' | 'Fair' | 'Strong';
  hint?: string;
}

const COMMON_PARTS = [
  'password',
  'passw0rd',
  '12345678',
  'qwerty',
  'iloveyou',
  'letmein',
  'abcdefgh',
  'welcome',
  'admin',
];

const LONGER_HINT = 'Longer is stronger: try a short sentence you’ll remember.';

/**
 * A quick strength hint for the sign-up form (docs/04-ux-and-navigation.md §2.0). Only the
 * minimum length is a rule (checked by the shared schema and the API); the rest is advice.
 * Long passphrases score well, because length matters more than symbols.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      level: 0,
      label: 'Too short',
      hint: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
    };
  }

  const lower = password.toLowerCase();
  if (new Set(password).size <= 3 || COMMON_PARTS.some((part) => lower.includes(part))) {
    return { level: 1, label: 'Weak', hint: 'Avoid common words and repeated characters.' };
  }

  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((kind) =>
    kind.test(password),
  ).length;
  const score = Number(password.length >= 14) + Number(password.length >= 20) + Number(kinds >= 3);

  if (score >= 2) return { level: 3, label: 'Strong' };
  if (score === 1) return { level: 2, label: 'Fair', hint: LONGER_HINT };
  return { level: 1, label: 'Weak', hint: LONGER_HINT };
}
