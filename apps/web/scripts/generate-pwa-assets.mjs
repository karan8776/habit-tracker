// Generates the iOS splash screens (public/splash/) and the install-dialog screenshots
// (public/screenshots/). The splash screens are the app's background with the logo in the middle,
// one per iPhone/iPad size and colour scheme; index.html links them (see SPLASH in
// scripts/splash-sizes.mjs). The screenshots are taken of the running app (the Log in screen,
// which needs no data): start `pnpm --filter @habit/web preview` first, then run
//
//   node apps/web/scripts/generate-pwa-assets.mjs [splash|screenshots]
//
// They are committed, so this only needs to run when the logo or the colours change.
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { SPLASH, SPLASH_THEMES } from './splash-sizes.mjs';

const require = createRequire(new URL('../../../e2e/package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const root = new URL('../public/', import.meta.url);
const what = process.argv[2];
const baseUrl = process.env.BASE_URL ?? 'http://localhost:4173';

const markSvg = (brand, onBrand) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
  <rect width="64" height="64" rx="14" fill="${brand}"/>
  <path d="M18 33.5 27.5 43 46 22" fill="none" stroke="${onBrand}" stroke-width="7"
        stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  if (!what || what === 'splash') {
    await mkdir(new URL('splash/', root), { recursive: true });
    for (const theme of SPLASH_THEMES) {
      for (const { width, height, ratio } of SPLASH) {
        const page = await browser.newPage({
          viewport: { width, height },
          deviceScaleFactor: ratio,
        });
        const size = Math.round(Math.min(width, height) * 0.24);
        await page.setContent(`<!doctype html><body style="margin:0;height:100vh;display:grid;
          place-items:center;background:${theme.canvas}">
          <div style="width:${size}px;height:${size}px">${markSvg(theme.brand, theme.onBrand)}</div>`);
        const file = `splash/${theme.name}-${width * ratio}x${height * ratio}.png`;
        await writeFile(new URL(file, root), await page.screenshot());
        await page.close();
        console.log(file);
      }
    }
  }

  if (!what || what === 'screenshots') {
    await mkdir(new URL('screenshots/', root), { recursive: true });
    const shots = [
      { file: 'screenshots/log-in-narrow.png', viewport: { width: 540, height: 960 } },
      { file: 'screenshots/log-in-wide.png', viewport: { width: 1280, height: 720 } },
    ];
    for (const { file, viewport } of shots) {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await page.goto(`${baseUrl}/login`);
      await page.getByRole('heading', { name: 'Log in' }).waitFor();
      await writeFile(new URL(file, root), await page.screenshot());
      await page.close();
      console.log(file);
    }
  }
} finally {
  await browser.close();
}
