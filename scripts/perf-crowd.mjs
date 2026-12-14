/**
 * GPU cost of the crowd, held still (dev only; docs/testing.md, "Frame time"). The art scene's
 * horde at a fixed count and the game camera, full detail pinned, read over a few seconds with
 * the frame meter. A night varies from run to run; this does not, so two builds of a shader
 * can be told apart to about 0.1 ms.
 *
 *   node scripts/perf-crowd.mjs [--url http://localhost:5420] [--count 480] [--size 1920x1080]
 *     [--seconds 3] [--runs 8] [--shot <file.png>] [--clip x,y,w,h] [--query "pause=1"]
 */
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5420');
const count = Number(arg('count', '480'));
const [width, height] = arg('size', '1920x1080').split('x').map(Number);
const seconds = Number(arg('seconds', '3'));
const runs = Number(arg('runs', '8'));
const shot = arg('shot', '');
const query = arg('query', '');

const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--window-position=0,0',
  ],
});
const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(`${url}/?scene=art&mode=horde&count=${count}${query ? `&${query}` : ''}`);
await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
await page.bringToFront();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.evaluate(() => {
  window.__gw.quality.adaptive = false;
  window.__gw.ctx.renderer.timingEvery = 2;
});
await sleep(4000);
const scene = [];
const total = [];
const p95 = [];
let last = null;
for (let i = 0; i < runs; i++) {
  await page.evaluate(() => window.__gw.perf.reset());
  await sleep(seconds * 1000);
  last = await page.evaluate(() => window.__gw.perf.report());
  if (!last.gpu) continue;
  scene.push(last.gpu.passes.scene);
  total.push(last.gpu.p50);
  p95.push(last.gpu.p95);
}
// Another program on the GPU only ever adds time, so the least window is the cleanest reading.
const lo = (a) => Math.min(...a).toFixed(2);
const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2);
console.log(
  `${count} dead ${width}x${height} (buffer ${last.backbuffer.width}x${last.backbuffer.height}, scale ${last.renderScale}), ${runs} windows of ${seconds} s: ` +
    `scene pass least ${lo(scene)} median ${mid(scene)} ms; gpu p50 least ${lo(total)} median ${mid(total)}; gpu p95 least ${lo(p95)} median ${mid(p95)}`,
);
if (shot) {
  // --clip x,y,w,h in CSS pixels: a crop, for a before and after side by side.
  const c = arg('clip', '').split(',').map(Number);
  const clip = c.length === 4 ? { x: c[0], y: c[1], width: c[2], height: c[3] } : undefined;
  await page.screenshot({ path: shot, clip });
}
await browser.close();
