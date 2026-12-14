/**
 * The scene-change hitches (dev only): plays the moments a player meets a new scene in a headed
 * Chromium window and prints the worst frame around each, with every GPU pipeline made in it.
 *
 *   NODE_ENV=development pnpm exec vite --port 5620 --strictPort   (in another shell)
 *   node scripts/perf-start.mjs --url http://localhost:5620 --case night|practice|trail
 *
 * night: the title, "Begin the night", the dusk rite (answered after 1.5 s), 3 s of play, then
 *   pause > Give up and 3 s of the end report.
 * practice: the title, the practice yard set to 8:00, "Begin practice", its opening panels
 *   (answered after 1.5 s each), 5 s of play.
 * trail: a night at speed 8 to 200 s; lists the pipelines made after the first 2 s.
 */
import { loadavg } from 'node:os';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5620');
const which = arg('case', 'night');
const seed = arg('seed', '1');
const [w, h] = arg('size', '1920x1080').split('x').map(Number);
const dpr = Number(arg('dpr', '2'));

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
page.on('console', (m) => {
  if (/TIMING|error/i.test(m.text())) console.log(`  page: ${m.text()}`);
});
await page.addInitScript(() => {
  const t = { iv: [], marks: [], gpu: [] };
  window.__st = t;
  if (typeof GPUDevice !== 'undefined') {
    for (const name of ['createRenderPipeline', 'createShaderModule']) {
      const orig = GPUDevice.prototype[name];
      GPUDevice.prototype[name] = function (...a) {
        const t0 = performance.now();
        const r = orig.apply(this, a);
        t.gpu.push([t0, name, a[0]?.label ?? '', performance.now() - t0]);
        return r;
      };
    }
  }
  let last = 0;
  const tick = (ts) => {
    if (last > 0) t.iv.push([ts, ts - last]);
    last = ts;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mark = (name) => page.evaluate((n) => window.__st.marks.push([n, performance.now()]), name);
const answerFor = async (ms) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await sleep(200);
    await page.evaluate(() => {
      const p = window.__gw.botPick();
      if (p) window.__gw.choose(p);
    });
  }
};
const waitPanel = async (timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(() => window.__gw.botPick() !== null)) return true;
    await sleep(50);
  }
  return false;
};
const click = (name) => page.getByRole('button', { name }).first().click();

const bot = which === 'trail' ? '1' : 'walk';
const q =
  (which === 'trail' ? `scene=night&seed=${seed}&bot=1&speed=8` : `seed=${seed}&bot=${bot}`) +
  arg('query', '');
await page.goto(`${url}/?${q}`);
await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
await page.bringToFront();
const load0 = loadavg()[0];

if (which === 'night') {
  await sleep(4000);
  const cdp = arg('profile', '') === '1' ? await context.newCDPSession(page) : null;
  if (cdp) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  await mark('begin');
  await click('Begin the night');
  await waitPanel();
  await mark('dusk up');
  if (cdp) {
    await sleep(600);
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map();
    const dt = profile.timeDeltas;
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    for (let i = 0; i < profile.samples.length; i++) {
      const n = byId.get(profile.samples[i]);
      const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
      self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0) / 1000);
    }
    for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25))
      console.log(`  self ${v.toFixed(1)} ms ${k}`);
  }
  await sleep(1500);
  await mark('rite picked');
  await page.evaluate(() => window.__gw.choose(window.__gw.botPick()));
  await answerFor(3000);
  await mark('play 3s');
  await page.evaluate(() => window.__gw.pause());
  await sleep(800);
  await click('Give up the night');
  await sleep(300);
  await mark('give up');
  await click(/Give up\? Press again/);
  await sleep(3000);
  await mark('end 3s');
} else if (which === 'practice') {
  await sleep(4000);
  await click('Practice yard');
  await sleep(1500);
  await page.locator('#gw-yard-minute').focus();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('ArrowRight');
    await sleep(60);
  }
  await sleep(1000);
  await mark('begin');
  await click('Begin practice');
  // The night opens on a choice (a rite or a panel) or straight into play.
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const st = await page.evaluate(() => window.__gw.state());
    if (st.pending) {
      await mark('first panel');
      await sleep(1500);
      await page.evaluate(() => window.__gw.choose(window.__gw.botPick()));
    } else if (st.scene === 'night' && st.time > 0) break;
    await sleep(50);
  }
  await mark('play');
  await answerFor(5000);
  await mark('play 5s');
  console.log(
    `practice night at ${(await page.evaluate(() => window.__gw.state().time)).toFixed(0)} s`,
  );
} else if (which === 'trail') {
  await mark('begin');
  while ((await page.evaluate(() => window.__gw.state().time)) < Number(arg('until', '200')))
    await sleep(1000);
  await mark('200s');
}

const t = await page.evaluate(() => window.__st);
await browser.close();
const marks = t.marks;
const worst = (a, b) => {
  let m = 0;
  let n33 = 0;
  for (const [ts, d] of t.iv) {
    if (ts < a || ts > b) continue;
    m = Math.max(m, d);
    if (d > 33.4) n33++;
  }
  return `${m.toFixed(0)} ms (over 33: ${n33})`;
};
console.log(
  `# ${which} seed ${seed} ${w}x${h}@${dpr} load ${load0.toFixed(1)}..${loadavg()[0].toFixed(1)}`,
);
for (let i = 0; i < marks.length - 1; i++) {
  const [n0, a] = marks[i];
  const [n1, b] = marks[i + 1];
  const pipes = t.gpu.filter((g) => g[0] >= a && g[0] < b && g[1] === 'createRenderPipeline');
  console.log(
    `${n0} -> ${n1} (${((b - a) / 1000).toFixed(1)} s): worst ${worst(a, b)}, pipelines ${pipes.length}`,
  );
  if (which !== 'trail' || i > 0) continue;
}
const after = (name, ms) => {
  const m = marks.find((x) => x[0] === name);
  if (m) console.log(`first ${ms} ms after ${name}: worst ${worst(m[1], m[1] + ms)}`);
};
if (which === 'night') {
  after('rite picked', 1000);
  after('give up', 1500);
}
if (which === 'practice') {
  after('begin', 1000);
  after('play', 3000);
}
if (which === 'trail') {
  const b = marks[0][1];
  const late = t.gpu.filter((g) => g[0] > b + 2000 && g[1] === 'createRenderPipeline');
  for (const g of late)
    console.log(`  late +${((g[0] - b) / 1000).toFixed(1)}s ${g[2]} ${g[3].toFixed(1)} ms`);
  console.log(`late pipelines: ${late.length}`);
}
if (arg('pipes', '') === '1') {
  const b0 = marks[0][1];
  for (const [ts, d] of t.iv)
    if (d > 33.4) console.log(`  long frame +${(ts - b0).toFixed(0)} ms: ${d.toFixed(0)} ms`);
  for (const g of t.gpu.filter((g) => g[0] > b0 && g[1] === 'createRenderPipeline'))
    console.log(`  pipeline +${(g[0] - b0).toFixed(0)} ${g[2]}`);
  for (const g of t.gpu.filter((g) => g[1] === 'createRenderPipeline'))
    console.log(`  ${g[0].toFixed(0)} ${g[2]} ${g[3].toFixed(1)}`);
}
