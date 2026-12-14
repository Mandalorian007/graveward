/**
 * The pause menu: a transparent scene (the night stays drawn, frozen, underneath) that opens the
 * HUD lane's pause panel: Resume, Settings, Give up, with the build and the four marks spelled
 * out. Esc, P or Start close it again, as Resume does; the press that opened it has to be let go
 * first. Give up asks once more (the same button, pressed twice) before it ends the night.
 *
 * Named `pause` (game/pause-audio.ts holds the night's sounds still while it is on the stack).
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import { PAUSE_SCENE } from '../game/pause-audio';
import type { RunHud } from '../rules/types';
import { pausePanel, showPanel } from '../ui';

/** The pad's Start button (standard mapping). */
const PAD_START = 9;

/** Start held on any pad. Read directly: the engine's input is blocked under a modal panel. */
function startHeld(): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    if (pads[i]?.buttons[PAD_START]?.pressed) return true;
  }
  return false;
}

export interface PauseOptions {
  /** The night's HUD model as it stands: the panel names the build from it. */
  hud: RunHud | null;
  onSettings(): void;
  /** Opens the codex over the menu (the button is only there when this is given). */
  onCodex?(): void;
  /** The player confirmed giving the night up. The menu has already closed. */
  onGiveUp(): void;
  /** The menu closed (any way, including the flow clearing the stack under it). */
  onClosed(): void;
}

export interface PauseScene extends Scene<unknown, Frame, Camera> {
  /** Close the menu and leave the scene (safe to call more than once). */
  finish(): void;
}

export function createPauseScene(ctx: GwCtx, opts: PauseOptions): PauseScene {
  let element: HTMLElement | null = null;
  let closePanel: (() => void) | null = null;
  let closing = false;
  let armed = false;

  const done = () => {
    closePanel?.();
    closePanel = null;
    opts.onClosed();
  };

  const finish = () => {
    if (closing) return;
    closing = true;
    done();
    if (ctx.stack.top === scene) ctx.stack.pop();
  };

  /** The menu is the top panel (Settings is not open over it). */
  const onTop = (): boolean => {
    const top = ctx.ui.stack.top;
    return !!top && !!element && top.element.contains(element);
  };

  const scene: PauseScene = {
    name: PAUSE_SCENE,
    transparent: true,
    finish,
    enter() {
      armed = false;
      const view = pausePanel({
        hud: opts.hud,
        onResume: finish,
        onSettings: () => opts.onSettings(),
        onCodex: opts.onCodex ? () => opts.onCodex?.() : undefined,
        onGiveUp: () => {
          finish();
          opts.onGiveUp();
        },
      });
      element = view.element;
      closePanel = showPanel(ctx, view, { label: 'Paused' });
    },
    update() {
      if (closing) return;
      // Start on a pad closes the menu it opened, once the press that opened it is let go.
      if (!startHeld()) armed = true;
      else if (armed && onTop()) finish();
    },
    exit() {
      // The flow cleared the stack under the menu: take the panel down with the scene.
      if (!closing) {
        closing = true;
        done();
      }
    },
  };
  return scene;
}
