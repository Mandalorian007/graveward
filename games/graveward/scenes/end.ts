/**
 * The end of a night: the report (why it ended, the night as a chart, what the build did, the
 * records it beat, "Another night" or the title) over the empty yard. The buttons go back
 * through `configureUi({ onEnd })`, which the shell wires to the flow.
 * The report reads the night's `RunResult`; the shell passes what only it knows: that the night
 * was given up, which records it beat, and the records as they stood before.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { Sound } from '../audio';
import type { GwCtx } from '../game/ctx';
import type { EndInfo } from '../game/flow';
import { remembranceLine } from '../rules/ossuary';
import { type PanelCtx, showPanel } from '../ui';
import { endCopy } from '../ui/copy';
import { reportPanel } from '../ui/report-view';
import { play, shared } from '../ui/shared';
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
      const onEnd = shared(ctx).config.onEnd;
      // One answer per report: a double tap must not start two nights.
      let done = false;
      const answer = (action: 'again' | 'title') => {
        if (done || !onEnd) return;
        done = true;
        if (action === 'again') play(ctx, 'pick');
        onEnd(action);
      };
      const pctx = ctx as unknown as PanelCtx;
      const view = reportPanel(pctx.ui.layers.panels.ownerDocument, {
        result: info.result,
        gaveUp: info.gaveUp,
        newBests: info.newBests,
        prev: info.prev,
        // What the night carried out: remembrance for the Ossuary, then what the codex gained.
        notes: [
          {
            text: remembranceLine(info.remembrance.earned, info.remembrance.total),
            key: 'remembrance',
          },
          ...(info.codexNew > 0
            ? [
                {
                  text: `${info.codexNew} new in the codex`,
                  key: 'codex-new',
                  value: String(info.codexNew),
                },
              ]
            : []),
        ],
        onAgain: onEnd ? () => answer('again') : undefined,
        onTitle: onEnd ? () => answer('title') : undefined,
      });
      close = showPanel(pctx, view, {
        label: endCopy(info.result, info.gaveUp).banner,
        armMs: 900,
      });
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
