/** The production build boots to the title, cleanly, with no dev handles. */
import { expect, test } from './fixtures';
import { action, boot, frames, PREVIEW_URL, panel, screen, shot, tap } from './helpers';

test('boots to the title with the version stamped and no dev handles', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await expect(screen(page, 'title')).toBeAttached();
  await expect(page.locator('#app')).toHaveAttribute('data-version', /^0\.0\.1\+/);
  await expect(action(page, 'begin')).toBeFocused();
  const handles = await page.evaluate(() => ({
    gw: typeof (window as unknown as { __gw?: unknown }).__gw,
    overflows: typeof (window as unknown as { __gwOverflows?: unknown }).__gwOverflows,
  }));
  expect(handles).toEqual({ gw: 'undefined', overflows: 'function' });
  await shot(page, 'shell/title-1280');
});

test('?scene= and other dev routes do nothing in production', async ({ page }) => {
  await boot(page, `${PREVIEW_URL}?scene=night&bot=1&speed=64`);
  await expect(screen(page, 'title')).toBeAttached();
});

test('settings open from the title and close with Done or Esc', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await action(page, 'settings').click();
  await expect(panel(page, 'gw-settings-panel')).toBeVisible();
  await expect(page.locator('[data-setting="master"]')).toBeAttached();
  await shot(page, 'shell/settings-1280');
  await action(page, 'settings-done').click();
  await expect(panel(page, 'gw-settings-panel')).toHaveCount(0);
  await action(page, 'settings').click();
  await tap(page, 'Escape');
  await expect(panel(page, 'gw-settings-panel')).toHaveCount(0);
  await expect(screen(page, 'title')).toBeAttached();
});

test('Enter on the title begins the night', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await frames(page);
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
});

test('the title fits a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await boot(page, PREVIEW_URL);
  await expect(action(page, 'begin')).toBeVisible();
  await shot(page, 'shell/title-667');
  await action(page, 'settings').click();
  await expect(action(page, 'settings-done')).toBeInViewport();
  await shot(page, 'shell/settings-667');
});
