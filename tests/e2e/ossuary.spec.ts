/**
 * The Ossuary, end to end on the dev server: a real night pays remembrance, the title opens the
 * vault, a niche is bought by keyboard, and the next night starts with what was bought. Then a
 * save with a full purse: the Ember and a reroll are felt at dusk, a phone-sized screen holds the
 * vault, and taking it all back refunds every niche and survives a reload.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { armed, boot, button, DEV_URL, gw, panel, screen, shot, tap } from './helpers';

const SAVE_KEY = 'thunderclap:graveward:main';
const firstSkill = (page: Page) => page.locator('.gw-slot').first();
const purse = (page: Page) => page.locator('[data-ossuary-purse] b');
const niche = (page: Page, id: string) => page.locator(`.gw-oss-niche[data-niche="${id}"]`);

/** A save from before tonight: some nights played, the last one lost, remembrance in the purse. */
async function seedSave(page: Page, remembrance: number): Promise<void> {
  await page.addInitScript(
    ([key, purseNow]) => {
      if (localStorage.getItem(key as string)) return;
      const d = {
        best: { longestTime: 300, highestLevel: 9, mostKills: 900, nights: 4, dawns: 0 },
        ossuary: {
          remembrance: purseNow,
          earned: purseNow,
          nights: 4,
          owned: [],
          startSkill: null,
          startKeepsake: null,
          lastLost: true,
        },
      };
      localStorage.setItem(key as string, JSON.stringify({ v: 1, t: 1, d }));
    },
    [SAVE_KEY, remembrance] as const,
  );
}

async function openOssuary(page: Page): Promise<void> {
  await armed(page, 'title');
  await button(page, /The Ossuary/).click();
  await armed(page, 'ossuary');
}

test('a lost night pays remembrance, it buys a niche, and the next night starts with it', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await boot(page, `${DEV_URL}?seed=2&bot=1&speed=32`);
  const title = await armed(page, 'title');
  // Nothing to spend and no night played: the door is not there yet.
  await expect(title.locator('[data-action="ossuary"]')).toHaveCount(0);

  await button(page, 'Begin the night').click();
  await expect(screen(page, 'night')).toBeAttached();
  await expect(firstSkill(page)).not.toHaveAttribute('title', 'Hearse Wheel');
  await expect(screen(page, 'end')).toBeAttached({ timeout: 200_000 });
  const end = await armed(page, 'end');
  await expect(end.locator('.gw-end-note')).toContainText(/\+\d+ remembrance/);
  const earned = Number(
    /\+(\d+)/.exec((await end.locator('.gw-end-note').textContent()) ?? '')?.[1],
  );
  expect(earned).toBeGreaterThanOrEqual(20);
  await shot(page, 'w4-ossuary/e2e-end-note');

  await button(page, 'Title').click();
  await openOssuary(page);
  await expect(purse(page)).toHaveText(String(earned));
  // The first niche has the focus; the arrows walk the wall and Enter buys.
  await expect(niche(page, 'iron-hand')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(niche(page, 'reroll-1')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(niche(page, 'iron-hand')).toHaveAttribute('data-state', 'owned');
  await expect(purse(page)).toHaveText(String(earned - 20));
  // A closed shelf does not sell.
  await expect(niche(page, 'banish-1')).toHaveAttribute('data-state', 'locked');
  await page.locator('[data-carry="skill:hearse-wheel"]').click();
  await expect(page.locator('[data-ossuary-next]')).toContainText('Hearse Wheel');
  await shot(page, 'w4-ossuary/e2e-bought');
  await page.keyboard.press('Escape');
  await expect(panel(page, 'ossuary')).toHaveCount(0);
  await expect(page.locator('[data-ossuary-count]')).toHaveText(`${earned - 20} remembrance`);

  // The next night starts with the chosen skill.
  await button(page, 'Begin the night').click();
  await expect(screen(page, 'night')).toBeAttached();
  await expect(firstSkill(page)).toHaveAttribute('title', 'Hearse Wheel');
  await shot(page, 'w4-ossuary/e2e-next-night');
});

test('the Ember and a second look are felt at dusk, and taking it all back refunds', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seedSave(page, 300);
  await boot(page, `${DEV_URL}?seed=7&bot=walk`);
  await openOssuary(page);
  await expect(purse(page)).toHaveText('300');
  await niche(page, 'ember').click();
  await niche(page, 'reroll-1').click();
  await expect(niche(page, 'ember')).toHaveAttribute('data-state', 'owned');
  await expect(niche(page, 'reroll-1')).toHaveAttribute('data-state', 'owned');
  await expect(purse(page)).toHaveText('230');
  await expect(page.locator('[data-ossuary-next]')).toContainText('3 rerolls');
  await button(page, /Back/).click();

  await button(page, 'Begin the night').click();
  await armed(page, 'rite');
  await tap(page, 'Digit1');
  // The Ember: a card before the night has moved, at level 2, with three rerolls to spend.
  const cards = await armed(page, 'level-up');
  expect((await gw(page)).time).toBeLessThan(0.5);
  await expect(cards).toContainText('Level 2');
  await expect(cards.getByRole('button', { name: /Reroll/ })).toContainText('3');
  await shot(page, 'w4-ossuary/e2e-ember-card');

  // Back at the title (a reload keeps the save), take it all back.
  await boot(page, DEV_URL);
  await openOssuary(page);
  await expect(niche(page, 'ember')).toHaveAttribute('data-state', 'owned');
  const respec = page.locator('[data-action="respec"]');
  await respec.click();
  await expect(respec).toContainText('Sure?');
  await respec.click();
  await expect(purse(page)).toHaveText('300');
  await expect(niche(page, 'ember')).toHaveAttribute('data-state', 'ok');
  await button(page, /Back/).click();
  await boot(page, DEV_URL);
  await openOssuary(page);
  await expect(purse(page)).toHaveText('300');
  await expect(page.locator('.gw-oss-niche[data-state="owned"]')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 780 } });

  test('the vault fits, and a finger reads a niche before it buys', async ({ page }) => {
    await seedSave(page, 60);
    await boot(page, DEV_URL);
    await armed(page, 'title');
    await button(page, /The Ossuary/).tap();
    await armed(page, 'ossuary');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(button(page, /Back/)).toBeInViewport();
    // The words about a niche sit clear of the wall, not over it.
    const detail = await page.locator('.gw-oss-detail').boundingBox();
    const wall = await page.locator('.gw-oss-wall').boundingBox();
    expect((detail?.y ?? 0) + (detail?.height ?? 0)).toBeLessThanOrEqual((wall?.y ?? 0) + 1);

    // The first tap reads; the second buys.
    await niche(page, 'reroll-1').tap();
    await expect(page.locator('.gw-oss-detail')).toContainText('A second look');
    await expect(niche(page, 'reroll-1')).toHaveAttribute('data-state', 'ok');
    await expect(purse(page)).toHaveText('60');
    await shot(page, 'w4-ossuary/e2e-phone');
    await niche(page, 'reroll-1').tap();
    await expect(niche(page, 'reroll-1')).toHaveAttribute('data-state', 'owned');
    await expect(purse(page)).toHaveText('30');

    await page.setViewportSize({ width: 780, height: 390 });
    await expect(button(page, /Back/)).toBeInViewport();
    await expect(niche(page, 'iron-hand')).toBeInViewport();
    await shot(page, 'w4-ossuary/e2e-phone-wide');
  });
});
