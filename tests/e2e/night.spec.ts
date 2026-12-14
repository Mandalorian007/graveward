/** A night from start to end on the dev server: the bot, pause, give up, and the end panel. */
import { expect, test } from './fixtures';
import { action, boot, DEV_URL, frames, gw, panel, screen, shot, tap } from './helpers';

const night = (q: string) => `${DEV_URL}?scene=night&${q}`;

test('a seeded bot night at speed reaches the end, and the end answers the keyboard', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await boot(page, night('seed=7&bot=1&speed=64'));
  await expect(screen(page, 'night')).toBeAttached();
  const s = await gw(page);
  expect(s.seed).toBe(7);
  await shot(page, 'shell/night-1280');
  await expect(screen(page, 'end')).toBeAttached({ timeout: 100_000 });
  await expect(panel(page, 'gw-end-panel')).toBeVisible();
  await expect(action(page, 'again')).toBeFocused();
  await shot(page, 'shell/end-1280');

  // Down walks to "Title", Enter picks it.
  await tap(page, 'ArrowDown');
  await expect(action(page, 'title')).toBeFocused();
  await tap(page, 'Enter');
  await expect(screen(page, 'title')).toBeAttached();
});

test('Esc pauses the night and Esc resumes it, without opening the menu again', async ({
  page,
}) => {
  await boot(page, night('seed=3'));
  await expect(screen(page, 'night')).toBeAttached();
  await frames(page);
  await tap(page, 'Escape');
  await expect(panel(page, 'gw-pause-panel')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-paused', 'true');
  const t0 = (await gw(page)).time;
  await page.waitForTimeout(300);
  expect((await gw(page)).time).toBe(t0);
  await shot(page, 'shell/pause-1280');

  await tap(page, 'Escape');
  await expect(panel(page, 'gw-pause-panel')).toHaveCount(0);
  for (let i = 0; i < 6; i++) await frames(page);
  await expect(panel(page, 'gw-pause-panel')).toHaveCount(0);
  expect((await gw(page)).paused).toBe(false);
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(t0);

  // P works the same way.
  await tap(page, 'KeyP');
  await expect(panel(page, 'gw-pause-panel')).toBeVisible();
  await tap(page, 'KeyP');
  await expect(panel(page, 'gw-pause-panel')).toHaveCount(0);
});

test('giving up from the pause menu asks once, then ends the night', async ({ page }) => {
  await boot(page, night('seed=5'));
  await expect(screen(page, 'night')).toBeAttached();
  await frames(page);
  await tap(page, 'Escape');
  await action(page, 'give-up').click();
  await expect(action(page, 'keep-going')).toBeFocused();
  await action(page, 'give-up-yes').click();
  await expect(screen(page, 'end')).toBeAttached();
  await expect(panel(page, 'gw-end-panel')).toContainText('You gave up the night');
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
});

test('the night, pause and end fit a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await boot(page, night('seed=9'));
  await expect(screen(page, 'night')).toBeAttached();
  await shot(page, 'shell/night-667');
  await tap(page, 'Escape');
  await expect(panel(page, 'gw-pause-panel')).toBeVisible();
  await shot(page, 'shell/pause-667');
  await action(page, 'give-up').click();
  await action(page, 'give-up-yes').click();
  await expect(panel(page, 'gw-end-panel')).toBeVisible();
  await expect(action(page, 'again')).toBeVisible();
  await shot(page, 'shell/end-667');
});
