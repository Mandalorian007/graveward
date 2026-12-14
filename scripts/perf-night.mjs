/**
 * The headed frame-time measurement (docs/testing.md, "Frame time"). It opens a real Chromium
 * window (real GPU, real vsync), lets the bot play seeded nights, and at each sample point
 * reads the frame meter (`window.__gw.perf`, game/perf.ts) over a few seconds of real-time play,
 * first as the machine is and then with the CPU throttled.
 *
 * It needs the dev server already running (`NODE_ENV=development pnpm exec vite --port <port>
 * --strictPort`), and a display. Run it on a quiet machine: another lane's build shows up as
 * long frames.
 *
 *   node scripts/perf-night.mjs --url http://127.0.0.1:5610 --label baseline
 *     --seeds 1,2,3 --sizes 1440x900,1920x1080 --dpr 2 --throttle 4
 *     --at 30,150,300,450,560 --window 8 --out <file.json> --shots <dir> --query "x=1" --shed <0..3> --alloc
 *     --rite open-gate
 *
 * Output: one JSON file (every report) and a table on stdout.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5610');
const label = arg('label', 'run');
const seeds = arg('seeds', '1,2,3').split(',').map(Number);
const sizes = arg('sizes', '1440x900,1920x1080').split(',');
const dpr = Number(arg('dpr', '2'));
const throttle = Number(arg('throttle', '4'));
const points = arg('at', '30,150,300,450,560').split(',').map(Number);
const windowS = Number(arg('window', '8'));
const out = arg('out', `perf-${label}.json`);
const shots = arg('shots', '');
const extraQuery = arg('query', '');
const fast = Number(arg('fast', '16'));
// --rite open-gate: take that rite at dusk (twice the dead: the way to the alive cap); the bot
// answers every other choice.
const rite = arg('rite', '');

const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--enable-webgpu-developer-features',
    '--enable-precise-memory-info',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-features=CalculateNativeWinOcclusion',
    '--window-position=0,0',
  ],
});

const rows = [];
const allocRows = [];
const alloc = process.argv.includes('--alloc');
const shed = Number(arg('shed', '-1'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f1 = (v) => (v ?? 0).toFixed(1);

function line(r) {
  const p = r.report;
  const c = p.cpu;
  const g = p.gpu;
  return [
    r.size.padEnd(9),
    String(r.seed).padEnd(4),
    String(r.at).padEnd(5),
    `x${r.throttle}`.padEnd(3),
    String(p.deadMax).padStart(4),
    f1(p.fps).padStart(5),
    `${f1(p.interval.p50)}/${f1(p.interval.p95)}/${f1(p.interval.p99)}/${f1(p.interval.max)}`.padEnd(
      22,
    ),
    String(p.long).padStart(4),
    p.steps
      .map((v) => Math.round(v * 100))
      .join('/')
      .padEnd(11),
    `${f1(c.work.p50)}/${f1(c.work.p95)}`.padEnd(10),
    `${f1(c.sim.p50)}/${f1(c.sim.p95)}`.padEnd(9),
    `${f1(c.art.p50)}/${f1(c.art.p95)}`.padEnd(9),
    `${f1(c.fx.p50)}/${f1(c.fx.p95)}`.padEnd(9),
    `${f1(c.ui.p50)}/${f1(c.ui.p95)}`.padEnd(9),
    `${f1(c.engine.p50)}/${f1(c.engine.p95)}`.padEnd(9),
    g ? `${f1(g.p50)}/${f1(g.p95)}`.padEnd(9) : 'n/a'.padEnd(9),
    `${p.backbuffer.width}x${p.backbuffer.height}*${p.renderScale.toFixed(2)}`,
    p.heap ? `${p.heap.kbPerSec}kB/s gc${p.heap.drops}` : '',
  ].join(' ');
}
const header =
  'size      seed at    thr dead   fps interval p50/95/99/max long steps0/1/2/3 work       sim       art       fx        ui        engine    gpu       buffer';

for (const size of sizes) {
  const [w, h] = size.split('x').map(Number);
  for (const seed of seeds) {
    const context = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: dpr,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text());
    });
    const cdp = await context.newCDPSession(page);
    const q = `scene=night&seed=${seed}&bot=${rite ? 'walk' : '1'}&perf=1${extraQuery ? `&${extraQuery}` : ''}`;
    await page.goto(`${url}/?${q}`);
    await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
    await page.bringToFront();
    if (rite)
      await page.evaluate((id) => {
        setInterval(() => {
          const gw = window.__gw;
          const pick = gw.botPick();
          if (!pick) return;
          gw.choose(pick.kind === 'rite' ? { kind: 'rite', rite: id } : pick);
        }, 50);
      }, rite);
    const state = () => page.evaluate(() => window.__gw.state());
    const measure = async (at, rate) => {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      // --shed N: hold the picture N governor steps down (what each step buys on this GPU).
      // --shed 0 pins full detail: the governor off, so two builds are compared like for like.
      if (shed === 0)
        await page.evaluate(() => {
          window.__gw.quality.adaptive = false;
        });
      else if (shed > 0) await page.evaluate((n) => window.__gw.quality.governor.set(n), shed);
      await sleep(1500);
      await page.evaluate(() => window.__gw.perf.reset());
      await sleep(windowS * 1000);
      const report = await page.evaluate(() => window.__gw.perf.report());
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const row = { label, size, seed, at, throttle: rate, report };
      rows.push(row);
      console.log(line(row));
      for (const wf of report.worst.slice(0, 3))
        console.log(
          `      long frame ${wf.interval} ms: work ${wf.work} (sim ${wf.sim} draw ${wf.draw} engine ${wf.engine})`,
        );
    };
    // Where the garbage comes from: a sampled allocation profile over the window.
    const allocations = async (at) => {
      await cdp.send('HeapProfiler.enable');
      await cdp.send('HeapProfiler.startSampling', {
        samplingInterval: 4096,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
      await sleep(windowS * 1000);
      const { profile } = await cdp.send('HeapProfiler.stopSampling');
      const by = new Map();
      let total = 0;
      const walk = (node) => {
        const f = node.callFrame;
        const key = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`;
        if (node.selfSize > 0) {
          by.set(key, (by.get(key) ?? 0) + node.selfSize);
          total += node.selfSize;
        }
        for (const c of node.children ?? []) walk(c);
      };
      walk(profile.head);
      const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
      console.log(`  allocations at ${at}: ${(total / 1024 / windowS).toFixed(0)} kB/s`);
      for (const [k, v] of top)
        console.log(`    ${(v / 1024 / windowS).toFixed(1).padStart(7)} kB/s  ${k}`);
      allocRows.push({ label, size, seed, at, kbPerSec: total / 1024 / windowS, top });
    };
    const sample = async (at) => {
      await page.evaluate(() => window.__gw.speed(1));
      await measure(at, 1);
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: join(shots, `${label}-${size}-s${seed}-${at}.png`) });
      }
      if (throttle > 1) await measure(at, throttle);
      if (alloc) await allocations(at);
    };
    console.log(`\n# ${label} ${size} @${dpr}x seed ${seed}\n${header}`);
    let alive = true;
    for (const at of points) {
      await page.evaluate((n) => window.__gw.speed(n), fast);
      for (;;) {
        const s = await state();
        if (s.scene !== 'night') {
          alive = false;
          break;
        }
        if (s.time >= at) break;
        // Slow down for the last stretch so the sample starts close to its mark.
        if (s.time >= at - 3) await page.evaluate(() => window.__gw.speed(2));
        await sleep(100);
      }
      if (!alive) {
        console.log(`  the night ended before ${at} s (${(await state()).death ?? 'no cause'})`);
        break;
      }
      await sample(at);
    }
    if (alive) {
      // On to the Bell-Eater.
      await page.evaluate((n) => window.__gw.speed(n), fast);
      const t0 = Date.now();
      for (;;) {
        const s = await state();
        if (s.scene !== 'night') {
          alive = false;
          break;
        }
        if (s.boss > 0) break;
        if (Date.now() - t0 > 120000) break;
        await sleep(100);
      }
      if (alive && (await state()).boss > 0) await sample('boss');
      else console.log('  no Bell-Eater to measure');
    }
    if (errors.length) console.log(`  page errors: ${errors.slice(0, 5).join(' | ')}`);
    await context.close();
  }
}
await browser.close();
mkdirSync(dirname(out) || '.', { recursive: true });
writeFileSync(out, JSON.stringify(alloc ? { rows, allocations: allocRows } : rows, null, 1));
console.log(`\nwrote ${out}`);
