/**
 * The end of a night: the HUD lane's end panel (what happened, the night's numbers, the build,
 * the chains it found, "Another night" or the title) over the empty yard. The buttons come back
 * through `configureUi({ onEnd })`, which the shell wires to the flow.
 * The panel says what ended the night itself (`endCopy`); the shell passes what only it knows:
 * that the night was given up, and which bests it beat.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { Sound } from '../audio';
import type { GwCtx } from '../game/ctx';
import type { EndInfo } from '../game/flow';
import { remembranceLine } from '../rules/ossuary';
import { openChoice } from '../ui';
import { createBackdrop } from './backdrop';

export interface EndOptions {
  info: EndInfo;
  sound: Sound;
}

export function createEndScene(ctx: GwCtx, opts: EndOptions): Scene<unknown, Frame, Camera> {
  const { info } = opts;
  // A night that was won ends in daylight, with the Warden still standing in it.
  const backdrop = createBackdrop(ctx, 2.4, info.result.won, info.result.won);
  let close: (() => void) | null = null;

  return {
    name: 'end',
    enter() {
      backdrop.enter();
      opts.sound.setMood(info.result.won ? 'dawn' : 'silent');
      // The end panel has no choice to make: its buttons go to `configureUi`'s `onEnd`.
      close = openChoice(ctx, { kind: 'ended', result: info.result }, () => {}, {
        gaveUp: info.gaveUp,
        newBests: info.newBests,
        note: remembranceLine(info.remembrance.earned, info.remembrance.total),
      });
      // One quiet line when the night wrote something new in the codex.
      if (info.codexNew > 0) {
        const sheet = ctx.ui.layers.panels.querySelector('.gw-panel[data-panel="end"] .gw-sheet');
        const doc = ctx.ui.layers.panels.ownerDocument;
        if (sheet) {
          const line = doc.createElement('p');
          line.className = 'gw-hint gw-codex-new';
          line.dataset.codexNew = String(info.codexNew);
          line.textContent = `${info.codexNew} new in the codex`;
          sheet.insertBefore(line, sheet.querySelector('.gw-stats'));
        }
      }
    },
    exit() {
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
