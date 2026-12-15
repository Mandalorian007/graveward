/**
 * The end-of-night report on the dev server, after real seeded nights: one that ends in a death
 * and one that sees the dawn. It must say why the night ended, show what the build did and how
 * the night went, and fit the screen with the buttons in reach.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { armed, autoPick, boot, button, DEV_URL, frames, gw, screen, shot, tap } from './helpers';

const night = (q: string) => `${DEV_URL}?scene=night&${q}`;

/** Dev server: the rules bot answers every choice, and leaves at the first dawn. */
function pickAndLeave(page: Page): Promise<void> {
  return page.evaluate(() => {
    const g = (
      window as unknown as {
        __gw: {
          state(): { pending: string | null };
          botPick(): unknown;
          choose(c: unknown): boolean;
        };
      }
    ).__gw;
    setInterval(() => {
      if (g.state().pending === 'dawn') {
        g.choose({ kind: 'leave' });
        return;
      }
      const c = g.botPick();
      if (c) g.choose(c);
    }, 30);
  });
}

/** How far the sheet's content runs past its box, in pixels: down and across. */
function overflow(end: Locator): Promise<{ down: number; across: number }> {
  return end.locator('.gw-sheet').evaluate((s) => ({
    down: s.scrollHeight - s.clientHeight,
    across: s.scrollWidth - s.clientWidth,
  }));
}

async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await frames(page);
}

test('a death: the report says what killed you, where, and how fast', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page, night('seed=3&speed=16'));
  await autoPick(page);
  await expect(screen(page, 'end')).toBeAttached({ timeout: 80_000 });
  const s = await gw(page);
  const end = await armed(page, 'end');
  await expect(end).toHaveAttribute('data-won', 'false');

  // Why: the killer, the place, the crowd, the fall, and what dealt the last blows.
  await expect(end.locator('.gw-rhow')).toContainText(/^You were .+ dead.+\. /);
  await expect(end.locator('.gw-rhow')).toContainText(
    /Life fell from .+ to 0 in .+ s\.|One blow took/,
  );
  await expect(end.locator('.gw-rhow')).toContainText(/Dawn was \d\d:\d\d away/);
  await expect(end.locator('.gw-rblows')).toContainText('What hit you in the last 10 seconds');
  await expect(end.locator('.gw-rblows .gw-rblow').first()).toContainText(/^\d+ /);

  // The night: the tiles agree with the game, the chart ends on the death.
  await expect(end.locator('[data-stat="level"] b')).toHaveText(String(s.level));
  await expect(end.locator('[data-stat="kills"] b')).toHaveText(s.kills.toLocaleString('en-US'));
  await expect(end.locator('.gw-rplot svg')).toBeVisible();
  await expect(end.locator('.gw-rmark[data-kind="death"]')).toHaveCount(1);
  await expect(end.locator('.gw-rmark[data-kind="level"]').first()).toBeAttached();

  // The build: a row a skill, each with its share of the damage.
  const rows = end.locator('.gw-rrow[data-skill]');
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(rows.first()).toContainText('%');
  await expect(end.locator('.gw-rkind[data-kind]').first()).toBeVisible();
  // What the night carried out: the Ossuary's remembrance, one quiet line under the tiles.
  await expect(end.locator('.gw-rnotes .gw-end-note')).toContainText(
    /^\+\d+ remembrance\. \d+ to spend in the Ossuary\.$/,
  );
  await shot(page, 'w4-summary/e2e-death');

  // One screen on a desktop; on a phone the sheet scrolls and the buttons stay in reach.
  expect((await overflow(end)).down).toBeLessThanOrEqual(1);
  for (const [w, h] of [
    [390, 844],
    [667, 375],
  ] as const) {
    await resize(page, w, h);
    expect((await overflow(end)).across).toBeLessThanOrEqual(1);
    await expect(button(page, /^(Another night|Again as)/)).toBeInViewport({ ratio: 1 });
    await expect(button(page, /^Title/)).toBeInViewport({ ratio: 1 });
  }

  // Esc goes back to the title.
  await tap(page, 'Escape');
  await expect(screen(page, 'title')).toBeAttached();
});

test('a dawn: the report shows the whole night on one screen', async ({ page }) => {
  test.setTimeout(400_000);
  await resize(page, 1366, 768);
  await boot(page, night('seed=7&bot=1&speed=48'));
  await pickAndLeave(page);
  await expect(screen(page, 'end')).toBeAttached({ timeout: 360_000 });
  const end = await armed(page, 'end');
  await expect(end).toHaveAttribute('data-won', 'true');
  await expect(end).toContainText('You saw the dawn');
  await expect(end.locator('.gw-rblows')).toHaveCount(0);

  // The chart marks the Bell-Eater rising and falling, and no death.
  await expect(end.locator('.gw-rmark[data-kind="boss"]')).toHaveCount(1);
  await expect(end.locator('.gw-rmark[data-kind="boss-dead"]')).toHaveCount(1);
  await expect(end.locator('.gw-rmark[data-kind="death"]')).toHaveCount(0);
  await expect(end.locator('.gw-rkind[data-kind="bell-eater"]')).toBeVisible();

  // A full build, its chains, and what was carried.
  expect(await end.locator('.gw-rrow[data-skill]').count()).toBeGreaterThanOrEqual(4);
  expect(await end.locator('[data-chain]').count()).toBeGreaterThan(0);
  await expect(end.locator('.gw-ritems')).toBeVisible();

  // A first night has no record to beat, so nothing claims one.
  await expect(end.locator('[data-best]')).toHaveCount(0);

  // A whole night fits one screen at both desktop sizes: nothing to scroll, buttons in view.
  for (const [w, h] of [
    [1366, 768],
    [1920, 1080],
  ] as const) {
    await resize(page, w, h);
    const o = await overflow(end);
    expect(o.down, `${w}x${h} down`).toBeLessThanOrEqual(1);
    expect(o.across, `${w}x${h} across`).toBeLessThanOrEqual(1);
    await expect(button(page, /^(Another night|Again as)/)).toBeInViewport({ ratio: 1 });
    await shot(page, `w4-summary/e2e-dawn-${w}`);
  }
  await expect(button(page, /^(Another night|Again as)/)).toBeFocused();

  // Enter starts another night.
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
});
