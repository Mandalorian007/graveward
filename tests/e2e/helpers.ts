/** Shared steps for the specs: boot the game, read the dev handle, press keys, take screenshots. */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { DEV_URL, PREVIEW_URL } from './ports';

export { DEV_URL, PREVIEW_URL };

/** Where screenshots for humans go (git-ignored). */
export const SCREENS_DIR = join(process.cwd(), 'docs', 'design', 'screens', 'local');

/** What `window.__gw` reports (dev server only). Mirrors games/graveward/game/dev.ts. */
export interface GwState {
  scene: string | null;
  seed: number | null;
  time: number;
  level: number;
  kills: number;
  hp: number;
  pending: string | null;
  levelUps: number;
  reliquaries: number;
  rites: number;
  chains: number;
  elites: number;
  boss: number;
  death: string | null;
  heroClass: string;
  startSkill: string;
  paused: boolean;
}

/** Open the game and wait until boot has finished (the title or a dev route is up). */
export async function boot(page: Page, url: string = PREVIEW_URL): Promise<void> {
  await page.goto(url);
  await expect(page.locator('#app[data-ready="true"]')).toBeAttached();
}

/** The dev handle's state, read once (dev server only). */
export function gw(page: Page): Promise<GwState> {
  return page.evaluate(() => (window as unknown as { __gw: { state(): GwState } }).__gw.state());
}

/** Two animation frames: the game polls input and paints once a frame. */
export function frames(page: Page): Promise<unknown> {
  return page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
}

/**
 * Press a game key the way a hand does: held across at least two frames. A zero-length press
 * can fall between frames on a loaded machine.
 */
export async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await frames(page);
  await page.keyboard.up(key);
  await frames(page);
}

/** A full-frame scene root by name: title, night, pause, end. */
export const screen = (page: Page, name: string): Locator =>
  page.locator(`#app[data-scene="${name}"]`);

/**
 * An open panel by its kind (`data-panel`): title, pause, settings, end, level-up, reliquary,
 * rite, dawn. The panels are the HUD lane's (games/graveward/ui).
 */
export const panel = (page: Page, kind: string): Locator => page.locator(`[data-panel="${kind}"]`);

/**
 * Wait until a panel takes keys and taps. A panel ignores both for a moment after it opens
 * (`data-arming`), so a key still held from the game cannot pick blind.
 */
export async function armed(page: Page, kind: string): Promise<Locator> {
  const p = page.locator(`[data-panel="${kind}"]:not([data-arming])`);
  await expect(p).toBeVisible();
  return p;
}

/** A button by the words on it. */
export const button = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('button', { name });

/**
 * From the title: "Begin the night", then the class choice (the Warden unless `who` is given),
 * then the choice's own "Begin the night".
 * The night is open when this returns.
 */
export async function beginNight(
  page: Page,
  who: 'warden' | 'lamplighter' | 'ossuarist' = 'warden',
) {
  await button(page, 'Begin the night').click();
  const choice = await armed(page, 'class');
  // A card only selects; the gold button begins.
  await choice.locator(`[data-class="${who}"]`).click();
  await choice.locator('[data-action="begin"]').click();
  await expect(screen(page, 'night')).toBeAttached();
}

/** Dev server: answer every choice from now on as the rules bot would, without the panels. */
export function autoPick(page: Page): Promise<void> {
  return page.evaluate(() => {
    const g = (window as unknown as { __gw: { botPick(): unknown; choose(c: unknown): boolean } })
      .__gw;
    setInterval(() => {
      const c = g.botPick();
      if (c) g.choose(c);
    }, 30);
  });
}

/**
 * Dev server: open the pause menu over a night that is still choosing for itself (`autoPick`).
 *
 * A pause key is no good there. While a choice panel is up the game reads no keys (the engine
 * blocks input under a modal, and a key held through the block stays dead until it lifts), so a
 * level-up landing between "no choice is open" and the key going down swallows the key. That
 * window is real and, on a loaded machine, wide. This waits, frame by frame, for a moment with
 * no panel up and opens the pause in that same turn of the page's script, so no choice can land
 * in between. The pause keys themselves are tested on a night where no panel can open (`bot=1`).
 */
export async function pauseFreeNight(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const g = (
          window as unknown as {
            __gw: { ctx: { ui: { stack: { hasModal: boolean } } }; pause(): void };
          }
        ).__gw;
        const tryNow = () => {
          if (g.ctx.ui.stack.hasModal) {
            requestAnimationFrame(tryNow);
            return;
          }
          g.pause();
          done();
        };
        tryNow();
      }),
  );
}

/** Save a PNG of the page to docs/design/screens/local/<name>.png once it has settled. */
export async function shot(page: Page, name: string): Promise<string> {
  const path = join(SCREENS_DIR, `${name}.png`);
  mkdirSync(dirname(path), { recursive: true });
  await frames(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path });
  return path;
}
