// Turnaround sheet: each item at a close camera and at the game's 22 m.
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const items = process.argv[3].split(';');
const dists = (process.argv[4] ?? '7,22').split(',').map(Number);
const yaws = (process.argv[5] ?? '0,90,180,270').split(',').map(Number);
const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=metal'] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(`http://localhost:5860/?scene=hero&who=warden&dist=22&at=9,10&pause=1`);
await page.waitForFunction(() => window.__gwHero && window.__gwHero.frames > 20, null, { timeout: 30000 });
const settle = () => page.evaluate(() => new Promise((done) => { const d = window.__gwHero; const f = d.frames; const t = () => (d.frames >= f + 8 ? done() : requestAnimationFrame(t)); t(); }));
for (const it of items) {
  const name = it === '' ? 'plain' : it.replaceAll(',', '+');
  for (const dist of dists) {
    for (const yaw of yaws) {
      await page.evaluate((p) => window.__gwHero.set(p), { gear: it, dist, yaw });
      await settle();
      const clip = dist > 15 ? { x: 540, y: 200, width: 200, height: 220 } : { x: 340, y: 20, width: 600, height: 680 };
      await page.screenshot({ path: `${OUT}/t-${name}-d${dist}-y${yaw}.png`, clip });
    }
  }
}
await b.close();
