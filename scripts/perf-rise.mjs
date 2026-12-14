/**
 * The Bell-Eater's rise, repeated (dev only). Each run is a fresh headed browser (nothing warmed
 * from the last): the night is played fast with the bot to a little before dawn, then at real
 * speed through the rise, and every frame over the limit around it is listed with the long tasks
 * and the GPU objects the page made in the half second before it.
 *
 *   NODE_ENV=development pnpm exec vite --port 5420 --strictPort   (in another shell)
 *   node scripts/perf-rise.mjs --url http://localhost:5420 --runs 10
 */
import { loadavg } from 'node:os';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5420');
const seed = arg('seed', '1');
const runs = Number(arg('runs', '10'));
const [w, h] = arg('size', '1920x1080').split('x').map(Number);
const dpr = Number(arg('dpr', '2'));
const limit = Number(arg('over', '50'));
/** Night time (s) to slow to real speed, and how long to watch after the rise. */
const from = Number(arg('from', '588'));
const watch = Number(arg('watch', '12'));
const fast = Number(arg('speed', '12'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let clean = 0;
let streak = 0;
let best = 0;
for (let run = 1; run <= runs; run++) {
  const browser = await chromium.launch({
    headless: false,
    args: [
      '--enable-unsafe-webgpu',
      '--use-angle=metal',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--window-position=0,0',
    ],
  });
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: dpr,
  });
  const page = await context.newPage();
  await page.addInitScript((over) => {
    const t = { on: false, hitches: [], gpu: [], tasks: [], frames: 0 };
    window.__rise = t;
    const wrap = (proto, name) => {
      const orig = proto?.[name];
      if (!orig) return;
      proto[name] = function (...a) {
        const t0 = performance.now();
        const r = orig.apply(this, a);
        if (t.on) t.gpu.push([t0, name, a[0]?.label ?? '', performance.now() - t0]);
        return r;
      };
    };
    if (typeof GPUDevice !== 'undefined') {
      for (const n of [
        'createRenderPipeline',
        'createRenderPipelineAsync',
        'createShaderModule',
        'createBuffer',
        'createTexture',
        'createBindGroupLayout',
        'createPipelineLayout',
      ])
        wrap(GPUDevice.prototype, n);
    }
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (t.on) t.tasks.push([e.startTime, e.duration]);
      }).observe({ entryTypes: ['longtask'] });
    } catch {}
    let last = 0;
    const tick = (ts) => {
      if (last > 0 && t.on) {
        t.frames++;
        const d = ts - last;
        if (d > over) {
          const s = window.__gw?.state?.();
          t.hitches.push({ at: ts, ms: d, time: s?.time ?? -1, boss: s?.boss ?? -1 });
        }
      }
      last = ts;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, limit);
  await page.goto(`${url}/?scene=night&seed=${seed}&bot=1&perf=1`);
  await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
  await page.bringToFront();
  await page.evaluate((n) => window.__gw.speed(n), fast);
  let s = await page.evaluate(() => window.__gw.state());
  while (s.scene === 'night' && s.time < from) {
    await sleep(200);
    s = await page.evaluate(() => window.__gw.state());
  }
  if (s.scene !== 'night') {
    console.log(`run ${run}: the night ended at ${s.time.toFixed(0)} s before the rise`);
    await browser.close();
    continue;
  }
  await page.evaluate(() => {
    window.__gw.speed(1);
    window.__rise.on = true;
  });
  let riseAt = -1;
  for (;;) {
    await sleep(250);
    s = await page.evaluate(() => window.__gw.state());
    if (riseAt < 0 && s.boss > 0) riseAt = s.time;
    if (s.scene !== 'night' || (riseAt >= 0 && s.time > riseAt + watch) || s.time > from + 40)
      break;
  }
  const t = await page.evaluate(() => window.__rise);
  await browser.close();
  const lines = [];
  for (const x of t.hitches) {
    const made = t.gpu.filter((g) => g[0] > x.at - x.ms - 500 && g[0] < x.at);
    const tasks = t.tasks.filter((k) => k[0] + k[1] > x.at - x.ms - 50 && k[0] < x.at);
    lines.push(
      `    night ${x.time.toFixed(2)} s boss ${x.boss}: ${x.ms.toFixed(0)} ms; long tasks ${tasks.map((k) => k[1].toFixed(0)).join(',') || 'none'}; made ${made.map((g) => `${g[1]}(${g[2]}${g[3] > 1 ? ` ${g[3].toFixed(0)}ms` : ''})`).join(' ') || 'nothing'}`,
    );
  }
  // The rise itself: from half a second before the Bell-Eater is in the view to 2.5 s after (the
  // line, the plate, the rings and the camera's turn). Long frames elsewhere in the watch are
  // counted too, as the background rate to judge the rise against.
  const atRise = t.hitches.filter((x) => x.time >= riseAt - 0.5 && x.time <= riseAt + 2.5);
  const ok = atRise.length === 0 && riseAt >= 0;
  if (ok) clean++;
  else streak = 0;
  if (ok) best = Math.max(best, ++streak);
  console.log(
    `run ${run}: rise at ${riseAt.toFixed(1)} s, ${atRise.length} over ${limit} ms at the rise, ${t.hitches.length - atRise.length} elsewhere in ${t.frames} frames, load ${loadavg()[0].toFixed(1)}${ok ? ' (clean)' : ''}`,
  );
  for (const l of lines) console.log(l);
}
console.log(`clean rises: ${clean} of ${runs}, longest run of clean rises ${best}`);
