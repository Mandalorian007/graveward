/**
 * The paint warm-up check (dev only; game/paintwarm.ts). The browser stops every frame the first
 * time it meets a new kind of DOM paint, once per machine, so the game's own looks cannot show
 * it twice. This makes up looks no page has used (a random blend mode over a random filter
 * chain), in a night at real speed, and times the frames:
 *   1. a new look shown cold, mid-play: the long frame the warm-up is there to move;
 *   2. another new look written as a stylesheet rule, then `warmPaint`: the long frame lands
 *      in the warm-up;
 *   3. the element that rule styles, shown for real afterwards: no long frame.
 *
 *   NODE_ENV=development pnpm exec vite --port 5610 --strictPort   (in another shell)
 *   node scripts/perf-paint.mjs
 */
import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://localhost:5610';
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
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
const page = await ctx.newPage();
await page.addInitScript(() => {
  const t = { f: [] };
  window.__st = t;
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
await sleep(6000);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const look = () => {
  const blends = [
    'multiply',
    'screen',
    'overlay',
    'darken',
    'lighten',
    'color-dodge',
    'color-burn',
    'hard-light',
    'soft-light',
    'difference',
    'exclusion',
    'hue',
    'saturation',
    'color',
    'luminosity',
  ];
  const filters = [
    'invert(0.7)',
    'sepia(0.6)',
    'hue-rotate(40deg)',
    'saturate(2.5)',
    'contrast(1.7)',
    'brightness(1.4)',
    'grayscale(0.5)',
    'blur(2px)',
    'drop-shadow(0 0 3px #f0f)',
  ];
  const grads = [
    'conic-gradient(red, blue, lime)',
    'repeating-linear-gradient(45deg, #135, #fda 9px)',
    'radial-gradient(circle, #fff, #204 70%)',
    'repeating-conic-gradient(#000 0 20deg, #fc0 0 40deg)',
  ];
  const chain = [pick(filters), pick(filters), pick(filters), pick(filters)].join(' ');
  const extras = [
    `backdrop-filter:${pick(filters)} ${pick(filters)};`,
    `mask-image:${pick(grads)};`,
    `clip-path:${pick(['circle(40%)', 'polygon(0 0, 100% 20%, 60% 100%)', 'ellipse(45% 30%)', 'inset(5px round 9px)'])};`,
    `border:5px ${pick(['dotted', 'double', 'ridge', 'groove', 'dashed'])} #9cf;`,
    `box-shadow:inset 0 0 ${2 + Math.floor(Math.random() * 9)}px 3px #f80, 4px 4px 7px #08f;`,
    `outline:3px ${pick(['dotted', 'dashed', 'double'])} #f0c;outline-offset:-9px;`,
    `transform:perspective(300px) rotateY(${10 + Math.floor(Math.random() * 40)}deg);`,
    'background-blend-mode:difference, overlay;',
  ];
  let extra = '';
  for (const e of extras) if (Math.random() < 0.5) extra += e;
  return `background:${pick(grads)}, ${pick(grads)};mix-blend-mode:${pick(blends)};filter:${chain};border-radius:${3 + Math.floor(Math.random() * 20)}px;${extra}`;
};
const worst = (at, span) =>
  page.evaluate(
    ([a, s]) =>
      Math.max(0, ...window.__st.f.filter((x) => x[0] > a - 5 && x[0] < a + s).map((x) => x[1])),
    [at, span],
  );
const show = (css, cls) =>
  page.evaluate(
    ([c, k]) => {
      const d = document.createElement('div');
      d.style.cssText =
        'position:fixed;left:40px;top:300px;width:220px;height:120px;z-index:99999;';
      const i = document.createElement('i');
      i.style.cssText = `display:block;width:200px;height:100px;${c}`;
      if (k) {
        d.className = k;
        d.dataset.on = '';
      }
      d.append(i);
      document.body.append(d);
      setTimeout(() => d.remove(), 500);
      return performance.now();
    },
    [css, cls],
  );

for (let round = 1; round <= 16; round++) {
  const cold = await show(look(), '');
  await sleep(1300);
  console.log(
    `round ${round}: a new look shown cold: worst frame ${(await worst(cold, 1000)).toFixed(0)} ms`,
  );

  const css = look();
  const cls = `zz-look-${round}`;
  const warmAt = await page.evaluate(
    async ([c, k]) => {
      const s = document.createElement('style');
      s.textContent = `.${k}[data-on] > i { display:block; width:200px; height:100px; ${c} }`;
      document.head.prepend(s);
      const m = await import('/games/graveward/game/paintwarm.ts');
      const at = performance.now();
      window.__warmed = m.warmPaint(document, true);
      return at;
    },
    [css, cls],
  );
  await sleep(1300);
  const built = await page.evaluate(() => window.__warmed);
  console.log(
    `         the warm-up (${built} rules built): worst frame ${(await worst(warmAt, 1000)).toFixed(0)} ms`,
  );
  const real = await show('', cls);
  await sleep(1300);
  console.log(
    `         the warmed look shown for real: worst frame ${(await worst(real, 1000)).toFixed(0)} ms`,
  );
}
await browser.close();
