import axe, { type AxeResults, type RunOptions } from 'axe-core';

/**
 * Runs axe-core on the rendered document and returns a readable list of violations.
 * jsdom has no layout or painting, so colour contrast (and other visual rules) can't be checked
 * here: contrast is checked by the design-token test (`styles/contrast.test.ts`) instead.
 */
export async function axeViolations(
  root: Element = document.body,
  options: RunOptions = {},
): Promise<string[]> {
  const results: AxeResults = await axe.run(root, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
      // Sidebar and tab bar are both "Main" in the DOM; CSS shows only one (jsdom has no CSS).
      'landmark-unique': { enabled: false },
    },
    ...options,
  });
  return results.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
  );
}
