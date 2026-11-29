import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyTheme } from './theme';

/** The two tags in index.html. */
function addThemeColorTags() {
  document.head.insertAdjacentHTML(
    'beforeend',
    `<meta name="theme-color" content="#f6f8f7" media="(prefers-color-scheme: light)" />
     <meta name="theme-color" content="#0b1513" media="(prefers-color-scheme: dark)" />`,
  );
}

const themeColors = () =>
  [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(
    (tag) => tag.content,
  );

describe('applyTheme', () => {
  beforeEach(addThemeColorTags);
  afterEach(() => {
    document.querySelectorAll('meta[name="theme-color"]').forEach((tag) => tag.remove());
  });

  it('gives the status bar the forced theme’s colour, whatever the device’s scheme', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(themeColors()).toEqual(['#0b1513', '#0b1513']);

    applyTheme('light');
    expect(themeColors()).toEqual(['#f6f8f7', '#f6f8f7']);
  });

  it('follows the device again with the system theme', () => {
    applyTheme('dark');
    applyTheme('system');
    expect(document.documentElement.dataset['theme']).toBeUndefined();
    expect(themeColors()).toEqual(['#f6f8f7', '#0b1513']);
  });
});
