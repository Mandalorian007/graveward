/**
 * The Warden is in plain view from every side. His shape is drawn through whatever hides him;
 * in open ground that pass must change nothing, or it lies over his lit body as a flat tinted
 * wash (which is how "walking north makes you invisible" happened: from behind there was
 * nothing but the wash and a dark cloak). And from every facing he must show bright steel.
 */
import { expect, test } from './fixtures';
import { boot, DEV_URL } from './helpers';

interface Patch {
  yaw?: number;
  through?: boolean;
  who?: string;
}

interface HeroDev {
  frames: number;
  set(patch: Patch): void;
}

const CROP = { x: 560, y: 220, width: 160, height: 180 };

test('the Warden in open ground is his lit body at every facing, never a wash', async ({
  page,
}) => {
  // Seventeen stills of a software-rendered scene: slow when the other specs run beside it.
  test.setTimeout(120_000);
  await boot(page, `${DEV_URL}?scene=hero&who=warden&dist=22&at=9,10&pause=1`);
  // Hold the picture's detail too: under load the governor would change the resolution between
  // the two stills of a pair. (The yard's own motion, the water and the bell-house beam, runs on
  // the art clock and holds while paused; on the wall clock it once swept the crop mid-pair.)
  await page.evaluate(() => {
    const gw = (window as unknown as { __gw?: { quality?: { adaptive: boolean } } }).__gw;
    if (gw?.quality) gw.quality.adaptive = false;
  });
  const settle = () =>
    page.evaluate(
      () =>
        new Promise<void>((done) => {
          const dev = (window as unknown as { __gwHero: HeroDev }).__gwHero;
          const from = dev.frames;
          const tick = () => (dev.frames >= from + 12 ? done() : requestAnimationFrame(tick));
          tick();
        }),
    );
  const grab = async (patch: Patch) => {
    await page.evaluate((p) => (window as unknown as { __gwHero: HeroDev }).__gwHero.set(p), patch);
    await settle();
    return (await page.screenshot({ clip: CROP })).toString('base64');
  };
  const compare = (a: string, b: string) =>
    page.evaluate(
      async ([pa, pb]) => {
        const load = async (s: string) => {
          const blob = await (await fetch(`data:image/png;base64,${s}`)).blob();
          const im = await createImageBitmap(blob);
          const c = new OffscreenCanvas(im.width, im.height);
          const x = c.getContext('2d');
          if (!x) throw new Error('no 2d context');
          x.drawImage(im, 0, 0);
          return x.getImageData(0, 0, im.width, im.height).data;
        };
        const A = await load(pa);
        const B = await load(pb);
        // Pale and without hue: his steel. A tinted wash over him takes the pixel out of this.
        const steel = (D: Uint8ClampedArray) => {
          let n = 0;
          for (let i = 0; i < D.length; i += 4) {
            const lo = Math.min(D[i], D[i + 1], D[i + 2]);
            const hi = Math.max(D[i], D[i + 1], D[i + 2]);
            if (lo > 150 && hi - lo < 40) n++;
          }
          return n;
        };
        return { shown: steel(A), plain: steel(B) };
      },
      [a, b] as const,
    );
  // The yard without him: how much pale grey the bare ground shows in the crop.
  const bare = await grab({ who: 'none', yaw: 0 });
  const ground = await compare(bare, bare);
  for (let i = 0; i < 8; i++) {
    const withShape = await grab({ who: 'warden', yaw: i * 45, through: true });
    const without = await grab({ through: false });
    const r = await compare(withShape, without);
    expect(r.plain - ground.plain, `facing ${i * 45}: bright steel in view`).toBeGreaterThan(600);
    // The scene is paused, which holds his pose (no breathing, no cloth ripple), so the two
    // shots differ only by the outline pass. In open ground that pass may touch a few edge
    // pixels and no more: the count holds to within a twentieth, either way.
    const ratio = r.shown / r.plain;
    expect(ratio, `facing ${i * 45}: his steel is not tinted`).toBeGreaterThan(0.95);
    expect(ratio, `facing ${i * 45}: the outline adds no pale fringe`).toBeLessThan(1.05);
  }
});
