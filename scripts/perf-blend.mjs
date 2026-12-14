// Blend check: with vsync off the page draws several frames per rules step, so every frame has a
// different alpha. Reads perf.motion() (per frame: t, alpha, hero x/z, focus x/z, cam dist, one
// enemy's id and x/z) and says how steady each thing moves per millisecond and against each other.
import { chromium } from '@playwright/test';

const url = 'http://localhost:5610';
// `boss` waits for the Bell-Eater and reads its rise (the camera turns and pulls back).
const boss = process.argv[2] === 'boss';
const at = boss ? 1e9 : Number(process.argv[2] ?? '40');
const uncapped = process.argv[3] !== 'vsync';
const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--window-position=0,0',
    ...(uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []),
  ],
});
const ctx = await browser.newContext({
  viewport: { width: 960, height: 600 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
await page.goto(`${url}/?scene=night&seed=1&bot=1&perf=1`);
await page.waitForSelector('#app[data-ready="true"]', { timeout: 60000 });
await page.bringToFront();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.evaluate(() => window.__gw.speed(16));
for (;;) {
  const s = await page.evaluate(() => window.__gw.state());
  if (s.time >= at || s.scene !== 'night' || (boss && s.boss > 0)) break;
  await sleep(50);
}
await page.evaluate(() => window.__gw.speed(1));
await sleep(2500);
const m = await page.evaluate(() => window.__gw.perf.motion());
await browser.close();
// rows: [t, alpha, hx, hz, fx, fz, dist, eid, ex, ez, tick]
// The last two seconds only (the run up to the mark is fast-forwarded), on the game's own
// clock: the rules tick plus the blend factor, in ms. Wall time between uncapped frames is noise.
const end = m[m.length - 1][0];
const rows = m
  .filter((r) => r[0] > end - 2000)
  .map((r) => [(r[10] + r[1]) * (1000 / 60), ...r.slice(1), r[0]]);
const n = rows.length;
const dts = [];
for (let i = 1; i < n; i++) dts.push(rows[i][11] - rows[i - 1][11]);
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const sd = (a) => {
  const u = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - u) ** 2)));
};
console.log(
  `frames ${n}, mean interval ${mean(dts).toFixed(2)} ms (${(1000 / mean(dts)).toFixed(0)} fps), distinct rules ticks ${new Set(rows.map((r) => r[10])).size}`,
);
// Speed per frame, for frames where the thing moved over the whole window.
const speed = (ix, iz, same) => {
  const v = [];
  for (let i = 1; i < n; i++) {
    if (same && rows[i][same] !== rows[i - 1][same]) continue;
    const dt = rows[i][0] - rows[i - 1][0];
    if (dt < 0.2) continue;
    v.push((Math.hypot(rows[i][ix] - rows[i - 1][ix], rows[i][iz] - rows[i - 1][iz]) / dt) * 1000);
  }
  return v;
};
const stat = (name, v) => {
  const u = mean(v);
  const zero = v.filter((x) => x < u * 0.05).length;
  console.log(
    `${name}: mean ${u.toFixed(3)} m/s, sd ${sd(v).toFixed(3)} (${((100 * sd(v)) / Math.max(u, 1e-6)).toFixed(0)}% of mean), frames standing still ${zero}/${v.length}`,
  );
};
// Share of the frame-to-frame moves that land within 15% of the move before: a blended thing
// moves in even slices, an unblended one in one jump a step and nothing between.
const even = (name, ix, iz, same) => {
  let ok = 0;
  let all = 0;
  for (let i = 2; i < n; i++) {
    if (same && (rows[i][same] !== rows[i - 1][same] || rows[i][same] !== rows[i - 2][same]))
      continue;
    const a =
      Math.hypot(rows[i][ix] - rows[i - 1][ix], rows[i][iz] - rows[i - 1][iz]) /
      Math.max(1e-6, rows[i][0] - rows[i - 1][0]);
    const b =
      Math.hypot(rows[i - 1][ix] - rows[i - 2][ix], rows[i - 1][iz] - rows[i - 2][iz]) /
      Math.max(1e-6, rows[i - 1][0] - rows[i - 2][0]);
    if (rows[i][0] - rows[i - 1][0] < 0.3 || rows[i - 1][0] - rows[i - 2][0] < 0.3) continue;
    if (Math.max(a, b) < 1e-5) continue;
    all++;
    if (Math.abs(a - b) <= 0.15 * Math.max(a, b)) ok++;
  }
  console.log(`${name}: ${ok}/${all} frame-to-frame speeds within 15% of the one before`);
};
even('warden', 2, 3, 0);
even('camera focus', 4, 5, 0);
even('one of the dead', 8, 9, 7);
stat('warden', speed(2, 3, 0));
stat('camera focus', speed(4, 5, 0));
stat('one of the dead', speed(8, 9, 7));
// The Warden against the camera: the offset must not saw at the step rate.
const off = rows.map((r) => Math.hypot(r[2] - r[4], r[3] - r[5]));
// A frame that skipped a rules tick (a stall) is left out: it jumps by a whole step and should.
const dOff = [];
for (let i = 1; i < n; i++) dOff.push(rows[i][10] - rows[i - 1][10] > 1 ? 0 : off[i] - off[i - 1]);
let flips = 0;
for (let i = 1; i < dOff.length; i++)
  if (
    Math.abs(dOff[i]) > 2e-4 &&
    Math.abs(dOff[i - 1]) > 2e-4 &&
    Math.sign(dOff[i]) !== Math.sign(dOff[i - 1])
  )
    flips++;
console.log(
  `warden minus camera focus: mean ${mean(off).toFixed(3)} m, largest frame-to-frame change ${Math.max(...dOff.map(Math.abs)).toFixed(4)} m, direction flips ${flips}/${dOff.length}`,
);
const dd = [];
for (let i = 1; i < n; i++)
  dd.push(rows[i][10] - rows[i - 1][10] > 1 ? 0 : Math.abs(rows[i][6] - rows[i - 1][6]));
console.log(
  `camera distance: ${rows[0][6].toFixed(2)} -> ${rows[n - 1][6].toFixed(2)} m, largest frame-to-frame change ${Math.max(...dd).toFixed(4)} m`,
);
if (process.argv.includes('--dump')) {
  let k = 1;
  for (let i = 1; i < dOff.length; i++) if (Math.abs(dOff[i]) > Math.abs(dOff[k])) k = i;
  for (let i = Math.max(0, k - 5); i < Math.min(n, k + 6); i++)
    console.log(rows[i].map((v) => v.toFixed(3)).join(' '), 'off', off[i].toFixed(4));
}
