/**
 * The hitch hunt (dev only): plays one whole night at real speed in a headed Chromium window and
 * logs every frame over 50 ms with what the page was doing around it: how long the game's own
 * work took that frame (`window.__gw.perf`), the browser's long tasks, and every GPU object the
 * page made just before (pipelines, shader modules, buffers, textures, bind groups), so a hitch
 * can be laid at first-use compilation, buffer growth, a panel, or nothing of the game's at all.
 *
 *   NODE_ENV=development pnpm exec vite --port 5610 --strictPort   (in another shell)
 *   node scripts/perf-hitch.mjs --seed 1 --size 1440x900 --dpr 2 --until 600 --out hitch.json
 *
 * It prints one line per hitch and, per 20 s window of the night, the worst frame. `--hold 1`
 * leaves level-up panels open for a second before the bot picks, as a player would.
 */
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5610');
const seed = arg('seed', '1');
const [w, h] = arg('size', '1440x900').split('x').map(Number);
const dpr = Number(arg('dpr', '2'));
const until = Number(arg('until', '600'));
const out = arg('out', '');
const extraQuery = arg('query', '');
const limit = Number(arg('over', '50'));
const hold = Number(arg('hold', '0'));

const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--enable-webgpu-developer-features',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-features=CalculateNativeWinOcclusion',
    '--window-position=0,0',
  ],
});
const context = await browser.newContext({
  viewport: { width: w, height: h },
  deviceScaleFactor: dpr,
});
const page = await context.newPage();

// The tracer, in the page before the game: frame intervals from its own rAF, long tasks, and a
// log of every GPU object made.
await page.addInitScript((over) => {
  const t = {
    frames: 0,
    hitches: [],
    gpu: [],
    tasks: [],
    counts: {},
    audio: [],
    // Every frame interval of the night (ms), for the percentiles at the end.
    iv: new Float32Array(90000),
  };
  window.__hitch = t;
  const note = (kind, detail) => {
    t.counts[kind] = (t.counts[kind] ?? 0) + 1;
    if (t.gpu.length < 200000) t.gpu.push([performance.now(), kind, detail]);
  };
  const wrap = (proto, name, detail) => {
    const orig = proto?.[name];
    if (!orig) return;
    proto[name] = function (...a) {
      const t0 = performance.now();
      const r = orig.apply(this, a);
      const ms = performance.now() - t0;
      note(name, `${detail(a[0]) ?? ''}${ms > 1 ? ` call ${ms.toFixed(1)}ms` : ''}`);
      return r;
    };
  };
  if (typeof GPUDevice !== 'undefined') {
    const label = (d) => d?.label ?? '';
    wrap(GPUDevice.prototype, 'createRenderPipeline', label);
    wrap(GPUDevice.prototype, 'createRenderPipelineAsync', label);
    wrap(GPUDevice.prototype, 'createComputePipeline', label);
    wrap(GPUDevice.prototype, 'createShaderModule', label);
    wrap(GPUDevice.prototype, 'createBuffer', (d) => `${d?.label ?? ''} ${d?.size}B`);
    wrap(
      GPUDevice.prototype,
      'createTexture',
      (d) => `${d?.label ?? ''} ${JSON.stringify(d?.size)} ${d?.format}`,
    );
    wrap(GPUDevice.prototype, 'createBindGroupLayout', label);
    wrap(GPUDevice.prototype, 'createPipelineLayout', label);
    wrap(GPUDevice.prototype, 'createSampler', label);
  }
  const AC = window.AudioContext;
  if (AC) {
    for (const name of ['createBuffer', 'createConvolver', 'createDynamicsCompressor']) {
      const orig = AC.prototype[name] ?? BaseAudioContext.prototype[name];
      if (!orig) continue;
      BaseAudioContext.prototype[name] = function (...a) {
        t.audio.push([performance.now(), name]);
        return orig.apply(this, a);
      };
    }
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) t.tasks.push([e.startTime, e.duration]);
    }).observe({ entryTypes: ['longtask'] });
  } catch {}
  let last = 0;
  const tick = (ts) => {
    if (last > 0) {
      const d = ts - last;
      if (t.frames < t.iv.length) t.iv[t.frames] = d;
      t.frames++;
      if (d > over) {
        const gw = window.__gw;
        const s = gw?.state?.();
        t.hitches.push({
          at: ts,
          ms: d,
          // How late the callback ran after the display's own time for the frame.
          lag: performance.now() - ts,
          time: s?.time ?? -1,
          dead: s?.enemies ?? s?.dead ?? -1,
          scene: s?.scene,
          panel: document.querySelector('[role="dialog"], .gw-panel')?.className ?? '',
          visible: document.visibilityState,
        });
      }
    }
    last = ts;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, limit);

const q = `scene=night&seed=${seed}&bot=${hold > 0 ? 'walk' : '1'}&perf=1${extraQuery ? `&${extraQuery}` : ''}`;
await page.goto(`${url}/?${q}`);
await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
await page.bringToFront();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = await page.evaluate(() => performance.now());
console.log(`# hitch hunt seed ${seed} ${w}x${h} @${dpr}x, frames over ${limit} ms`);

let state = await page.evaluate(() => window.__gw.state());
const stateKeys = Object.keys(state).join(',');
const worstWork = [];
// The machine's one-minute load average, by page time: a hitch under load is not the game's.
const loads = [];
let panels = 0;
// [night time, dead on the field, render scale] every 5 s.
const crowd = [];
while (state.scene === 'night' && state.time < until) {
  // With --hold, panels open as they do for a player and are answered after `hold` seconds.
  for (let waited = 0; waited < 5000; waited += 250) {
    await sleep(250);
    if (hold <= 0) continue;
    const open = await page.evaluate(() => window.__gw.botPick() !== null);
    if (!open) continue;
    await sleep(hold * 1000);
    waited += hold * 1000;
    await page.evaluate(() => window.__gw.choose(window.__gw.botPick()));
    panels++;
  }
  // The meter's own record of the worst frames since the last look: the game's work in them.
  const rep = await page.evaluate(() => {
    const r = window.__gw.perf.report();
    window.__gw.perf.reset();
    return { worst: r.worst, scale: r.renderScale, gpu: r.gpu, dead: r.dead, deadMax: r.deadMax };
  });
  for (const wf of rep.worst) if (wf.interval > limit) worstWork.push(wf);
  state = await page.evaluate(() => window.__gw.state());
  loads.push([await page.evaluate(() => performance.now()), loadavg()[0]]);
  crowd.push([state.time, rep.deadMax, rep.scale]);
}
const t = await page.evaluate(() => {
  const h = window.__hitch;
  return { ...h, iv: Array.from(h.iv.subarray(0, Math.min(h.frames, h.iv.length))) };
});
await browser.close();
{
  const iv = Float64Array.from(t.iv).sort();
  const pick = (q) => iv[Math.min(iv.length - 1, Math.floor(q * iv.length))];
  const over = (ms) => iv.filter((x) => x > ms).length;
  const dead = crowd.map((c) => c[1]).filter((n) => n >= 0);
  const scales = crowd.map((c) => c[2]).filter((n) => typeof n === 'number');
  console.log(
    `frames ${iv.length}: p50 ${pick(0.5).toFixed(1)} p95 ${pick(0.95).toFixed(1)} p99 ${pick(0.99).toFixed(1)} worst ${iv[iv.length - 1].toFixed(0)} ms; over 20 ms ${over(20)}, over 33 ms ${over(33.4)}, over 50 ms ${over(50)}`,
  );
  console.log(
    `dead on the field: mean ${(dead.reduce((a, b) => a + b, 0) / Math.max(1, dead.length)).toFixed(0)}, max ${Math.max(...dead)}; render scale min ${Math.min(...scales)}; night reached ${state.time.toFixed(0)} s; load mean ${(loads.reduce((a, l) => a + l[1], 0) / Math.max(1, loads.length)).toFixed(1)}`,
  );
}

const near = (list, at, before, after) =>
  list.filter((e) => e[0] >= at - before && e[0] <= at + after);
const loadAt = (at) => {
  let best = loads[0];
  for (const l of loads) if (Math.abs(l[0] - at) < Math.abs(best[0] - at)) best = l;
  return best ? best[1].toFixed(1) : '?';
};
const playHitches = t.hitches.filter((x) => x.at > t0);
console.log(`state keys: ${stateKeys}`);
if (hold > 0) console.log(`panels answered: ${panels}`);
console.log(
  `frames ${t.frames}, hitches over ${limit} ms: ${t.hitches.length} (${playHitches.length} after load), long tasks ${t.tasks.length}`,
);
console.log(`gpu objects made: ${JSON.stringify(t.counts)}`);
const lateGpu = t.gpu.filter((e) => e[0] > t0 + 2000 && !/^createBuffer|^createTexture/.test(e[1]));
console.log(`pipelines/modules/layouts made later than 2 s into play: ${lateGpu.length}`);
for (const e of lateGpu.slice(0, 60))
  console.log(`  +${((e[0] - t0) / 1000).toFixed(1)}s ${e[1]} ${e[2]}`);
const lateBuf = t.gpu.filter((e) => e[0] > t0 + 2000 && /^createBuffer|^createTexture/.test(e[1]));
console.log(`buffers/textures made later than 2 s into play: ${lateBuf.length}`);
for (const e of lateBuf.slice(0, 80))
  console.log(`  +${((e[0] - t0) / 1000).toFixed(1)}s ${e[1]} ${e[2]}`);
console.log('hitches:');
for (const x of t.hitches) {
  const g = near(t.gpu, x.at, x.ms + 250, 0);
  const tasks = near(t.tasks, x.at, x.ms + 100, 0);
  console.log(
    `  +${((x.at - t0) / 1000).toFixed(1)}s night ${Number(x.time).toFixed(1)}s ${x.ms.toFixed(0)} ms (callback ${x.lag.toFixed(0)} ms late) dead ${x.dead} load ${loadAt(x.at)} ${x.visible}` +
      ` | long tasks ${tasks.map((e) => e[1].toFixed(0)).join(',') || 'none'}` +
      ` | gpu made ${g.length ? [...new Set(g.map((e) => `${e[1]} ${e[2]}`))].slice(0, 6).join('; ') : 'none'}` +
      (x.panel ? ` | panel ${x.panel}` : ''),
  );
}
console.log('the meter, frames over the limit (game work in each):');
for (const wf of worstWork)
  console.log(
    `  ${wf.interval.toFixed(0)} ms: work ${wf.work.toFixed(1)} (sim ${wf.sim.toFixed(1)} draw ${wf.draw.toFixed(1)} engine ${wf.engine.toFixed(1)})`,
  );
// Worst frame per 20 s of the night.
const windows = new Map();
for (const x of playHitches) {
  const k = Math.floor(Math.max(0, x.time) / 20) * 20;
  windows.set(k, Math.max(windows.get(k) ?? 0, x.ms));
}
console.log(
  `20 s windows with a frame over ${limit} ms: ${windows.size} -> ${[...windows].map(([k, v]) => `${k}s:${v.toFixed(0)}`).join(' ')}`,
);
const ls = loads.map((l) => l[1]);
if (ls.length)
  console.log(
    `load average over the run: min ${Math.min(...ls).toFixed(1)} mean ${(ls.reduce((a, b) => a + b, 0) / ls.length).toFixed(1)} max ${Math.max(...ls).toFixed(1)}`,
  );
if (out)
  writeFileSync(out, JSON.stringify({ seed, w, h, dpr, t0, ...t, worstWork, loads }, null, 1));
