/**
 * The great ones can be found (w12): a Grave Knight gets its name over its head, or a mark at
 * the edge that points at it and says how far.
 */
import { expect, test } from './fixtures';
import { boot, DEV_URL, screen, shot } from './helpers';

test('a Grave Knight is named in the yard, over its head or at the edge', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page, `${DEV_URL}?scene=night&seed=1&bot=1&speed=32`);
  await expect(screen(page, 'night')).toBeAttached();
  // The mark itself is a zero-size anchor at the point; its name is what the player sees.
  const name = page.locator('.gw-threat:not([hidden]) .gw-threat-name').first();
  await expect(name).toBeVisible({ timeout: 160_000 });
  await expect(name).toHaveText(/Grave Knight/i);
  const mark = page.locator('.gw-threat:not([hidden])').first();
  await expect(mark).toHaveAttribute('data-at', /^(over|under|edge)$/);
  await shot(page, 'w12-threat/e2e-knight-mark');
});
