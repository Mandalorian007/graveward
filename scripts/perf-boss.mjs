/**
 * The critic's fps windows, repeated with the cause of every hitch (dev only, ws/w13-perf).
 *
 * Each case is a fresh headed browser (nothing warmed from a run before). `early` plays the night
 * from its first frame at real speed and watches night 20 to 50 s; `boss` plays fast with the bot
 * to a little before dawn, then at real speed through the Bell-Eater's rise, and watches night
 * 602 to 632 s. Over the window it reads the frame meter (`__gw.perf`), lists every frame over
 * the limit with the long tasks and GPU objects made in the half second before it, and the
 * functions the CPU profiler caught in that frame.
 *
 *   NODE_ENV=development pnpm exec vite --port 5820 --strictPort   (in another shell)
 *   node scripts/perf-boss.mjs --url http://localhost:5820 --case boss --runs 3
 *     [--size 1366x768] [--dpr 1] [--seed 1] [--over 50] [--profile] [--out file.json]
 */
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5820');
const seed = arg('seed', '1');
const which = arg('case', 'boss');
const runs = Number(arg('runs', '1'));
const [w, h] = arg('size', '1366x768').split('x').map(Number);
const dpr = Number(arg('dpr', '1'));
const limit = Number(arg('over', '50'));
const profile = process.argv.includes('--profile');
const out = arg('out', '');
const extraQuery = arg('query', '');
const fast = Number(arg('speed', '12'));
// --flow real: through the title, the class and the rite, with every panel shown (bot=walk).
const flow = arg('flow', 'dev');
const heroClass = arg('class', 'warden');
const riteName = arg('rite', 'Salt');
const hold = Number(arg('hold', '700'));
const CASES = {
  early: { from: 0, start: Number(arg('start', '20')), end: 50 },
  late: { from: 484, start: 488, end: 518 },
  boss: { from: 596, start: 602, end: 632 },
};
const c = CASES[which];
if (!c) throw new Error(`--case ${which}: early or boss`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

for (let run = 1; run <= runs; run++) {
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
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: dpr,
  });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') warnings.push(m.text().slice(0, 200));
  });
  await page.addInitScript((over) => {
    const t = { on: false, hitches: [], gpu: [], tasks: [], gc: [], pipes: [] };
    window.__boss = t;
    const wrap = (proto, name) => {
      const orig = proto?.[name];
      if (!orig) return;
      proto[name] = function (...a) {
        const t0 = performance.now();
        const r = orig.apply(this, a);
        if (t.on) t.gpu.push([t0, name, a[0]?.label ?? '', performance.now() - t0]);
        if (name === 'createRenderPipeline' || name === 'createRenderPipelineAsync') {
          const st = window.__gw?.state?.();
          t.pipes.push([
            st?.scene ?? '-',
            st?.time ?? -1,
            a[0]?.label ?? '',
            performance.now() - t0,
          ]);
        }
        return r;
      };
    };
    if (typeof GPUDevice !== 'undefined') {
      for (const n of [
        'createRenderPipeline',
        'createRenderPipelineAsync',
        'createComputePipeline',
        'createShaderModule',
        'createBuffer',
        'createTexture',
        'createBindGroupLayout',
        'createPipelineLayout',
        'createBindGroup',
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
  const real = flow === 'real';
  await page.goto(
    real
      ? `${url}/?seed=${seed}&bot=walk${extraQuery ? `&${extraQuery}` : ''}`
      : `${url}/?scene=night&seed=${seed}&bot=1&perf=0${extraQuery ? `&${extraQuery}` : ''}`,
  );
  await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
  await page.bringToFront();
  if (real) {
    // As a player: title, Begin the night, the class, the rite, then every panel shown and
    // answered after `hold` ms (the bot's pick).
    await sleep(2500);
    await page.getByRole('button', { name: 'Begin the night' }).first().click();
    await page.locator(`[data-panel="class"]:not([data-arming])`).waitFor();
    await page.locator(`[data-panel="class"] [data-class="${heroClass}"]`).click();
    await page.locator(`[data-panel="rite"]:not([data-arming])`).waitFor();
    const r = page.locator('[data-panel="rite"] button', { hasText: riteName });
    if ((await r.count()) > 0) await r.first().click();
    else await page.locator('[data-panel="rite"] button').first().click();
    await page.evaluate((holdMs) => {
      let since = 0;
      setInterval(() => {
        const g = window.__gw;
        const c = g.botPick();
        if (!c) {
          since = 0;
          return;
        }
        const now = performance.now();
        if (since === 0) since = now;
        if (now - since >= (window.__holdMs ?? holdMs)) {
          g.choose(c);
          since = 0;
        }
      }, 30);
    }, hold);
  }
  const cdp = profile ? await context.newCDPSession(page) : null;
  if (cdp) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  }
  if (c.from > 0) {
    await page.evaluate((n) => {
      window.__holdMs = 0;
      window.__gw.speed(n);
    }, fast);
  }
  let s = await page.evaluate(() => window.__gw.state());
  while (s.scene === 'night' && s.time < c.from) {
    await sleep(200);
    s = await page.evaluate(() => window.__gw.state());
  }
  await page.evaluate(() => {
    window.__holdMs = undefined;
    window.__gw.speed(1);
  });
  const alloc = process.argv.includes('--alloc');
  const traceOut = arg('trace', '');
  const tcdp = traceOut ? await context.newCDPSession(page) : null;
  const acdp = alloc ? await context.newCDPSession(page) : null;
  if (cdp) await cdp.send('Profiler.start');
  const pageT0 = await page.evaluate(() => performance.now());
  while (s.scene === 'night' && s.time < c.start) {
    await sleep(50);
    s = await page.evaluate(() => window.__gw.state());
  }
  if (s.scene !== 'night') {
    console.log(`run ${run}: the night ended at ${s.time.toFixed(0)} s`);
    await browser.close();
    continue;
  }
  if (acdp) {
    await acdp.send('HeapProfiler.enable');
    await acdp.send('HeapProfiler.startSampling', {
      samplingInterval: 1024,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
  }
  await page.evaluate(() => {
    window.__gw.perf.reset();
    window.__boss.on = true;
  });
  const wallT0 = Date.now();
  if (tcdp) {
    await tcdp.send('Tracing.start', {
      transferMode: 'ReturnAsStream',
      traceConfig: {
        includedCategories: [
          'devtools.timeline',
          'disabled-by-default-devtools.timeline',
          'disabled-by-default-devtools.timeline.frame',
          'v8',
          'v8.execute',
          'disabled-by-default-v8.gc',
          'blink.user_timing',
          'gpu',
          'gpu.dawn',
          'gpu.service',
          'viz',
          'toplevel',
          'cc',
        ],
      },
    });
  }
  const loads = [];
  while (s.scene === 'night' && s.time < c.end) {
    await sleep(500);
    loads.push(loadavg()[0]);
    s = await page.evaluate(() => window.__gw.state());
  }
  const rep = await page.evaluate(() => {
    window.__boss.on = false;
    return window.__gw.perf.report();
  });
  const prof = cdp ? (await cdp.send('Profiler.stop')).profile : null;
  if (tcdp) {
    const done = new Promise((r) => tcdp.once('Tracing.tracingComplete', r));
    await tcdp.send('Tracing.end');
    const { stream } = await done;
    const chunks = [];
    for (;;) {
      const { data, eof, base64Encoded } = await tcdp.send('IO.read', {
        handle: stream,
        size: 1 << 20,
      });
      chunks.push(base64Encoded ? Buffer.from(data, 'base64').toString() : data);
      if (eof) break;
    }
    await tcdp.send('IO.close', { handle: stream });
    writeFileSync(traceOut.replace('.json', `-${run}.json`), chunks.join(''));
  }
  if (acdp) {
    const secs = (Date.now() - wallT0) / 1000;
    const { profile: hp } = await acdp.send('HeapProfiler.stopSampling');
    const sites = new Map();
    let total = 0;
    const walk = (n, stack) => {
      const cf = n.callFrame;
      const here = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`;
      if (n.selfSize > 0) {
        total += n.selfSize;
        const key = `${here}  <- ${stack.slice(-2).join(' <- ')}`;
        sites.set(key, (sites.get(key) ?? 0) + n.selfSize);
      }
      for (const ch of n.children) walk(ch, [...stack, here].slice(-3));
    };
    walk(hp.head, []);
    console.log(
      `  allocated (sampled) ${(total / 1024 / secs).toFixed(0)} kB/s over ${secs.toFixed(1)} s; top sites:`,
    );
    for (const [k, v] of [...sites].sort((a, b) => b[1] - a[1]).slice(0, 40))
      console.log(`    ${(v / 1024 / secs).toFixed(1)} kB/s  ${k}`);
  }
  const t = await page.evaluate(() => window.__boss);
  await browser.close();

  // Self time by function in [a, b] (page ms), from the sampled profile.
  const hot = (a, b) => {
    if (!prof) return '';
    const byId = new Map(prof.nodes.map((n) => [n.id, n]));
    const self = new Map();
    let ts = prof.startTime; // µs; mapped to page time from the start call
    for (let i = 0; i < prof.samples.length; i++) {
      ts += prof.timeDeltas[i];
      const pageMs = pageT0 + (ts - prof.startTime) / 1000;
      if (pageMs < a || pageMs > b) continue;
      const n = byId.get(prof.samples[i]);
      const cf = n.callFrame;
      const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`;
      const dt = (prof.timeDeltas[i + 1] ?? 250) / 1000;
      self.set(key, (self.get(key) ?? 0) + dt);
    }
    return [...self.entries()]
      .filter(([k]) => !k.startsWith('(idle)'))
      .sort((x, y) => y[1] - x[1])
      .slice(0, 6)
      .map(([k, v]) => `${k} ${v.toFixed(1)}`)
      .join('; ');
  };
  const lines = [];
  for (const x of t.hitches) {
    const made = t.gpu.filter((g) => g[0] > x.at - x.ms - 500 && g[0] < x.at);
    const tasks = t.tasks.filter((k) => k[0] + k[1] > x.at - x.ms - 50 && k[0] < x.at);
    const madeTxt = made
      .filter((g) => g[1] !== 'createBindGroup' || g[3] > 1)
      .map((g) => `${g[1]}(${g[2]}${g[3] > 1 ? ` ${g[3].toFixed(0)}ms` : ''})`)
      .join(' ');
    lines.push(
      `  t ${x.time.toFixed(2)} s boss ${x.boss}: ${x.ms.toFixed(0)} ms; long tasks ${tasks.map((k) => k[1].toFixed(0)).join(',') || 'none'}; made ${madeTxt || 'nothing'}${made.length ? ` (+${made.filter((g) => g[1] === 'createBindGroup').length} bind groups)` : ''}`,
    );
    const hp = hot(x.at - x.ms - 20, x.at);
    if (hp) lines.push(`      cpu: ${hp}`);
  }
  const late = t.pipes.filter((p) => p[0] === 'night' && p[1] > 0.5);
  console.log(
    `  pipelines: ${t.pipes.length} made, ${late.length} after the night's first half second${late.length ? `: ${late.map((p) => `${p[2]}@${p[1].toFixed(1)}s`).join(', ')}` : ''}`,
  );
  const iv = rep.interval;
  const load = loads.reduce((a, b) => a + b, 0) / Math.max(1, loads.length);
  const row = {
    run,
    case: which,
    fps: rep.fps,
    interval: iv,
    hitches: rep.hitches,
    long: rep.long,
    dead: rep.dead,
    deadMax: rep.deadMax,
    gpu: rep.gpu ? { p50: rep.gpu.p50, p95: rep.gpu.p95 } : null,
    work: rep.cpu.work,
    heap: rep.heap,
    drawCalls: rep.drawCalls,
    instances: rep.instances,
    worst: rep.worst,
    load,
    gpuMade: t.gpu.length,
    warnings: [...new Set(warnings)].slice(0, 20),
    lines,
  };
  results.push(row);
  console.log(
    `run ${run} ${which}: fps ${rep.fps.toFixed(1)} interval p50/p95/p99/max ${iv.p50}/${iv.p95}/${iv.p99}/${iv.max} mean ${iv.mean}; over 50 ms ${rep.hitches}; dead ${rep.dead} (${rep.deadMax}); gpu p95 ${rep.gpu?.p95}; work p50/p95/p99/max ${rep.cpu.work.p50}/${rep.cpu.work.p95}/${rep.cpu.work.p99}/${rep.cpu.work.max}; heap ${rep.heap ? `${rep.heap.kbPerSec} kB/s, ${rep.heap.drops} drops` : 'n/a'}; calls ${rep.drawCalls} inst ${rep.instances}; load ${load.toFixed(1)}`,
  );
  console.log(
    `  worst: ${rep.worst
      .slice(0, 5)
      .map(
        (f) =>
          `${f.interval.toFixed(0)}(work ${f.work.toFixed(1)} sim ${f.sim.toFixed(1)} draw ${f.draw.toFixed(1)} eng ${f.engine.toFixed(1)})`,
      )
      .join(' ')}`,
  );
  for (const l of lines) console.log(l);
  if (row.warnings.length) console.log(`  console: ${row.warnings.join(' | ')}`);
}
if (out) writeFileSync(out, JSON.stringify(results, null, 1));
