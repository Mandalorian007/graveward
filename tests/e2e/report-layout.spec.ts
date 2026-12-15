/**
 * The end-of-night report's layout, at its fullest: a long winning night with every section full
 * (`report-fixture.ts`), shown through the real panel host on the dev server at a laptop, a
 * small desktop, a phone held sideways and a phone held upright. At no size may anything run
 * past the sheet or the window, no name may be cut short, and the buttons stay on screen. Where
 * the sheet scrolls, its last line can be scrolled to above the buttons.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { boot, button, DEV_URL, frames, shot } from './helpers';
import { FULL_EXTRAS, fullReport, playNight } from './report-fixture';

const SIZES = [
  [1366, 768, 'one'],
  [1280, 720, 'one'],
  [1920, 1080, 'one'],
  [844, 390, 'scroll'],
  [390, 844, 'scroll'],
] as const;

/** Show the full report through the game's own panel host (dev server only). */
async function showFull(page: Page): Promise<void> {
  const result = fullReport(playNight(7));
  await page.evaluate(
    async ({ result, extras }) => {
      const ui = await import(/* @vite-ignore */ `${'/games/graveward/ui/index.ts'}`);
      const rv = await import(/* @vite-ignore */ `${'/games/graveward/ui/report-view.ts'}`);
      const gw = (window as unknown as { __gw: { ctx: unknown } }).__gw;
      const view = rv.reportPanel(document, {
        result,
        ...extras,
        onAgain() {},
        onTitle() {},
      });
      ui.showPanel(gw.ctx, view, { label: 'You saw the dawn', armMs: 0 });
      // The title waits under it here; at a real dawn it is long gone.
      document
        .querySelector('[data-panel="title"]')
        ?.closest<HTMLElement>('.tc-panel')
        ?.style.setProperty('visibility', 'hidden');
    },
    { result, extras: FULL_EXTRAS },
  );
}

/** What is wrong with the sheet's layout now: content past its box, or text cut short. */
function measure(page: Page) {
  return page.locator('[data-panel="end"] .gw-sheet').evaluate((s) => {
    const box = s.getBoundingClientRect();
    const cut: string[] = [];
    for (const el of s.querySelectorAll<HTMLElement>('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const name = `${el.className || el.tagName} "${(el.textContent ?? '').slice(0, 24)}"`;
      if (r.left < box.left - 1 || r.right > box.right + 1) cut.push(`past the sheet: ${name}`);
      const style = getComputedStyle(el);
      if (style.overflowX !== 'visible' && el.textContent && el.scrollWidth > el.clientWidth + 1)
        cut.push(`cut short: ${name}`);
    }
    return {
      down: s.scrollHeight - s.clientHeight,
      across: s.scrollWidth - s.clientWidth,
      top: box.top,
      bottom: box.bottom,
      cut,
    };
  });
}

test('the fullest report fits every screen, with nothing cut and the buttons in reach', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await boot(page, DEV_URL);
  await showFull(page);
  const end = page.locator('[data-panel="end"]');
  await expect(end).toBeVisible();
  // Every section is there.
  await expect(end.locator('.gw-rrow[data-skill]')).toHaveCount(10);
  await expect(end.locator('[data-keeper]')).toBeAttached();
  await expect(end.locator('.gw-rnote-line')).toHaveCount(3);

  for (const [w, h, fit] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await frames(page);
    const m = await measure(page);
    const at = `${w}x${h}`;
    expect(m.across, `${at} across`).toBeLessThanOrEqual(1);
    expect(m.cut, `${at} cut`).toEqual([]);
    expect(m.top, `${at} top`).toBeGreaterThanOrEqual(0);
    expect(m.bottom, `${at} bottom`).toBeLessThanOrEqual(h);
    if (fit === 'one') expect(m.down, `${at} one screen`).toBeLessThanOrEqual(1);
    await expect(button(page, 'Another night')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Title')).toBeInViewport({ ratio: 1 });
    await shot(page, `w8-polish/e2e-full-${at}`);
    if (m.down > 1) {
      // The sheet scrolls: its last line comes into view above the buttons.
      const sheet = end.locator('.gw-sheet');
      await sheet.evaluate((s) => {
        s.scrollTop = s.scrollHeight;
      });
      await frames(page);
      const last = end.locator('.gw-ritems');
      await expect(last).toBeInViewport({ ratio: 1 });
      const lb = await last.boundingBox();
      const foot = await end.locator('.gw-actions').boundingBox();
      expect(
        lb && foot && lb.y + lb.height <= foot.y + 1,
        `${at} last line above the buttons`,
      ).toBe(true);
      await shot(page, `w8-polish/e2e-full-${at}-end`);
      await sheet.evaluate((s) => {
        s.scrollTop = 0;
      });
    }
  }
});
