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

/** A button by its `data-action`. */
export const action = (page: Page, id: string): Locator => page.locator(`[data-action="${id}"]`);

/** The open modal panel with this class (gw-pause-panel, gw-settings-panel, …). */
export const panel = (page: Page, className: string): Locator =>
  page.locator(`.tc-panel.${className}`);

/** Save a PNG of the page to docs/design/screens/local/<name>.png once it has settled. */
export async function shot(page: Page, name: string): Promise<string> {
  const path = join(SCREENS_DIR, `${name}.png`);
  mkdirSync(dirname(path), { recursive: true });
  await frames(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path });
  return path;
}
