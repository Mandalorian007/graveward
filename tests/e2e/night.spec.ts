/**
 * A night from start to end on the dev server, against the real rules: the bot walks, the
 * choices open their panels, the keyboard answers them, and the night ends on a screen that
 * says how.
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
  pauseFreeNight,
  screen,
  shot,
  tap,
} from './helpers';

const night = (q: string) => `${DEV_URL}?scene=night&${q}`;
const pending = (page: Parameters<typeof gw>[0]) => async () => (await gw(page)).pending;

test('a seeded night: a rite, a level-up by keyboard, chains, an elite, and an end that says why', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await boot(page, night('seed=1&bot=walk&speed=32'));
  await expect(screen(page, 'night')).toBeAttached();
  expect((await gw(page)).seed).toBe(1);

  // The night opens on the rite, and the run waits for it.
  await armed(page, 'rite');
  const t0 = (await gw(page)).time;
  await page.waitForTimeout(250);
  expect((await gw(page)).time).toBe(t0);
  await shot(page, 'shell/rite-1280');
  await tap(page, 'Digit1');
  await expect(panel(page, 'rite')).toHaveCount(0);

  // The first level-up, answered with a number key.
  await armed(page, 'level-up');
  expect((await gw(page)).levelUps).toBe(1);
  await shot(page, 'shell/level-up-1280');
  await tap(page, 'Digit1');
  // The next level can be a second or two of play behind this one, so ask the level, not the panel.
  await expect.poll(async () => (await gw(page)).level).toBeGreaterThanOrEqual(2);

  // The rest of the night's choices go to the rules bot.
  await autoPick(page);
  await expect.poll(async () => (await gw(page)).chains, { timeout: 60_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await gw(page)).elites, { timeout: 150_000 }).toBeGreaterThan(0);
  await shot(page, 'shell/night-1280');

  await expect(screen(page, 'end')).toBeAttached({ timeout: 150_000 });
  const s = await gw(page);
  // The dusk rite, and the midnight one if the night reached 5:00.
  expect(s.rites).toBeGreaterThanOrEqual(1);
  expect(s.rites).toBeLessThanOrEqual(2);
  expect(s.levelUps).toBeGreaterThan(1);
  const end = await armed(page, 'end');
  // The end says how the night went: the dawn, or what killed you.
  if (s.death) {
    await expect(end).toContainText('You fell');
    await expect(end).toContainText(s.death.replace(/^(A|An|The) /, ''));
  } else {
    await expect(end).toContainText('You saw the dawn');
  }
  await expect(button(page, /^(Another night|Again as)/)).toBeFocused();
  await shot(page, 'shell/end-1280');

  // Esc goes to the title.
  await tap(page, 'Escape');
  await expect(screen(page, 'title')).toBeAttached();
  await expect(panel(page, 'title')).toContainText('Best night');
});

test('around midnight a second rite is offered, from the ones you did not take', async ({
  page,
}) => {
  test.setTimeout(240_000);
  // Seed 4: the rules bot lives to dawn on it, so it sees 7:00 (seed 3 falls near 6:15).
  await boot(page, night('seed=4&bot=walk&speed=32'));
  const dusk = await armed(page, 'rite');
  await expect(dusk).toHaveAttribute('data-dusk', '');
  const first = await dusk.locator('[data-rite]').first().getAttribute('data-rite');
  await tap(page, 'Digit1');
  await expect(panel(page, 'rite')).toHaveCount(0);

  // Every other choice goes to the rules bot; the next rite panel is left for the test.
  await page.evaluate(() => {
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
      if (g.state().pending === 'rite') return;
      const c = g.botPick();
      if (c) g.choose(c);
    }, 30);
  });

  // Seven minutes of night at 32x, plus every level-up: well past the default wait.
  const mid = page.locator('[data-panel="rite"]:not([data-arming])');
  await expect(mid).toBeVisible({ timeout: 150_000 });
  await expect(mid).toHaveAttribute('data-midnight', '');
  await expect(mid).toContainText('Midnight rite');
  const s = await gw(page);
  expect(s.time).toBeGreaterThanOrEqual(419);
  expect(s.time).toBeLessThan(485);
  // The rite already taken is not offered again.
  const offered = await mid
    .locator('[data-rite]')
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.rite));
  expect(offered.length).toBeGreaterThan(0);
  expect(offered).not.toContain(first);
  // The night waits for the choice.
  const t0 = s.time;
  await page.waitForTimeout(250);
  expect((await gw(page)).time).toBe(t0);
  await shot(page, 'w4-unions/midnight-rite-1280');
  await tap(page, 'Digit1');
  await expect(panel(page, 'rite')).toHaveCount(0);
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(t0);
  expect((await gw(page)).rites).toBe(2);
});

test('standing still gets you killed, and the end names what did it', async ({ page }) => {
  test.setTimeout(90_000);
  await boot(page, night('seed=3&speed=16'));
  await autoPick(page);
  await expect(screen(page, 'end')).toBeAttached({ timeout: 80_000 });
  const s = await gw(page);
  expect(s.death).toBeTruthy();
  const end = await armed(page, 'end');
  await expect(end).toContainText('You fell');
  await expect(end).toContainText((s.death ?? '').replace(/^(A|An|The) /, ''));
  // Enter on "Again as the <class>" starts one.
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
  await expect.poll(async () => (await gw(page)).death).toBe(null);
  expect((await gw(page)).seed).not.toBe(3);
});

test('reroll and banish answer R and B, and each spends one', async ({ page }) => {
  test.setTimeout(60_000);
  await boot(page, night('seed=1&bot=walk&speed=16'));
  await armed(page, 'rite');
  await tap(page, 'Digit1');
  let cards = await armed(page, 'level-up');
  const reroll = button(page, /^Reroll/);
  const banish = button(page, /^Banish/);
  await expect(reroll).toContainText('2 left');
  await expect(banish).toContainText('1 left');

  await tap(page, 'KeyR');
  await expect(reroll).toContainText('1 left');
  cards = await armed(page, 'level-up');
  expect((await gw(page)).pending).toBe('level-up');

  // B arms the banish, a number picks the card to lose, and the choice is dealt again.
  await tap(page, 'KeyB');
  await expect(banish).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'shell/banish-1280');
  const gone = await cards.locator('[data-card-id]:not([data-nobanish])').first();
  const goneId = await gone.getAttribute('data-card-id');
  const index = await gone.evaluate((el) =>
    Array.from(el.parentElement?.children ?? []).indexOf(el),
  );
  await tap(page, `Digit${index + 1}`);
  await expect(banish).toContainText('0 left');
  cards = await armed(page, 'level-up');
  await expect(cards.locator(`[data-card-id="${goneId}"]`)).toHaveCount(0);
  // One level-up, however many times it was dealt.
  expect((await gw(page)).levelUps).toBe(1);

  await tap(page, 'Digit1');
  await expect.poll(async () => (await gw(page)).level).toBeGreaterThanOrEqual(2);
});

test('Esc pauses the night and Esc resumes it, without opening the menu again', async ({
  page,
}) => {
  await boot(page, night('seed=3&bot=1'));
  await expect(screen(page, 'night')).toBeAttached();
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(0.2);
  await tap(page, 'Escape');
  await armed(page, 'pause');
  await expect(page.locator('#app')).toHaveAttribute('data-paused', 'true');
  await expect(button(page, 'Resume')).toBeFocused();
  const t0 = (await gw(page)).time;
  await page.waitForTimeout(300);
  expect((await gw(page)).time).toBe(t0);
  await shot(page, 'shell/pause-1280');

  await tap(page, 'Escape');
  await expect(panel(page, 'pause')).toHaveCount(0);
  for (let i = 0; i < 6; i++) await frames(page);
  await expect(panel(page, 'pause')).toHaveCount(0);
  expect((await gw(page)).paused).toBe(false);
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(t0);

  // P works the same way.
  await tap(page, 'KeyP');
  await armed(page, 'pause');
  await tap(page, 'KeyP');
  await expect(panel(page, 'pause')).toHaveCount(0);
  expect((await gw(page)).paused).toBe(false);
});

test('settings open over the pause menu, and Esc closes only settings', async ({ page }) => {
  await boot(page, night('seed=3&bot=1'));
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(0.2);
  await tap(page, 'Escape');
  await armed(page, 'pause');
  await button(page, 'Settings').click();
  await armed(page, 'settings');
  await page.locator('#gw-set-shake').fill('0');
  await expect(page.locator('.tc-overlay')).toHaveAttribute('data-screen-shake', 'off');
  await tap(page, 'Escape');
  await expect(panel(page, 'settings')).toHaveCount(0);
  await expect(panel(page, 'pause')).toBeVisible();
  expect((await gw(page)).paused).toBe(true);
  await button(page, 'Resume').click();
  await expect(panel(page, 'pause')).toHaveCount(0);
});

test('the HUD pause button is for fingers: a desktop does not show it', async ({ page }) => {
  await boot(page, night('seed=3&bot=1'));
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(0.2);
  await expect(page.locator('.gw-pause')).toBeHidden();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('the HUD pause button opens the pause menu', async ({ page }) => {
    await boot(page, night('seed=3&bot=1'));
    await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(0.2);
    await button(page, 'Pause').click();
    await armed(page, 'pause');
    expect((await gw(page)).paused).toBe(true);
  });
});

test('giving up from the pause menu asks once, then ends the night', async ({ page }) => {
  await boot(page, night('seed=5&bot=1'));
  await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(0.2);
  await tap(page, 'Escape');
  await armed(page, 'pause');
  const giveUp = page.locator('[data-panel="pause"] [data-action="give-up"]');
  await giveUp.click();
  await expect(giveUp).toContainText('Press again');
  expect((await gw(page)).scene).toBe('night');
  await giveUp.click();
  await expect(screen(page, 'end')).toBeAttached();
  await expect(page.locator('#app')).not.toHaveAttribute('data-paused', 'true');
  await expect(panel(page, 'end')).toContainText('You gave up the night');
  await armed(page, 'end');
  await tap(page, 'Enter');
  await expect(screen(page, 'night')).toBeAttached();
});

test('the night, a choice, pause and the end fit a phone held sideways', async ({ page }) => {
  // Four panels and five captures: 23 s measured on a loaded machine, near the 30 s default.
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 667, height: 375 });
  await boot(page, night('seed=1&bot=walk&speed=2'));
  const rite = await armed(page, 'rite');
  for (const b of await rite.getByRole('button').all()) {
    await expect(b).toBeInViewport({ ratio: 1 });
  }
  await shot(page, 'shell/rite-667');
  await tap(page, 'Digit1');
  const cards = await armed(page, 'level-up');
  for (const b of await cards.getByRole('button').all()) {
    await expect(b).toBeInViewport({ ratio: 1 });
  }
  await shot(page, 'shell/level-up-667');
  await tap(page, 'Digit1');
  await autoPick(page);
  await expect.poll(pending(page)).toBe(null);
  await shot(page, 'shell/night-667');
  // The night still levels and chooses on its own here, so a pause key could land on a choice
  // panel (which reads no keys). Open the pause at a moment with no panel up; the keys are
  // tested where no panel can open.
  await pauseFreeNight(page);
  await armed(page, 'pause');
  await expect(button(page, 'Resume')).toBeInViewport({ ratio: 1 });
  await shot(page, 'shell/pause-667');
  const giveUp = page.locator('[data-panel="pause"] [data-action="give-up"]');
  await expect(giveUp).toBeInViewport({ ratio: 1 });
  await giveUp.click();
  await giveUp.click();
  await armed(page, 'end');
  await expect(button(page, /^(Another night|Again as)/)).toBeInViewport({ ratio: 1 });
  await shot(page, 'shell/end-667');
});
