/**
 * The title: the graveyard with the Warden alone in it, under a slow drifting camera, with the HUD lane's title panel
 * over it (the name, one line of what the game is, two buttons, the best night once there is
 * one, the build's version).
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { Sound } from '../audio';
import type { GwCtx } from '../game/ctx';
import { warmPaint } from '../game/paintwarm';
import type { BestNight } from '../game/save';
import { configureUi, showPanel, type TitleOptions as TitlePanelOptions, titlePanel } from '../ui';
import { createBackdrop } from './backdrop';

export interface TitleOptions {
  best: BestNight;
  version: string;
  sound: Sound;
  onBegin(): void;
  onSettings(): void;
  /** The Ossuary's door (omit to hide it: before the first night there is nothing to spend). */
  ossuary?: { remembrance: number; onOpen(): void };
  /** Opens the codex (the button is only there when this is given). */
  onCodex?(): void;
  /** The daily night's door, with its note (the streak). */
  daily?: { note: string; onOpen(): void };
  /** Opens the practice yard's setup. */
  onPractice?(): void;
}

/** The save's bests as the title panel shows them, or null before the first night. */
export function bestForTitle(best: BestNight): TitlePanelOptions['best'] {
  if (best.nights <= 0) return null;
  return { time: best.longestTime, level: best.highestLevel, won: best.dawns > 0 };
}

/** How long the title stands before the paint warm-up runs behind it (ms). */
const PAINT_WARM_MS = 1200;

export function createTitleScene(ctx: GwCtx, opts: TitleOptions): Scene<unknown, Frame, Camera> {
  const backdrop = createBackdrop(ctx, 0.6, true);
  let close: (() => void) | null = null;
  let warm = 0;

  return {
    name: 'title',
    enter() {
      backdrop.enter();
      opts.sound.setMood('title');
      // The first-night prompts are for someone who has not finished a couple of nights.
      configureUi(ctx, { teach: opts.best.nights < 2 });
      close = showPanel(
        ctx,
        titlePanel({
          onBegin: () => opts.onBegin(),
          onSettings: () => opts.onSettings(),
          onCodex: opts.onCodex ? () => opts.onCodex?.() : undefined,
          version: `v${opts.version}`,
          best: bestForTitle(opts.best),
          ossuary: opts.ossuary,
          daily: opts.daily,
          onPractice: opts.onPractice ? () => opts.onPractice?.() : undefined,
        }),
        // The page's first sound should be the player's own click, not the menu arriving.
        { label: 'Graveward', sound: false },
      );
      // Paint every HUD and panel look once while the title stands still (game/paintwarm.ts).
      // Left to the dusk screen, its long frame landed on the click that begins the night.
      warm = window.setTimeout(() => warmPaint(document), PAINT_WARM_MS);
    },
    exit() {
      window.clearTimeout(warm);
      close?.();
      close = null;
      backdrop.dispose();
    },
    update(dt) {
      backdrop.update(dt);
    },
    render(frame, camera, alpha) {
      backdrop.render(frame, camera, alpha);
    },
  };
}
