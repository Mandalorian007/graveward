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
 * From the title: "Begin the night", then the class choice (the Warden unless `who` is given).
 * The night is open when this returns.
 */
export async function beginNight(page: Page, who: 'warden' | 'lamplighter' = 'warden') {
  await button(page, 'Begin the night').click();
  const choice = await armed(page, 'class');
  await choice.locator(`[data-class="${who}"]`).click();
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

/** Save a PNG of the page to docs/design/screens/local/<name>.png once it has settled. */
export async function shot(page: Page, name: string): Promise<string> {
  const path = join(SCREENS_DIR, `${name}.png`);
  mkdirSync(dirname(path), { recursive: true });
  await frames(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path });
  return path;
}
