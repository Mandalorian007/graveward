/**
 * An upright phone is a first-class way to play: the night fills the screen (no strip between two
 * bars), the HUD keeps off the warden, and a thumb anywhere below the top band walks him.
 * A sideways phone fills its screen too. Dev server (`?scene=night`, `window.__gw`).
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { autoPick, boot, DEV_URL, gw } from './helpers';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The warden on screen, CSS px: a box from his feet to above his head. */
function heroBox(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __gwCam: { x: number; z: number };
      __gw: { ctx: { camera: { viewProjM: ArrayLike<number> } } };
    };
    const c = w.__gwCam;
    const M = w.__gw.ctx.camera.viewProjM;
    const project = (y: number) => {
      const v = [c.x, y, c.z, 1];
      const o = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) o[i] = (o[i] ?? 0) + (M[j * 4 + i] ?? 0) * (v[j] ?? 0);
      const ww = o[3] ?? 1;
      return [
        (((o[0] ?? 0) / ww + 1) / 2) * innerWidth,
        ((1 - (o[1] ?? 0) / ww) / 2) * innerHeight,
      ];
    };
    const [fx = 0, fy = 0] = project(0);
    const [, hy = 0] = project(1.9);
    return { x: fx - 20, y: hy - 8, w: 40, h: fy - hy + 14 };
  });
}

/** Every HUD block that is showing, with its CSS px box. */
function hudBoxes(page: Page): Promise<{ name: string; box: Box }[]> {
  return page.evaluate(() => {
    const sel = [
      '.gw-top',
      '.gw-bottom',
      '.gw-gain[data-show]',
      '.gw-line[data-show]',
      '.gw-chaintag[data-show]',
    ];
    const out: { name: string; box: { x: number; y: number; w: number; h: number } }[] = [];
    for (const s of sel) {
      for (const el of document.querySelectorAll(s)) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0)
          out.push({ name: s, box: { x: r.x, y: r.y, w: r.width, h: r.height } });
      }
    }
    return out;
  });
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function expectHudClear(page: Page): Promise<void> {
  const hero = await heroBox(page);
  for (const { name, box } of await hudBoxes(page)) {
    expect(
      overlaps(hero, box),
      `${name} ${JSON.stringify(box)} over the warden ${JSON.stringify(hero)}`,
    ).toBe(false);
  }
}

function canvasBox(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const r = (document.querySelector('#app canvas') as HTMLCanvasElement).getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
}

test.describe('an upright phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });

  test('the night fills the screen, the HUD keeps off the warden, and a thumb walks him', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await boot(page, `${DEV_URL}?scene=night&seed=13`);
    await page.waitForFunction(() => (window as unknown as { __gwCam?: unknown }).__gwCam);
    await autoPick(page);
    await page.waitForFunction(
      () => (window as unknown as { __gw: { state(): { time: number } } }).__gw.state().time > 2,
    );

    // The whole screen is the night, drawn at no more than 2 device px a CSS px.
    expect(await canvasBox(page)).toEqual({ x: 0, y: 0, w: 390, h: 844 });
    const bb = await page.evaluate(
      () =>
        (
          window as unknown as {
            __gw: { ctx: { surface: { backbuffer: { pixelRatio: number } } } };
          }
        ).__gw.ctx.surface.backbuffer.pixelRatio,
    );
    expect(bb).toBeLessThanOrEqual(2);

    // The rules were told the phone's shape, so the dead rise past its edges, not a 16:9 one's.
    const shape = await page.evaluate(
      () =>
        (window as unknown as { __gwCam: { shape: { aspect: number; pull: number } } }).__gwCam
          .shape,
    );
    expect(shape.aspect).toBeCloseTo(390 / 844, 2);
    expect(shape.pull).toBeGreaterThan(2);

    // The warden stands near the middle, clear of every HUD block.
    const hero = await heroBox(page);
    expect(Math.abs(hero.x + hero.w / 2 - 195)).toBeLessThan(60);
    expect(Math.abs(hero.y + hero.h - 422)).toBeLessThan(120);
    await expectHudClear(page);

    // A thumb low on the screen, among the skill bar's row, is a stick: drag right, he walks.
    const before = await page.evaluate(() => {
      const c = (window as unknown as { __gwCam: { x: number; z: number } }).__gwCam;
      return { x: c.x, z: c.z };
    });
    const cdp = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => [{ x, y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(195, 760) });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: at(195 + i * 6, 760),
      });
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await page.evaluate(() => {
      const c = (window as unknown as { __gwCam: { x: number; z: number } }).__gwCam;
      return { x: c.x, z: c.z };
    });
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(1.5);

    // Later in the night (gear, gains, banners), the HUD still keeps off him.
    await page.evaluate(() =>
      (window as unknown as { __gw: { speed(n: number): void } }).__gw.speed(16),
    );
    await page.waitForFunction(
      () => {
        const s = (
          window as unknown as { __gw: { state(): { time: number; scene: string } } }
        ).__gw.state();
        return s.time > 90 || s.scene !== 'night';
      },
      undefined,
      { timeout: 60_000, polling: 250 },
    );
    await page.evaluate(() =>
      (window as unknown as { __gw: { speed(n: number): void } }).__gw.speed(1),
    );
    if ((await gw(page)).scene === 'night') await expectHudClear(page);
  });
});

test.describe('a sideways phone', () => {
  test.use({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });

  test('the night fills the screen edge to edge', async ({ page }) => {
    await boot(page, `${DEV_URL}?scene=night&seed=13&bot=1`);
    await page.waitForFunction(() => (window as unknown as { __gwCam?: unknown }).__gwCam);
    await autoPick(page);
    expect(await canvasBox(page)).toEqual({ x: 0, y: 0, w: 844, h: 390 });
    await expectHudClear(page);
  });
});

test.describe('a small upright phone', () => {
  test.use({
    viewport: { width: 360, height: 780 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });

  test('the title wordmark fits inside the screen', async ({ page }) => {
    await boot(page, DEV_URL);
    const word = page.locator('.gw-title-word');
    await expect(word).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The letters themselves, not the block (which is the panel's width whatever it holds).
    const box = await word.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const b = r.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    });
    expect(box.left).toBeGreaterThanOrEqual(8);
    expect(box.right).toBeLessThanOrEqual(352);
    expect(box.top).toBeGreaterThanOrEqual(0);
  });
});

test.describe('a desktop window', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('the warden stands in the middle of the play the HUD leaves, above the skill bar', async ({
    page,
  }) => {
    await boot(page, `${DEV_URL}?scene=night&seed=13`);
    await page.waitForFunction(() => (window as unknown as { __gwCam?: unknown }).__gwCam);
    await autoPick(page);
    await page.waitForFunction(
      () => (window as unknown as { __gw: { state(): { time: number } } }).__gw.state().time > 2,
    );
    // HUD_BANDS: the top band ends at 0.2 of the height, the bottom one starts at 0.79; his feet
    // sit half way between the band's middle and the bar (0.445), not at the screen's middle.
    const hero = await heroBox(page);
    const feet = hero.y + hero.h - 14;
    expect(Math.abs(hero.x + hero.w / 2 - 683)).toBeLessThan(40);
    expect(Math.abs(feet - 0.445 * 768)).toBeLessThan(30);
    expect(feet).toBeLessThan(768 / 2 - 20);
    await expectHudClear(page);
  });
});
