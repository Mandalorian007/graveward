/**
 * The end of a night: the HUD lane's end panel (what happened, the night's numbers, the build,
 * the chains it found, "Another night" or the title) over the empty yard. The buttons come back
 * through `configureUi({ onEnd })`, which the shell wires to the flow.
 *
 * The panel does not yet say three things the shell knows, so one line is added under its first
 * line, in the panel's own type (`endNote`): what killed you, that you gave the night up, and
 * which of your bests the night beat. It goes when the panel says them itself.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { Sound } from '../audio';
import type { GwCtx } from '../game/ctx';
import type { EndInfo } from '../game/flow';
import { clock } from '../game/panels';
import { openChoice } from '../ui';
import { createBackdrop } from './backdrop';

export interface EndOptions {
  info: EndInfo;
  sound: Sound;
}

const BEST_WORDS = { time: 'longest night', level: 'highest level', kills: 'most slain' } as const;

/**
 * What the end panel leaves out, as plain sentences. `shown` is the panel's own text, so nothing
 * is said twice.
 */
export function endNote(info: EndInfo, shown = ''): string {
  const r = info.result;
  const parts: string[] = [];
  if (info.gaveUp) parts.push(`You gave up the night at ${clock(r.time)}.`);
  else if (!r.won && r.death && !shown.includes(r.death.text)) {
    parts.push(`Killed by ${lowerFirst(r.death.text)}.`);
  }
  if (info.newBests.length > 0) {
    parts.push(`New best: ${info.newBests.map((b) => BEST_WORDS[b]).join(', ')}.`);
  }
  return parts.join(' ');
}

/** "A Grave Knight's cleave" reads mid-sentence as "a Grave Knight's cleave". */
function lowerFirst(text: string): string {
  return /^(A|An|The) /.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

export function createEndScene(ctx: GwCtx, opts: EndOptions): Scene<unknown, Frame, Camera> {
  const backdrop = createBackdrop(ctx, 2.4);
  let close: (() => void) | null = null;
  const { info } = opts;

  return {
    name: 'end',
    enter() {
      backdrop.enter();
      opts.sound.setMood(info.result.won ? 'dawn' : 'silent');
      // The end panel has no choice to make: its buttons go to `configureUi`'s `onEnd`.
      close = openChoice(ctx, { kind: 'ended', result: info.result }, () => {});
      const panel = ctx.ui.layers.panels.querySelector<HTMLElement>('[data-panel="end"]');
      const lede = panel?.querySelector('.gw-lede');
      const note = endNote(info, panel?.textContent ?? '');
      if (panel && lede && note) {
        const p = document.createElement('p');
        p.className = 'gw-lede';
        p.dataset.shellNote = '';
        p.textContent = note;
        lede.after(p);
      }
      if (panel) panel.dataset.gaveUp = info.gaveUp ? 'true' : 'false';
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
