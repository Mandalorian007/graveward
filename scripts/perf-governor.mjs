import { chromium } from '@playwright/test';

const url = process.argv[4] ?? 'http://localhost:5610';
const shots = process.argv[2] ?? '';
const [w, h] = (process.argv[3] ?? '1440x900').split('x').map(Number);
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
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.addInitScript(() => {
  const t = { f: [], gpu: [] };
  window.__st = t;
  const wrap = (name) => {
    const o = GPUDevice.prototype[name];
    GPUDevice.prototype[name] = function (...a) {
      const t0 = performance.now();
      const r = o.apply(this, a);
      t.gpu.push([t0, name, a[0]?.label ?? '', performance.now() - t0]);
      return r;
    };
  };
  if (typeof GPUDevice !== 'undefined')
    for (const n of [
      'createRenderPipeline',
      'createRenderPipelineAsync',
      'createComputePipeline',
      'createShaderModule',
      'createTexture',
      'createBuffer',
      'createBindGroup',
    ])
      wrap(n);
  let last = 0;
  const tick = (ts) => {
    if (last) t.f.push([ts, ts - last]);
    last = ts;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await page.goto(`${url}/?scene=night&seed=1&bot=1&perf=1`);
await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
await page.bringToFront();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.evaluate(() => window.__gw.speed(16));
for (;;) {
  const s = await page.evaluate(() => window.__gw.state());
  if (s.time >= 150 || s.scene !== 'night') break;
  await sleep(100);
}
await page.evaluate(() => window.__gw.speed(1));
await sleep(3000);
const seq = [1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 3, 0];
const res = [];
let prev = 0;
for (const n of seq) {
  await sleep(1500);
  const at = await page.evaluate((k) => {
    const t = performance.now();
    window.__gw.quality.governor.set(k);
    return t;
  }, n);
  await sleep(700);
  const r = await page.evaluate((a) => {
    const t = window.__st;
    const fr = t.f.filter((x) => x[0] > a - 20 && x[0] < a + 600).map((x) => x[1]);
    const before = t.f.filter((x) => x[0] > a - 1000 && x[0] < a - 20).map((x) => x[1]);
    const g = t.gpu.filter((x) => x[0] >= a - 5 && x[0] < a + 600);
    const kinds = {};
    let ms = 0;
    for (const x of g) {
      kinds[x[1]] = (kinds[x[1]] ?? 0) + 1;
      ms += x[3];
    }
    return {
      max: Math.max(...fr),
      over25: fr.filter((x) => x > 25).length,
      first: fr.slice(0, 6).map((x) => +x.toFixed(1)),
      beforeMax: Math.max(...before),
      kinds,
      callMs: ms,
      scale: window.__gw.quality.scale,
    };
  }, at);
  res.push({ from: prev, to: n, ...r });
  console.log(
    `${prev}->${n} scale ${r.scale} worst frame ${r.max.toFixed(1)} ms (worst in the second before ${r.beforeMax.toFixed(1)}) first frames ${r.first.join(' ')} | made ${JSON.stringify(r.kinds)} in ${r.callMs.toFixed(1)} ms of calls`,
  );
  prev = n;
}
// The governor on its own: tell it every frame is late and the GPU is why, then stop.
console.log('pretending every frame takes 22 ms with the GPU at 21 ms:');
const watch = async (seconds) => {
  let lastScale = await page.evaluate(() => window.__gw.quality.scale);
  const t0 = Date.now();
  let mark = await page.evaluate(() => performance.now());
  while (Date.now() - t0 < seconds * 1000) {
    await sleep(250);
    const r = await page.evaluate(
      (a) => ({
        scale: window.__gw.quality.scale,
        line: window.__gw.quality.line,
        max: Math.max(0, ...window.__st.f.filter((x) => x[0] > a).map((x) => x[1])),
        now: performance.now(),
      }),
      mark,
    );
    if (r.scale !== lastScale) {
      console.log(
        `  +${((Date.now() - t0) / 1000).toFixed(1)}s scale ${lastScale} -> ${r.scale}, worst frame in that quarter second ${r.max.toFixed(1)} ms | ${r.line}`,
      );
      lastScale = r.scale;
    }
    mark = r.now;
  }
  return lastScale;
};
await page.evaluate(() => {
  window.__gw.quality.pretend = { intervalMs: 22, gpuMs: 21 };
});
console.log(`  after 20 s: scale ${await watch(20)}`);
console.log('real frames again:');
await page.evaluate(() => {
  window.__gw.quality.pretend = null;
});
console.log(`  after 75 s: scale ${await watch(75)}`);
if (shots) {
  for (const n of [0, 1, 2]) {
    await page.evaluate((k) => {
      window.__gw.quality.governor.set(k);
    }, n);
    await sleep(600);
    await page.screenshot({ path: `${shots}/governor-step-${n}.png` });
    await page.screenshot({
      path: `${shots}/governor-step-${n}-close.png`,
      clip: { x: w / 2 - 300, y: h / 2 - 190, width: 600, height: 380 },
    });
  }
}
await browser.close();
