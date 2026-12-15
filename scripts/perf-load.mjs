/**
 * Cold-load timing (dev tool, not part of the gate): how long a first-time player waits for the
 * title, for the class cards to take a click, and from "Begin the night" to the night's first
 * frame. Each run is a fresh Chromium (empty HTTP and GPU-program caches) against the production
 * build.
 *
 *   pnpm build
 *   node scripts/perf-load.mjs                        both profiles, 5 runs each
 *   node scripts/perf-load.mjs --profile fast3g --runs 7 --read 3000 --headed
 *   node scripts/perf-load.mjs --url http://localhost:5870   (any server, e.g. `vite preview`)
 *
 * With no `--url` it serves `dist/` itself on `--port` (default 5870) the way GitHub Pages does:
 * gzip for text, `Cache-Control: max-age=600`. (`vite preview` sends no gzip, which would make
 * the throttled download about 2.5x too long.)
 *
 * Profiles:
 *   none     no throttle
 *   fast3g   DevTools' "Fast 3G" (562.5 ms RTT, 1.44 Mbit/s down) and the CPU slowed 4x
 *
 * Read in the page (timestamps from navigation start, ms):
 *   fp / fcp      first paint and first contentful paint
 *   shell         the HTML title shell shown (index.html's `#gw-boot`), if there is one
 *   title         the title panel is up and armed ("Begin the night" takes a click)
 *   cards         after a click on it as soon as it is armed, the class cards are up and armed
 *   begin->night  the card's "Begin the night" pressed (after `--read` ms on the cards) to the
 *                 first frame submitted with `#app[data-scene="night"]`
 *   night 1s max  the longest frame in the night's first second; pipelines made after it
 * and the phases: scripts downloaded, module eval (to `gw:main`), GPU adapter + device, engine
 * (to `gw:engine`), world art, sound, first title frame, the warm-ups, with every GPU pipeline
 * made and its synchronous cost, by phase.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadavg } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const runs = Number(arg('runs', '5'));
const readMs = Number(arg('read', '3000'));
const profiles = arg('profile', 'both') === 'both' ? ['none', 'fast3g'] : [arg('profile')];
const port = Number(arg('port', '5870'));
const headed = flag('headed');
const root = fileURLToPath(new URL('..', import.meta.url));
/** One or more builds, comma separated: with two, runs alternate between them (A, B, A, B...). */
const dists = arg('dist', 'dist')
  .split(',')
  .map((d) => resolve(root, d));
const cpu = flag('cpu');

// ---- A GitHub-Pages-like static server for each dist/ ----
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const gzCache = new Map();
const servers = [];

async function serve(dist, at) {
  if (!existsSync(join(dist, 'index.html'))) {
    console.error(`no ${dist}/index.html: run \`pnpm build\` first`);
    process.exit(1);
  }
  const server = createServer((req, res) => {
    let path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(dist, path));
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Cache-Control': 'max-age=600' };
    const zip = /gzip/.test(String(req.headers['accept-encoding'])) && !type.startsWith('font/');
    if (zip) {
      let body = gzCache.get(file);
      if (!body) {
        body = gzipSync(readFileSync(file), { level: 9 });
        gzCache.set(file, body);
      }
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': body.length });
      res.end(body);
    } else {
      res.writeHead(200, { ...headers, 'Content-Length': statSync(file).size });
      createReadStream(file).pipe(res);
    }
  });
  await new Promise((ok) => server.listen(at, '127.0.0.1', ok));
  servers.push(server);
  return `http://127.0.0.1:${at}/`;
}

/** [label, url] per build. */
const targets = [];
if (arg('url', '')) targets.push([arg('url'), arg('url')]);
else {
  for (let i = 0; i < dists.length; i++) {
    targets.push([dists[i].split('/').pop(), await serve(dists[i], port + i)]);
  }
}

// ---- What the page records ----
function probe() {
  const t = {
    submits: [],
    pipes: [],
    adapter: null,
    device: null,
    longtasks: [],
    events: {},
    clicks: [],
  };
  window.__load = t;
  const now = () => performance.now();
  const once = (k) => {
    if (t.events[k] === undefined) t.events[k] = now();
  };
  if (navigator.gpu) {
    const ra = navigator.gpu.requestAdapter.bind(navigator.gpu);
    navigator.gpu.requestAdapter = async (...a) => {
      const t0 = now();
      const ad = await ra(...a);
      t.adapter = [t0, now()];
      if (ad) {
        const rd = ad.requestDevice.bind(ad);
        ad.requestDevice = async (...b) => {
          const t1 = now();
          const d = await rd(...b);
          t.device = [t1, now()];
          return d;
        };
      }
      return ad;
    };
    for (const name of [
      'createRenderPipeline',
      'createComputePipeline',
      'createRenderPipelineAsync',
      'createComputePipelineAsync',
    ]) {
      const orig = GPUDevice.prototype[name];
      if (!orig) continue;
      GPUDevice.prototype[name] = function (...a) {
        const t0 = now();
        const r = orig.apply(this, a);
        t.pipes.push([t0, now() - t0, name, a[0]?.label ?? '']);
        return r;
      };
    }
    const submit = GPUQueue.prototype.submit;
    GPUQueue.prototype.submit = function (...a) {
      const r = submit.apply(this, a);
      t.submits.push([now(), document.getElementById('app')?.dataset.scene ?? '']);
      return r;
    };
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) t.longtasks.push([e.startTime, e.duration]);
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  addEventListener('click', (e) => t.clicks.push([now(), e.target?.textContent ?? '']), true);
  const watch = () => {
    if (document.getElementById('gw-boot')) once('shell');
    if (document.querySelector('[data-panel="title"]')) once('titleShown');
    const title = document.querySelector('[data-panel="title"]:not([data-arming])');
    if (title && t.events.titleArmed === undefined) {
      once('titleArmed');
      // Pressed the moment it takes a click (a script, not Playwright: its click waits on its
      // own checks for hundreds of ms under load).
      const begin = [...title.querySelectorAll('button')].find((b) =>
        /Begin the night/.test(b.textContent ?? ''),
      );
      setTimeout(() => begin?.click(), 0);
    }
    if (document.querySelector('[data-panel="class"]:not([data-arming])')) once('cardsArmed');
    const scene = document.getElementById('app')?.dataset.scene;
    if (scene === 'title') once('sceneTitle');
    if (scene === 'night') once('sceneNight');
  };
  new MutationObserver(watch).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-arming', 'data-scene', 'data-panel'],
  });
}

const WEBGPU = ['--enable-unsafe-webgpu'];
if (process.platform === 'darwin') WEBGPU.push('--use-angle=metal');
if (process.platform === 'linux')
  WEBGPU.push(
    '--use-angle=swiftshader',
    '--enable-features=Vulkan',
    '--use-webgpu-adapter=swiftshader',
  );

/** `--cpu`: the top functions by self time and by total time, nav start to the title. */
function printProfile(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const key = (n) =>
    `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
  const self = new Map();
  const total = new Map();
  for (let i = 0; i < profile.samples.length; i++) {
    const dt = (profile.timeDeltas[i] ?? 0) / 1000;
    let id = profile.samples[i];
    const n0 = byId.get(id);
    self.set(key(n0), (self.get(key(n0)) ?? 0) + dt);
    const seen = new Set();
    while (id !== undefined) {
      const k = key(byId.get(id));
      if (!seen.has(k)) {
        seen.add(k);
        total.set(k, (total.get(k) ?? 0) + dt);
      }
      id = parent.get(id);
    }
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log('  -- self --');
  for (const [k, v] of top(self, 25)) console.log(`  ${v.toFixed(1).padStart(8)} ms  ${k}`);
  console.log('  -- total --');
  for (const [k, v] of top(total, 45)) console.log(`  ${v.toFixed(1).padStart(8)} ms  ${k}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once(profile, url) {
  const load0 = loadavg()[0];
  const browser = await chromium.launch({
    headless: !headed,
    args: [
      ...WEBGPU,
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    // A fresh browser per run is a cold cache already; the HTTP cache stays on, as for a real
    // first visit, so a file fetched twice in one load (a worker's script) is fetched once.
    if (profile === 'fast3g') {
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 562.5,
        downloadThroughput: (1.44 * 1024 * 1024) / 8,
        uploadThroughput: (0.675 * 1024 * 1024) / 8,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    await page.addInitScript(probe);
    if (cpu) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
      await cdp.send('Profiler.start');
    }
    await page.goto(url, { waitUntil: 'commit' });
    // The page presses the title's "Begin the night" itself as soon as it is armed (probe).
    const cards = page.locator('[data-panel="class"]:not([data-arming])');
    await cards.waitFor({ state: 'visible', timeout: 120_000 });
    if (cpu) printProfile((await cdp.send('Profiler.stop')).profile);
    // The player reads the cards for a moment.
    await sleep(readMs);
    await page.evaluate(() =>
      document.querySelector('[data-panel="class"] [data-action="begin"]')?.click(),
    );
    await page.locator('#app[data-scene="night"]').waitFor({ state: 'attached', timeout: 60_000 });
    // The night's first seconds (pipelines made late, the longest frame).
    await sleep(2500);
    const data = await page.evaluate(() => {
      const t = window.__load;
      const paints = Object.fromEntries(
        performance.getEntriesByType('paint').map((p) => [p.name, p.startTime]),
      );
      const marks = Object.fromEntries(
        performance
          .getEntriesByType('mark')
          .filter((m) => m.name.startsWith('gw:'))
          .map((m) => [m.name, m.startTime]),
      );
      const measures = {};
      // Marks that carry their own duration (a worker's paint time).
      for (const m of performance.getEntriesByType('mark')) {
        if (m.name.startsWith('gw:') && typeof m.detail === 'number') measures[m.name] = m.detail;
      }
      for (const m of performance.getEntriesByType('measure')) {
        if (m.name.startsWith('gw:') && measures[m.name] === undefined)
          measures[m.name] = m.duration;
      }
      const res = performance.getEntriesByType('resource').map((r) => ({
        name: r.name.split('/').pop(),
        type: r.initiatorType,
        start: r.startTime,
        end: r.responseEnd,
        size: r.encodedBodySize,
      }));
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        ...t,
        paints,
        marks,
        measures,
        res,
        html: nav ? nav.responseEnd : null,
        domContentLoaded: nav ? nav.domContentLoadedEventEnd : null,
      };
    });
    return { profile, load0, load1: loadavg()[0], errors, ...data };
  } finally {
    await browser.close();
  }
}

/** `--timeline`: the run's marks, events, clicks and long tasks in time order. */
function printTimeline(r) {
  const rows = [
    ...Object.entries(r.marks).map(([k, v]) => [v, `mark ${k}`]),
    ...Object.entries(r.measures).map(([k, v]) => [
      r.marks[k] ?? 0,
      `  (${k} took ${v.toFixed(0)} ms)`,
    ]),
    ...Object.entries(r.events).map(([k, v]) => [v, `event ${k}`]),
    ...r.clicks.map(([t, txt]) => [t, `click ${String(txt).slice(0, 30)}`]),
    ...r.longtasks.map(([t, d]) => [t, `longtask ${d.toFixed(0)} ms`]),
    ...Object.entries(r.paints).map(([k, v]) => [v, k]),
  ].sort((a, b) => a[0] - b[0]);
  for (const [t, what] of rows) console.log(`  ${t.toFixed(0).padStart(6)}  ${what}`);
}

function summarise(r) {
  const e = r.events;
  const scripts = r.res.filter((x) => /\.js$/.test(x.name));
  const fonts = r.res.filter((x) => /\.woff2$/.test(x.name));
  const ready = r.marks['gw:ready'] ?? 0;
  const firstTitleFrame = r.submits.find((s) => s[0] >= ready && s[1] === 'title')?.[0] ?? null;
  const beginClick = r.clicks.filter((c) => c[0] >= (e.cardsArmed ?? 0)).at(-1)?.[0] ?? null;
  const nightFrames = r.submits.filter((s) => s[1] === 'night').map((s) => s[0]);
  const firstNight = nightFrames[0] ?? null;
  let worst1s = 0;
  let frames1s = 0;
  for (let i = 1; i < nightFrames.length; i++) {
    if (nightFrames[i] > firstNight + 1000) break;
    frames1s++;
    worst1s = Math.max(worst1s, nightFrames[i] - nightFrames[i - 1]);
  }
  const pipes = (a, b) => {
    const p = r.pipes.filter((x) => x[0] >= a && x[0] < b);
    return { n: p.length, ms: p.reduce((s, x) => s + x[1], 0) };
  };
  const longBusy = (a, b) =>
    r.longtasks.filter((l) => l[0] >= a && l[0] < b).reduce((s, l) => s + l[1], 0);
  const lateNight = firstNight === null ? [] : r.pipes.filter((x) => x[0] > firstNight + 1000);
  return {
    fp: r.paints['first-paint'] ?? null,
    fcp: r.paints['first-contentful-paint'] ?? null,
    shell: e.shell ?? null,
    html: r.html,
    scriptsDone: Math.max(...scripts.map((s) => s.end)),
    scriptKB: scripts.reduce((s, x) => s + x.size, 0) / 1024,
    scriptCount: scripts.length,
    fontsDone: fonts.length ? Math.max(...fonts.map((s) => s.end)) : null,
    main: r.marks['gw:main'] ?? null,
    adapter: r.adapter ? r.adapter[1] - r.adapter[0] : null,
    device: r.device ? r.device[1] - r.device[0] : null,
    engine: r.marks['gw:engine'] ?? null,
    world: r.measures['gw:world'] ?? null,
    sound: r.measures['gw:sound'] ?? null,
    ready: r.marks['gw:ready'] ?? null,
    firstTitleFrame,
    titleShown: e.titleShown ?? null,
    title: e.titleArmed ?? null,
    cards: e.cardsArmed ?? null,
    warmPost: r.measures['gw:warm-post'] ?? null,
    warmPaint: r.measures['gw:warm-paint'] ?? null,
    pipesToTitle: pipes(0, e.titleArmed ?? 0),
    pipesTitleToBegin: pipes(e.titleArmed ?? 0, beginClick ?? 0),
    pipesAfterBegin: pipes(beginClick ?? 0, Infinity),
    longToTitle: longBusy(0, e.cardsArmed ?? 0),
    beginToNight: firstNight !== null && beginClick !== null ? firstNight - beginClick : null,
    nightNight: e.sceneNight ?? null,
    worst1s,
    frames1s,
    lateNight: lateNight.length,
    lateNames: lateNight.map((x) => x[3]).join(', '),
    load: `${r.load0.toFixed(0)}..${r.load1.toFixed(0)}`,
    errors: r.errors.length,
  };
}

const med = (xs) => {
  const v = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const fmt = (x, d = 0) => (x === null || x === undefined ? '-' : Number(x).toFixed(d));

const ROWS = [
  ['first paint', 'fp'],
  ['first contentful paint', 'fcp'],
  ['HTML shell shown', 'shell'],
  ['scripts downloaded', 'scriptsDone'],
  ['module eval done (gw:main)', 'main'],
  ['GPU adapter', 'adapter'],
  ['GPU device', 'device'],
  ['engine up (gw:engine)', 'engine'],
  ['world art build', 'world'],
  ['sound build', 'sound'],
  ['shell + title made (gw:ready)', 'ready'],
  ['first title frame submitted', 'firstTitleFrame'],
  ['title panel armed (Begin takes a click)', 'title'],
  ['class cards armed', 'cards'],
  ['long tasks before cards (sum)', 'longToTitle'],
  ['warm: post passes', 'warmPost'],
  ['warm: paint', 'warmPaint'],
  ['Begin -> first night frame', 'beginToNight'],
  ['night first 1 s: longest frame', 'worst1s'],
  ['night first 1 s: frames', 'frames1s'],
  ['pipelines made > 1 s into the night', 'lateNight'],
];

function table(title, rows) {
  if (rows.length === 0) return;
  const r0 = rows[0];
  console.log(
    `\n## ${title}: median of ${rows.length} (ms from navigation start unless a duration), scripts ${r0.scriptCount} = ${fmt(r0.scriptKB)} KB on the wire`,
  );
  console.log('| measure | median | min | max |\n|---|---|---|---|');
  for (const [label, key] of ROWS) {
    const v = rows.map((r) => r[key]);
    const ok = v.filter((x) => typeof x === 'number');
    console.log(
      `| ${label} | ${fmt(med(v))} | ${ok.length ? fmt(Math.min(...ok)) : '-'} | ${ok.length ? fmt(Math.max(...ok)) : '-'} |`,
    );
  }
  for (const [label, key] of [
    ['pipelines to title', 'pipesToTitle'],
    ['pipelines title..Begin', 'pipesTitleToBegin'],
    ['pipelines after Begin', 'pipesAfterBegin'],
  ]) {
    console.log(
      `| ${label} (count / sync ms) | ${fmt(med(rows.map((r) => r[key].n)))} / ${fmt(med(rows.map((r) => r[key].ms)), 1)} | | |`,
    );
  }
  console.log(`| load average | ${rows.map((r) => r.load).join(', ')} | | |`);
}

const all = {};
for (const profile of profiles) {
  for (let i = 0; i < runs; i++) {
    for (const [label, url] of targets) {
      const key = `${label} ${profile}`;
      all[key] ??= [];
      try {
        const raw = await once(profile, url);
        if (flag('timeline')) printTimeline(raw);
        const r = summarise(raw);
        all[key].push(r);
        console.log(
          `[${key} ${i + 1}/${runs}] load ${r.load}  fp ${fmt(r.fp)}  fcp ${fmt(r.fcp)}  title ${fmt(r.title)}  cards ${fmt(r.cards)}  begin->night ${fmt(r.beginToNight)}  late pipes ${r.lateNight}${r.lateNight ? ` (${r.lateNames})` : ''}${r.errors ? `  ERRORS ${r.errors}` : ''}`,
        );
      } catch (err) {
        console.log(`[${key} ${i + 1}/${runs}] failed: ${err.message.split('\n')[0]}`);
      }
    }
  }
}
for (const [key, rows] of Object.entries(all)) table(key, rows);
const out = arg('json', '');
if (out) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(out, JSON.stringify(all, null, 2));
}
for (const s of servers) s.close();
