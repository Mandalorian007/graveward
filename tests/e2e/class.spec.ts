/**
 * The class choice: after "Begin the night" the player selects who walks it, then begins. The
 * pick starts the night as that class (her body, her starting skill), is kept in the save, and the
 * choice opens on it next time, already selected.
 */
import { expect, test } from './fixtures';
import { armed, boot, button, DEV_URL, gw, panel, screen, shot, tap } from './helpers';

const CANDLE_STARTERS = ['vigil-candles', 'passing-bell', 'censer'];
const BONE_STARTERS = ['pallbearers', 'murder-of-ravens', 'grasping-plot', 'restless-hound'];

test('choosing the Lamplighter starts her night with a Candle skill, and is remembered', async ({
  page,
}) => {
  // Two visits to the choice and a night between them.
  test.setTimeout(90_000);
  await boot(page, `${DEV_URL}?seed=4&bot=walk`);
  await armed(page, 'title');
  await button(page, 'Begin the night').click();
  const choice = await armed(page, 'class');
  // Three classes; a first night opens on the Warden.
  await expect(choice.locator('[data-class]')).toHaveCount(3);
  await expect(choice.locator('[data-class="warden"]')).toBeFocused();
  await expect(choice.locator('[data-class="warden"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(choice.locator('[data-class="lamplighter"]')).toContainText('Lantern');
  await expect(choice.locator('[data-class="lamplighter"]')).toContainText('Life 80');
  // A click only selects: the night does not begin.
  await choice.locator('[data-class="ossuarist"]').click();
  await expect(choice.locator('[data-class="ossuarist"]')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await expect(screen(page, 'title')).toBeAttached();
  // The arrows walk the cards and select; Enter begins as the selected class.
  await tap(page, 'ArrowUp');
  await expect(choice.locator('[data-class="lamplighter"]')).toBeFocused();
  await expect(choice.locator('[data-class="lamplighter"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await tap(page, 'Enter');

  await expect(screen(page, 'night')).toBeAttached();
  const s = await gw(page);
  expect(s.heroClass).toBe('lamplighter');
  expect(CANDLE_STARTERS).toContain(s.startSkill);
  // Her first skill is on the HUD, a Candle skill.
  await armed(page, 'rite');
  await tap(page, 'Digit1');
  await expect(page.locator('.gw-slots [data-school]').first()).toHaveAttribute(
    'data-school',
    'candle',
  );

  // Back to the title: the choice opens on her now, and the title shows her.
  await tap(page, 'Escape');
  await armed(page, 'pause');
  const giveUp = page.locator('[data-panel="pause"] [data-action="give-up"]');
  await giveUp.click();
  await giveUp.click();
  await armed(page, 'end');
  await tap(page, 'Escape');
  await armed(page, 'title');
  await button(page, 'Begin the night').click();
  const again = await armed(page, 'class');
  await expect(again.locator('[data-class="lamplighter"]')).toBeFocused();
  await expect(again.locator('[data-class="lamplighter"]')).toHaveAttribute('aria-pressed', 'true');
  // Escape goes back to the title; a number selects, and the button begins.
  await tap(page, 'Escape');
  await armed(page, 'title');
  await button(page, 'Begin the night').click();
  const third = await armed(page, 'class');
  await tap(page, 'Digit1');
  await expect(third.locator('[data-class="warden"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(screen(page, 'title')).toBeAttached();
  await third.locator('[data-action="begin"]').click();
  await expect(screen(page, 'night')).toBeAttached();
  expect((await gw(page)).heroClass).toBe('warden');
});

for (const [w, h] of [
  [1366, 768],
  [390, 844],
  [667, 375],
] as const) {
  test(`the class choice fits ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await boot(page, DEV_URL);
    await armed(page, 'title');
    await button(page, 'Begin the night').click();
    const choice = await armed(page, 'class');
    for (const id of ['warden', 'lamplighter', 'ossuarist']) {
      await expect(choice.locator(`[data-class="${id}"]`)).toBeInViewport({ ratio: 1 });
    }
    await expect(button(page, 'Back')).toBeInViewport({ ratio: 1 });
    await expect(choice.locator('[data-action="begin"]')).toBeInViewport({ ratio: 1 });
    // Let the camera come to the figure before the picture is kept.
    await page.waitForTimeout(1600);
    await shot(page, `w4-class/e2e-choice-${w}x${h}`);
    await panel(page, 'class').locator('[data-class="lamplighter"]').click();
    await page.waitForTimeout(900);
    await shot(page, `w4-class/e2e-choice-${w}x${h}-lamplighter`);
    await panel(page, 'class').locator('[data-class="ossuarist"]').click();
    await page.waitForTimeout(900);
    await shot(page, `w7-ossuarist/e2e-choice-${w}x${h}-ossuarist`);
  });
}

for (const [w, h] of [
  [360, 800],
  [390, 844],
] as const) {
  test(`every class name sits inside its card at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await boot(page, DEV_URL);
    await armed(page, 'title');
    await button(page, 'Begin the night').click();
    const choice = await armed(page, 'class');
    for (const id of ['warden', 'lamplighter', 'ossuarist']) {
      const card = choice.locator(`[data-class="${id}"]`);
      const over = await card.locator('.gw-title').evaluate((t) => {
        const holder = (t.closest('.gw-card') as HTMLElement).getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        return Math.max(
          r.right - holder.right,
          holder.left - r.left,
          t.scrollWidth - t.clientWidth,
        );
      });
      expect(over, `${id} runs past its card`).toBeLessThanOrEqual(1);
    }
    // The guard (fixtures fail on any entry) catches a name that runs off its card.
    const found = await page.evaluate(() =>
      (window as unknown as { __gwOverflows: () => unknown[] }).__gwOverflows(),
    );
    expect(found).toEqual([]);
  });
}

test('choosing the Ossuarist starts his night with a Bone skill, and his card names Gravekeeper', async ({
  page,
}) => {
  await boot(page, `${DEV_URL}?seed=4&bot=walk`);
  await armed(page, 'title');
  await button(page, 'Begin the night').click();
  const choice = await armed(page, 'class');
  const card = choice.locator('[data-class="ossuarist"]');
  await expect(card).toContainText('Gravekeeper');
  await expect(card).toContainText('Bone school');
  await expect(card).toContainText('Slow');
  await tap(page, 'Digit3');
  await tap(page, 'Enter');

  await expect(screen(page, 'night')).toBeAttached();
  const s = await gw(page);
  expect(s.heroClass).toBe('ossuarist');
  expect(BONE_STARTERS).toContain(s.startSkill);
  await armed(page, 'rite');
  await tap(page, 'Digit1');
  await expect(page.locator('.gw-slots [data-school]').first()).toHaveAttribute(
    'data-school',
    'bone',
  );
});

test('on a phone a tap selects a class and never begins; the gold button begins', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await boot(page, `${DEV_URL}?seed=4&bot=walk`);
  await armed(page, 'title');
  await button(page, 'Begin the night').tap();
  const choice = await armed(page, 'class');
  const oss = choice.locator('[data-class="ossuarist"]');
  await oss.tap();
  await oss.tap();
  await expect(oss).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(600);
  await expect(screen(page, 'title')).toBeAttached();
  // The button sits under the cards, in the thumb's reach.
  const begin = choice.locator('[data-action="begin"]');
  await expect(begin).toBeInViewport({ ratio: 1 });
  const cardsBottom = await choice
    .locator('.gw-class-cards')
    .evaluate((e) => e.getBoundingClientRect().bottom);
  const beginTop = await begin.evaluate((e) => e.getBoundingClientRect().top);
  expect(beginTop).toBeGreaterThanOrEqual(cardsBottom);
  await begin.tap();
  await expect(screen(page, 'night')).toBeAttached();
  expect((await gw(page)).heroClass).toBe('ossuarist');
  await context.close();
});
