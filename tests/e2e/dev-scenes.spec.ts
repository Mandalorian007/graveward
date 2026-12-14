/** Every lane's dev scene (`scenes/dev/<name>.ts`) opens on the dev server without errors. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';
import { boot, DEV_URL, frames } from './helpers';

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
