/** Every lane's dev scene (`scenes/dev/<name>.ts`) opens on the dev server without errors. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';
import { armed, boot, DEV_URL, frames, panel, tap } from './helpers';

const DIR = join(process.cwd(), 'games', 'graveward', 'scenes', 'dev');
const names = readdirSync(DIR)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .map((f) => f.slice(0, -3));

for (const name of names) {
  test(`dev scene "${name}" opens`, async ({ page }) => {
    await boot(page, `${DEV_URL}?scene=${name}`);
    await expect(page.locator('#app')).toHaveAttribute('data-scene', `dev:${name}`);
    for (let i = 0; i < 10; i++) await frames(page);
  });
}

test('a gear offer ends only by choosing a piece', async ({ page }) => {
  await boot(page, `${DEV_URL}?scene=hud&panel=gear`);
  const offer = await armed(page, 'reliquary');
  // Two pieces and nothing else to press: no Salvage, no close.
  await expect(offer.getByRole('button')).toHaveCount(2);
  await expect(offer).not.toContainText(/salvage both|skip|close/i);
  // The piece that replaces one you wear says what you give up and what that pays.
  await expect(offer).toContainText('You give up');
  await expect(offer).toContainText('The Long Spade');
  await expect(offer).toContainText('Salvaged: +1 reroll');
  for (const key of ['Escape', 'Digit3', 'KeyR', 'KeyB', 'KeyS', 'Backspace', 'KeyP']) {
    await tap(page, key);
  }
  await page.mouse.click(8, 400);
  await expect(panel(page, 'reliquary')).toBeVisible();
  await tap(page, 'Digit1');
  await expect(panel(page, 'reliquary')).toHaveCount(0);
});
