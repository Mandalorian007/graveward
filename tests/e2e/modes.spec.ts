/**
 * The two modes beside "Begin the night": the practice yard (a build of your own from any minute,
 * nothing kept) and the daily night (one seed and one rule per date, its best kept).
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { armed, autoPick, boot, button, DEV_URL, gw, panel, screen, shot, tap } from './helpers';

type Save = {
  ossuary: { remembrance: number };
  daily: { days: Record<string, { time: number }>; streak: number; last: string | null };
};
type Handle = { __gw: { saveData(): Save; mode(): string } };

const saveData = (page: Page) => page.evaluate(() => (window as unknown as Handle).__gw.saveData());

/** Set a slider by id the way a hand does, through its input event. */
async function slide(page: Page, id: string, value: number) {
  await page.locator(`#${id}`).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    input.focus();
    input.value = String(v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

test('the practice yard starts at 8:00 with the build you set, and keeps nothing', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await boot(page, `${DEV_URL}?seed=5&speed=16`);
  await armed(page, 'title');
  const before = await saveData(page);
  await button(page, 'Practice yard').click();
  const yard = await armed(page, 'yard');
  await expect(yard.locator('[data-keep]')).toContainText('Nothing is kept');

  // Keys: the minute slider has focus; Right moves it a minute at a time.
  await expect(page.locator('#gw-yard-minute')).toBeFocused();
  for (let i = 0; i < 8; i++) await tap(page, 'ArrowRight');
  await expect(yard.locator('[data-pick="minute"] output')).toHaveText('8:00');
  await expect(yard.locator('.gw-mode-detail')).toContainText('8:00');

  // Both halves of Funeral March at their Oaths: the sheet says the union comes.
  await slide(page, 'gw-yard-skill-passing-bell', 6);
  await slide(page, 'gw-yard-skill-pallbearers', 6);
  await expect(yard.locator('[data-pick="skill-pallbearers"] output')).toContainText('Oath');
  await expect(yard.locator('.gw-mode-detail [data-note]')).toContainText('union');
  await shot(page, 'w4-modes/e2e-yard-set');

  await button(page, 'Begin practice').click();
  await expect(screen(page, 'night')).toBeAttached();
  // The union comes as the night opens: its reliquary is the first thing on screen.
  await armed(page, 'reliquary');
  await shot(page, 'w4-modes/e2e-yard-union');
  await autoPick(page);
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThanOrEqual(480);
  expect(await page.evaluate(() => (window as unknown as Handle).__gw.mode())).toBe('practice');
  await expect(screen(page, 'end')).toBeAttached({ timeout: 90_000 });
  const end = await armed(page, 'end');
  await expect(end).toHaveAttribute('data-mode', 'practice');
  await expect(end).toContainText('Practice: nothing was kept');
  await expect(button(page, /Practice again/)).toBeVisible();
  // Nothing is kept, so no tile claims a record.
  await expect(end.locator('.gw-rbest')).toHaveCount(0);
  await expect(end.locator('[data-note="remembrance"]')).toHaveCount(0);
  for (const [w, h] of [
    [1366, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await shot(page, `w4-modes/e2e-yard-end-${w}`);
  }

  const after = await saveData(page);
  expect(after.ossuary.remembrance).toBe(before.ossuary.remembrance);
  expect(after.daily).toEqual(before.daily);
});

test('the daily night shows its date, skill and rule, pays, and keeps today’s best', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await boot(page, `${DEV_URL}?speed=16`);
  await armed(page, 'title');
  const before = await saveData(page);
  await button(page, /Daily night/).click();
  const daily = await armed(page, 'daily');
  await expect(daily.locator('[data-daily="skill"] h3')).not.toBeEmpty();
  await expect(daily.locator('[data-daily="rule"] h3')).not.toBeEmpty();
  await expect(daily.locator('[data-daily="best"]')).toContainText('No try yet today');
  await shot(page, 'w4-modes/e2e-daily-setup');

  // Esc goes back to the title; Enter on the focused button begins.
  await tap(page, 'Escape');
  await expect(panel(page, 'daily')).toHaveCount(0);
  await armed(page, 'title');
  await button(page, /Daily night/).click();
  await armed(page, 'daily');
  await expect(button(page, "Begin today's night")).toBeFocused();
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
  expect(await page.evaluate(() => (window as unknown as Handle).__gw.mode())).toBe('daily');

  // Standing still, the night ends quickly.
  await autoPick(page);
  await expect(screen(page, 'end')).toBeAttached({ timeout: 90_000 });
  const end = await armed(page, 'end');
  await expect(end).toHaveAttribute('data-mode', 'daily');
  await expect(end.locator('[data-daily]')).toContainText("Today's best");
  await expect(button(page, /Try again/)).toBeVisible();
  for (const [w, h] of [
    [1366, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await shot(page, `w4-modes/e2e-daily-end-${w}`);
  }

  const after = await saveData(page);
  expect(after.ossuary.remembrance).toBeGreaterThan(before.ossuary.remembrance);
  expect(after.daily.last).not.toBeNull();
  expect(after.daily.streak).toBe(1);
  expect(Object.keys(after.daily.days)).toHaveLength(1);
});

for (const size of [
  { width: 1366, height: 768 },
  { width: 390, height: 844 },
]) {
  test(`both setup screens fit ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await boot(page, DEV_URL);
    await armed(page, 'title');
    await expect(button(page, /Daily night/)).toBeInViewport();
    await expect(button(page, 'Practice yard')).toBeInViewport();
    await shot(page, `w4-modes/e2e-title-${size.width}`);
    await button(page, 'Practice yard').click();
    const yard = await armed(page, 'yard');
    await expect(button(page, 'Begin practice')).toBeVisible();
    // Every row can be reached: the list scrolls, the buttons stay put.
    await yard.locator('[data-pick="gear-relic"]').scrollIntoViewIfNeeded();
    await expect(yard.locator('[data-pick="gear-relic"]')).toBeInViewport();
    await expect(button(page, 'Begin practice')).toBeInViewport();
    await yard.locator('.gw-mode-body').evaluate((el) => {
      el.scrollTop = 0;
    });
    await shot(page, `w4-modes/e2e-yard-${size.width}`);
    await button(page, 'Back').click();
    await armed(page, 'title');
    await button(page, /Daily night/).click();
    await armed(page, 'daily');
    await expect(button(page, "Begin today's night")).toBeInViewport();
    await shot(page, `w4-modes/e2e-daily-${size.width}`);
  });
}
