import { describe, expect, it } from 'vitest';
import { passwordStrength } from './password-strength';

describe('passwordStrength', () => {
  it.each([
    ['', 'Too short'],
    ['abc123', 'Too short'],
    ['aaaaaaaaaaaa', 'Weak'], // repeated characters
    ['mypassword2026', 'Weak'], // common word
    ['qwertyuiop12', 'Weak'],
    ['sunflowers', 'Weak'], // 10 lowercase letters only
    ['Sunflowers7', 'Fair'], // 3 kinds of characters
    ['sunflowerfields', 'Fair'], // 15 characters
    ['Sunflower fields 7', 'Strong'],
    ['correct horse battery staple', 'Strong'], // long passphrase
  ])('%j is %s', (password, label) => {
    expect(passwordStrength(password).label).toBe(label);
  });

  it('gives a hint unless the password is strong', () => {
    expect(passwordStrength('short').hint).toBe('Use at least 10 characters.');
    expect(passwordStrength('sunflowers').hint).toMatch(/Longer is stronger/);
    expect(passwordStrength('correct horse battery staple').hint).toBeUndefined();
  });
});
