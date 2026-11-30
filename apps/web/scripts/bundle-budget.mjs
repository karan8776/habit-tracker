// Bundle budget (docs/08-mobile-app-experience.md §3, §5): fails when the JavaScript or CSS that
// a phone downloads before the first screen grows past the budget. Run after `vite build`.
// Screens loaded later (their own chunks) and Motion's engine don't count: they load after the
// first paint.
//
// Raising a budget is a decision, not a fix: say why in the PR.
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

/**
 * Gzipped kB (1000 bytes, as Vite reports them). Before UX-1, with one bundle for every screen,
 * the JavaScript was 212 kB. UX-1 and UX-2 kept it under 190 kB; from UX-3 the JavaScript
 * baseline is 1 MB (a project decision), so Motion can animate the first screen's sheets,
 * toasts and (UX-4, UX-5) check-ins directly. The CSS was 9.8 kB of a 10 kB budget after UX-4;
 * from UX-5 its baseline is 100 kB (also a project decision), so the check-in animations,
 * gestures and celebrations can style the first screen without trimming other screens. The
 * report still prints the real sizes: keep an eye on them.
 */
const BUDGET_KB = { js: 1000, css: 100 };

const dist = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');

// Everything index.html loads: the entry script, preloaded chunks, stylesheets, the SW register.
const initial = [
  ...new Set(
    [...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="\/?([^"]+\.(js|css))"/g)].map(
      (match) => match[1],
    ),
  ),
];

const totals = { js: 0, css: 0 };
const rows = [];
for (const file of initial) {
  const kind = file.endsWith('.css') ? 'css' : 'js';
  const kb = gzipSync(await readFile(new URL(file, dist))).length / 1000;
  totals[kind] += kb;
  rows.push(`  ${file.padEnd(40)} ${kb.toFixed(1).padStart(7)} kB`);
}

console.log('Initial download (gzip):');
console.log(rows.join('\n'));

let over = false;
for (const kind of /** @type {const} */ (['js', 'css'])) {
  const ok = totals[kind] <= BUDGET_KB[kind];
  over ||= !ok;
  console.log(
    `${ok ? '✓' : '✗'} ${kind.toUpperCase()} ${totals[kind].toFixed(1)} kB of ${BUDGET_KB[kind]} kB`,
  );
}
if (over) {
  console.error('Over the bundle budget: lazy-load what the first screen does not need.');
  process.exit(1);
}
