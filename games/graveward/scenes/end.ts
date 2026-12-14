/**
 * The end of a night: what happened in one line, the night's numbers (with "New best" under any
 * that beat the old), the chains it found, then "Another night" or the title. Keyboard: the
 * primary button has focus, arrows walk the two, Enter picks.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { h, type PanelHandle } from '@thunderclap-engine/engine/ui';
import { createSound, type Sound } from '../audio';
import type { GwCtx } from '../game/ctx';
import type { EndInfo } from '../game/flow';
import { action, clock, openPanel } from '../game/panels';
import { createBackdrop } from './backdrop';

export interface EndOptions {
  info: EndInfo;
  onAgain(): void;
  onTitle(): void;
}

/** The panel's heading and the one line under it. */
export function endWords(info: EndInfo): { title: string; why: string } {
  const r = info.result;
  if (info.gaveUp) {
    return { title: 'You left the yard', why: `You gave up the night at ${clock(r.time)}.` };
  }
  if (r.won) {
    return {
      title: 'Dawn',
      why: `You lived through the night and walked out at ${clock(r.time)}.`,
    };
  }
  return {
    title: 'The dead took you',
    why: `The dead overran you at ${clock(r.time)}, before dawn came.`,
  };
}

export function createEndScene(ctx: GwCtx, opts: EndOptions): Scene<unknown, Frame, Camera> {
  const backdrop = createBackdrop(ctx, 2.4);
  let sound: Sound | null = null;
  let panel: PanelHandle | null = null;
  const { info } = opts;

  const stat = (value: string, label: string, best: boolean) =>
    h('div', best ? { 'data-best': '' } : null, h('b', null, value), h('span', null, label));

  return {
    name: 'end',
    enter() {
      backdrop.enter();
      sound = createSound(ctx);
      sound.setMood(info.result.won ? 'dawn' : 'silent');
      const r = info.result;
      const words = endWords(info);
      const nb = new Set(info.newBests);
      const again = action('Another night', 'again', () => opts.onAgain(), true);
      const chains = r.chainsSeen.length;
      panel = openPanel(ctx, {
        title: words.title,
        content: h(
          'div',
          { class: 'gw-end', 'data-won': r.won ? 'true' : 'false' },
          h('p', { class: 'gw-end-why' }, words.why),
          h(
            'div',
            { class: 'gw-end-stats' },
            stat(clock(r.time), 'Survived', nb.has('time')),
            stat(String(r.level), 'Level', nb.has('level')),
            stat(String(r.kills), 'Dead put down', nb.has('kills')),
          ),
          h(
            'p',
            { class: 'gw-note' },
            chains === 0
              ? 'No chains fired this night.'
              : chains === 1
                ? '1 chain fired this night.'
                : `${chains} chains fired this night.`,
          ),
          h(
            'div',
            { class: 'gw-row' },
            again,
            action('Title', 'title', () => opts.onTitle()),
          ),
        ),
        className: 'gw-end-panel',
        dismissible: false,
        initialFocus: again,
        arrowNav: 'both',
      });
    },
    exit() {
      if (panel?.open) panel.close();
      panel = null;
      sound?.dispose();
      sound = null;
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
