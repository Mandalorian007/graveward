/**
 * The pause menu: a transparent scene (the night stays drawn, frozen, underneath) that opens a
 * panel with Resume, Settings and Give up. Esc, P or Start close it again, as Resume does; the
 * press that opened it has to be let go first. Give up asks once before it ends the night.
 *
 * Named `pause` (game/pause-audio.ts holds the night's sounds still while it is on the stack).
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { h, type PanelHandle } from '@thunderclap-engine/engine/ui';
import type { GwCtx } from '../game/ctx';
import { action, openPanel } from '../game/panels';
import { PAUSE_SCENE } from '../game/pause-audio';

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
  onSettings(): void;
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
  let menu: PanelHandle | null = null;
  let asking: PanelHandle | null = null;
  let closing = false;
  let armed = false;

  // P closes the menu too (a fresh press; Esc is the panel's own).
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'KeyP' && !e.repeat && ctx.ui.stack.top === menu) {
      e.preventDefault();
      finish();
    }
  };

  const done = () => {
    document.removeEventListener('keydown', onKey);
    if (asking?.open) asking.close();
    if (menu?.open) menu.close();
    opts.onClosed();
  };

  const finish = () => {
    if (closing) return;
    closing = true;
    done();
    if (ctx.stack.top === scene) ctx.stack.pop();
  };

  const askGiveUp = () => {
    if (asking?.open) return;
    const stay = action('Keep going', 'keep-going', () => asking?.close(), true);
    const leave = action('Give up', 'give-up-yes', () => {
      finish();
      opts.onGiveUp();
    });
    asking = openPanel(ctx, {
      title: 'Give up the night?',
      content: h(
        'div',
        null,
        h('p', { class: 'gw-end-why' }, 'The night ends here. It still counts towards your bests.'),
        h('div', { class: 'gw-row' }, leave, stay),
      ),
      className: 'gw-confirm-panel',
      initialFocus: stay,
      arrowNav: 'both',
    });
  };

  const scene: PauseScene = {
    name: PAUSE_SCENE,
    transparent: true,
    finish,
    enter() {
      armed = false;
      document.addEventListener('keydown', onKey);
      const resume = action('Resume', 'resume', finish, true);
      menu = openPanel(ctx, {
        title: 'Paused',
        content: h(
          'div',
          { class: 'gw-menu' },
          resume,
          action('Settings', 'settings', () => opts.onSettings()),
          action('Give up the night', 'give-up', askGiveUp),
        ),
        className: 'gw-pause-panel',
        initialFocus: resume,
        // Esc or a click outside resumes.
        onClose: finish,
      });
    },
    update() {
      if (closing) return;
      // Start on a pad closes the menu it opened, once the press that opened it is let go.
      if (!startHeld()) armed = true;
      else if (armed && ctx.ui.stack.top === menu) finish();
    },
    exit() {
      // The flow cleared the stack under the menu: take the panels down with the scene.
      if (!closing) {
        closing = true;
        done();
      }
    },
  };
  return scene;
}
