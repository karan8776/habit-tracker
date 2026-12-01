import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WCAG 2 contrast of the design tokens in index.css, in both themes. jsdom can't paint, so this
 * reads the token values themselves: text must reach 4.5:1 (AA) on every surface it is used on.
 */
const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');

function block(start: string): Record<string, string> {
  const open = css.indexOf('{', css.indexOf(start));
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  return Object.fromEntries(
    [...css.slice(open, end).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [
      m[1]!,
      m[2]!,
    ]),
  );
}

const light = block(':root {');
const dark = block(":root[data-theme='dark']");

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, share: number): Rgb =>
  a.map((v, i) => v * share + b[i]! * (1 - share)) as Rgb;
const luminance = ([r, g, b]: Rgb) => {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const HABIT_COLORS = ['teal', 'blue', 'violet', 'pink', 'red', 'orange', 'amber', 'green'];

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('%s theme contrast (WCAG AA, 4.5:1 for text)', (_name, t) => {
  const c = (token: string) => rgb(t[token]!);
  const grounds = ['canvas', 'surface', 'surface-muted', 'brand-soft'];

  it('reads every token', () => {
    expect(Object.keys(t).length).toBeGreaterThan(20);
  });

  it.each(grounds)('ink and muted ink are readable on %s', (ground) => {
    expect(contrast(c('ink'), c(ground))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c('ink-muted'), c(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['canvas', 'surface'])('brand text is readable on %s', (ground) => {
    expect(contrast(c('brand'), c(ground))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c('brand-strong'), c(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it('text on a brand button is readable', () => {
    expect(contrast(c('on-brand'), c('brand'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['ok', 'warn', 'danger'])('%s text is readable on the surface', (token) => {
    expect(contrast(c(token), c('surface'))).toBeGreaterThanOrEqual(4.5);
  });

  // A habit colour as text sits on the plain surface (stat tiles); on its own tint it is only
  // used for icons and rings (3:1 is enough), and text there uses `ink`.
  it.each(HABIT_COLORS)('the %s habit colour is readable as text on the surface', (name) => {
    expect(contrast(c(`habit-${name}`), c('surface'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(HABIT_COLORS)('ink is readable on the %s habit tint', (name) => {
    const tint = mix(c(`habit-${name}`), c('surface'), 0.16);
    expect(contrast(c('ink'), tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c(`habit-${name}`), tint)).toBeGreaterThanOrEqual(3);
  });

  it.each(HABIT_COLORS)('text on a filled %s habit colour is readable', (name) => {
    expect(contrast(c('on-brand'), c(`habit-${name}`))).toBeGreaterThanOrEqual(4.5);
  });
});
