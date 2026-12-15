/** The production build boots to the title, cleanly, with no dev handles. */
import { expect, test } from './fixtures';
import { armed, boot, button, PREVIEW_URL, panel, screen, shot, tap } from './helpers';

test('boots to the title with the version stamped and no dev handles', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await expect(screen(page, 'title')).toBeAttached();
  await expect(page.locator('#app')).toHaveAttribute('data-version', /^0\.0\.1\+/);
  await expect(panel(page, 'title')).toContainText(/v0\.0\.1\+[0-9a-z]+/);
  await expect(button(page, 'Begin the night')).toBeFocused();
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
  await expect(panel(page, 'title')).toBeVisible();
});

test('the game fetches nothing from another origin, fonts included', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && u.origin !== new URL(PREVIEW_URL).origin) {
      foreign.push(r.url());
    }
  });
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  // Both faces load from the build's own files (a face that failed would load as nothing).
  const faces = await page.evaluate(async () => ({
    display: (await document.fonts.load('600 20px Cinzel')).length,
    heavy: (await document.fonts.load('800 20px Cinzel')).length,
    body: (await document.fonts.load('400 16px "Alegreya Sans"')).length,
    bold: (await document.fonts.load('700 16px "Alegreya Sans"')).length,
  }));
  expect(faces).toEqual({ display: 1, heavy: 1, body: 1, bold: 1 });
  expect(foreign).toEqual([]);
});

test('settings open from the title and close with Back or Esc', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  await expect(page.locator('#gw-set-master')).toBeFocused();
  await shot(page, 'shell/settings-1280');
  await button(page, 'Back').click();
  await expect(panel(page, 'settings')).toHaveCount(0);
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  await tap(page, 'Escape');
  await expect(panel(page, 'settings')).toHaveCount(0);
  await expect(screen(page, 'title')).toBeAttached();
  await expect(panel(page, 'title')).toBeVisible();
});

test('a setting applies at once and is still there after a reload', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  const overlay = page.locator('.tc-overlay');
  await expect(overlay).not.toHaveAttribute('data-screen-shake', 'off');
  await page.locator('#gw-set-shake').fill('0');
  await expect(overlay).toHaveAttribute('data-screen-shake', 'off');
  await page.locator('#gw-set-damageNumbers').uncheck();
  await expect(overlay).toHaveAttribute('data-damage-numbers', 'off');
  await page.locator('#gw-set-music').fill('35');
  await button(page, 'Back').click();

  await page.reload();
  await expect(page.locator('#app[data-ready="true"]')).toBeAttached();
  await expect(page.locator('.tc-overlay')).toHaveAttribute('data-screen-shake', 'off');
  await armed(page, 'title');
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  await expect(page.locator('#gw-set-shake')).toHaveValue('0');
  await expect(page.locator('#gw-set-music')).toHaveValue('35');
  await expect(page.locator('#gw-set-damageNumbers')).not.toBeChecked();
});

test('Up and Down walk every control in settings, sliders included', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  await expect(page.locator('#gw-set-master')).toBeFocused();
  await tap(page, 'ArrowDown');
  await expect(page.locator('#gw-set-music')).toBeFocused();
  await tap(page, 'ArrowUp');
  await tap(page, 'ArrowUp');
  await expect(button(page, 'Back')).toBeFocused();
});

test('Enter on the title, then Enter on the class choice, begins the night', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  await tap(page, 'Enter');
  await armed(page, 'class');
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
});

test('a night given up shows on the title as the best night', async ({ page }) => {
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  await expect(panel(page, 'title')).not.toContainText('Best night');
  await tap(page, 'Enter');
  await armed(page, 'class');
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
  // The night opens on its first choice; the pause menu waits behind it.
  const rite = await armed(page, 'rite');
  await rite.getByRole('button').first().click();
  await expect(panel(page, 'rite')).toHaveCount(0);
  await tap(page, 'Escape');
  await armed(page, 'pause');
  const giveUp = page.locator('[data-panel="pause"] [data-action="give-up"]');
  await giveUp.click();
  await expect(giveUp).toContainText('Press again');
  await giveUp.click();
  await expect(screen(page, 'end')).toBeAttached();
  await expect(panel(page, 'end')).toContainText('You gave up the night');
  // Nothing killed a Warden who gave up.
  await expect(panel(page, 'end')).not.toContainText(/took you|killed you/);
  await expect(page.locator('[data-shell-note]')).toHaveCount(0);
  await armed(page, 'end');
  await tap(page, 'Escape');
  await expect(screen(page, 'title')).toBeAttached();
  await expect(panel(page, 'title')).toContainText('Best night');
});

test('the title and settings fit a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await boot(page, PREVIEW_URL);
  await armed(page, 'title');
  await expect(button(page, 'Begin the night')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Settings')).toBeInViewport({ ratio: 1 });
  // A phone is told how to move too.
  await expect(panel(page, 'title').getByText('Move with WASD')).toBeInViewport({ ratio: 1 });
  await shot(page, 'shell/title-667');
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  await expect(button(page, 'Back')).toBeInViewport({ ratio: 1 });
  await shot(page, 'shell/settings-667');
});
