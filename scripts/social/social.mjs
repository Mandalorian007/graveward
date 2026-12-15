/**
 * The share card (D-033): captures the title screen into public/social.jpg (1200×630, og:image)
 * with the menu, hint and version hidden, and draws the headstone favicon into
 * public/apple-touch-icon.png (180×180). Needs a dev server, headed WebGPU.
 *
 *   NODE_ENV=development pnpm exec vite --port 5640 --strictPort   (in another shell)
 *   pnpm social -- --url http://localhost:5640
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const i = process.argv.indexOf('--url');
const url = i > 0 ? process.argv[i + 1] : 'http://localhost:5640';
const pub = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');

const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
  ],
});
const ctx = await browser.newContext({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
await page.goto(`${url}/`);
await page.waitForTimeout(9000);
await page.evaluate(() => {
  for (const el of document.querySelectorAll('button, [role=button]'))
    el.style.visibility = 'hidden';
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length === 0 && /WASD|v\d+\.\d+\.\d+/.test(el.textContent ?? ''))
      el.style.visibility = 'hidden';
  }
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${pub}/social.jpg`, type: 'jpeg', quality: 88 });

const href = await page.evaluate(() => document.querySelector('link[rel=icon]')?.href ?? '');
const icon = await ctx.newPage();
await icon.setViewportSize({ width: 180, height: 180 });
await icon.setContent(
  `<body style="margin:0;background:#12151b"><img src="${href}" width="180" height="180" style="display:block"></body>`,
);
await icon.waitForTimeout(300);
await icon.screenshot({ path: `${pub}/apple-touch-icon.png` });
await browser.close();
console.log(`Wrote ${pub}/social.jpg and ${pub}/apple-touch-icon.png`);
