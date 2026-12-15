/**
 * The codex: opened from the title and browsed with keys, a finger and a pad; filled by a night;
 * and read from the pause menu without the night moving on.
 */
import { expect, test } from './fixtures';
import {
  armed,
  autoPick,
  boot,
  button,
  DEV_URL,
  frames,
  gw,
  panel,
  screen,
  shot,
  tap,
} from './helpers';

const night = (q: string) => `${DEV_URL}?scene=night&${q}`;

type Handle = { __gw: { seedSave(kind: 'some' | 'all'): void; toCodex(): void } };

/** Dev server: write a played save, then open the codex. */
async function openSeeded(page: Parameters<typeof gw>[0], kind: 'some' | 'all') {
  await page.evaluate((k) => {
    const g = (window as unknown as Handle).__gw;
    g.seedSave(k);
    g.toCodex();
  }, kind);
  return armed(page, 'codex');
}

test('the codex opens from the title, turns its pages by keyboard, and Esc returns', async ({
  page,
}) => {
  await boot(page);
  await armed(page, 'title');
  // Down from Begin walks past the daily night and the practice yard to the codex.
  for (let i = 0; i < 3; i++) await tap(page, 'ArrowDown');
  await expect(button(page, 'Codex')).toBeFocused();
  await tap(page, 'Enter');
  await expect(screen(page, 'codex')).toBeAttached();
  const codex = await armed(page, 'codex');

  // A new player: the dead are silhouettes, and the book says so.
  await expect(codex).toHaveAttribute('data-section', 'dead');
  await expect(codex.locator('.gw-cx-item')).toHaveCount(5);
  await expect(codex.locator('.gw-cx-item[data-known="true"]')).toHaveCount(0);
  await expect(codex.locator('.gw-cx-page')).toContainText('Not yet met');
  await shot(page, 'w4-codex/e2e-new-dead');

  // Down walks the entries, Right turns the page.
  const first = await codex.locator('.gw-cx-item[aria-current="true"]').getAttribute('data-key');
  await tap(page, 'ArrowDown');
  await expect(codex.locator('.gw-cx-item[aria-current="true"]')).not.toHaveAttribute(
    'data-key',
    first ?? '',
  );
  await tap(page, 'ArrowRight');
  await expect(codex).toHaveAttribute('data-section', 'skills');
  await expect(codex.locator('.gw-cx-page')).toContainText('Oath');
  await tap(page, 'ArrowRight');
  await expect(codex).toHaveAttribute('data-section', 'things');
  await tap(page, 'ArrowRight');
  await expect(codex).toHaveAttribute('data-section', 'yard');
  // The yard is known from the start: a new player can read the four marks before a night.
  await expect(codex.locator('.gw-cx-page')).toContainText('Fresh graves');
  await tap(page, 'ArrowRight');
  await expect(codex).toHaveAttribute('data-section', 'records');
  await expect(codex.locator('.gw-cx-page')).toContainText('Nights played');
  await tap(page, 'ArrowLeft');
  await expect(codex).toHaveAttribute('data-section', 'yard');

  await tap(page, 'Escape');
  await expect(screen(page, 'title')).toBeAttached();
  await expect(panel(page, 'codex')).toHaveCount(0);
  await armed(page, 'title');
});

test('a night fills the codex, and the end screen says how much is new', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page, night('seed=3&speed=16'));
  await autoPick(page);
  await expect(screen(page, 'end')).toBeAttached({ timeout: 80_000 });
  const end = await armed(page, 'end');
  await expect(end.locator('[data-codex-new]')).toContainText(/\d+ new in the codex/);

  await tap(page, 'Escape');
  await expect(screen(page, 'title')).toBeAttached();
  await armed(page, 'title');
  await button(page, 'Codex').click();
  const codex = await armed(page, 'codex');

  // Whatever killed you is written in, with the death on its record.
  const met = codex.locator('.gw-cx-item[data-known="true"]');
  await expect(met.first()).toBeVisible();
  await met.first().click();
  await expect(codex.locator('.gw-cx-page')).toHaveAttribute('data-known', 'true');
  await expect(codex.locator('.gw-cx-page')).toContainText('First met');
  await expect(codex.locator('.gw-cx-new').first()).toBeVisible();
  await shot(page, 'w4-codex/e2e-after-night');

  await codex.locator('.gw-cx-tab[data-section="records"]').click();
  await expect(codex.locator('.gw-cx-page')).toContainText('Nights played');
  await codex.locator('[data-action="back"]').click();
  await expect(screen(page, 'title')).toBeAttached();
});

test('the codex opens from the pause menu, holds the night, and goes back to the menu', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await boot(page, night('seed=3&bot=1&speed=4'));
  await expect(screen(page, 'night')).toBeAttached();
  // Let the night show something first: the book should already have it.
  await expect.poll(async () => (await gw(page)).kills, { timeout: 40_000 }).toBeGreaterThan(0);
  await tap(page, 'Escape');
  await armed(page, 'pause');
  await button(page, 'Codex').click();
  const codex = await armed(page, 'codex');
  // A fresh save knows nothing, so whatever is known here is tonight's, not the save's.
  await expect(codex.locator('.gw-cx-item[data-known="true"]').first()).toBeVisible();
  await shot(page, 'w4-codex/e2e-from-pause-dead');
  await expect(page.locator('.gw-hud').first()).toBeHidden();
  await expect(panel(page, 'pause')).toBeHidden();
  const t0 = (await gw(page)).time;
  await tap(page, 'ArrowRight');
  await expect(codex).toHaveAttribute('data-section', 'skills');
  await page.waitForTimeout(300);
  expect((await gw(page)).time).toBe(t0);
  await shot(page, 'w4-codex/e2e-from-pause');

  // Esc closes the book only; the menu is still there, and Esc again resumes.
  await tap(page, 'Escape');
  await expect(panel(page, 'codex')).toHaveCount(0);
  await armed(page, 'pause');
  expect((await gw(page)).time).toBe(t0);
  await tap(page, 'Escape');
  await expect(panel(page, 'pause')).toHaveCount(0);
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(t0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('a full book fits, and a finger picks entries and pages', async ({ page }) => {
    await boot(page, DEV_URL);
    const codex = await openSeeded(page, 'all');
    await expect(codex.locator('.gw-cx-item[data-known="true"]')).toHaveCount(5);
    await codex.locator('.gw-cx-item').nth(4).tap();
    await expect(codex.locator('.gw-cx-page')).toContainText('Bell-Eater');
    await shot(page, 'w4-codex/e2e-phone-dead');
    for (const s of ['skills', 'things', 'yard', 'records']) {
      await codex.locator(`.gw-cx-tab[data-section="${s}"]`).tap();
      await expect(codex).toHaveAttribute('data-section', s);
      await shot(page, `w4-codex/e2e-phone-${s}`);
    }
    await codex.locator('[data-action="back"]').tap();
    await expect(screen(page, 'title')).toBeAttached();
  });
});

/** The bestiary's depth and the yard's pages, read at the three sizes the game is played at. */
for (const vp of [
  { name: 'desktop', width: 1366, height: 768 },
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
]) {
  test.describe(`the codex at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('each of the dead says its blows, its time and its marks; the yard explains the rest', async ({
      page,
    }) => {
      await boot(page, DEV_URL);
      const codex = await openSeeded(page, 'all');
      const pageEl = codex.locator('.gw-cx-page');
      const dir = `w7-codex/${vp.name}`;
      // All five pages are in reach at every size.
      for (const s of ['dead', 'skills', 'things', 'yard', 'records']) {
        await expect(codex.locator(`.gw-cx-tab[data-section="${s}"]`)).toBeInViewport({
          ratio: 0.9,
        });
      }
      for (const [i, key] of [
        'shambler',
        'wraith',
        'brute',
        'grave-knight',
        'bell-eater',
      ].entries()) {
        await codex.locator(`.gw-cx-item[data-key="dead:${key}"]`).click();
        await expect(pageEl).toContainText('When it comes');
        await expect(pageEl.locator('.gw-cx-blow').first()).toBeVisible();
        await expect(pageEl.locator('.gw-cx-mark').first()).toBeAttached();
        if (i === 1 || i === 3) await shot(page, `${dir}/dead-${key}`);
      }
      await expect(pageEl).toContainText('At dawn');

      await codex.locator('.gw-cx-tab[data-section="yard"]').click();
      await expect(codex).toHaveAttribute('data-section', 'yard');
      for (const key of [
        'state:pinned',
        'signs:ground',
        'hazard:earth',
        'place:font',
        'mode:daily',
      ]) {
        await codex.locator(`.gw-cx-item[data-key="${key}"]`).click();
        await expect(pageEl).not.toContainText('undefined');
        await expect(pageEl).not.toContainText('NaN');
        await shot(page, `${dir}/yard-${key.replace(':', '-')}`);
      }
      await expect(pageEl).toContainText('The fonts will not heal you tonight.');
    });
  });
}

test('a pad turns pages with the bumpers and B goes back', async ({ page }) => {
  // A stand-in pad: the game polls navigator.getGamepads each frame.
  await page.addInitScript(() => {
    const held = new Set<number>();
    (window as unknown as { __pad: Set<number> }).__pad = held;
    const pad = {
      id: 'test pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      get buttons() {
        return Array.from({ length: 17 }, (_, i) => ({
          pressed: held.has(i),
          touched: held.has(i),
          value: held.has(i) ? 1 : 0,
        }));
      },
    };
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  // Held and released across frames, like tap(): the game reads the pad once a frame, so a
  // wall-clock hold can fall between frames on a loaded machine.
  const press = async (b: number) => {
    await page.evaluate((n) => (window as unknown as { __pad: Set<number> }).__pad.add(n), b);
    await frames(page);
    await frames(page);
    await page.evaluate((n) => (window as unknown as { __pad: Set<number> }).__pad.delete(n), b);
    await frames(page);
    await frames(page);
  };
  await boot(page, DEV_URL);
  const codex = await openSeeded(page, 'some');
  await press(5);
  await expect(codex).toHaveAttribute('data-section', 'skills');
  await press(5);
  await expect(codex).toHaveAttribute('data-section', 'things');
  await press(4);
  await expect(codex).toHaveAttribute('data-section', 'skills');
  // The d-pad walks the entries.
  const first = await codex.locator('.gw-cx-item[aria-current="true"]').getAttribute('data-key');
  await press(13);
  await expect(codex.locator('.gw-cx-item[aria-current="true"]')).not.toHaveAttribute(
    'data-key',
    first ?? '',
  );
  await press(1);
  await expect(screen(page, 'title')).toBeAttached();
});
