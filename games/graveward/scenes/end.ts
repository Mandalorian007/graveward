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
import { CLASSES } from '../content/classes';
import type { GwCtx } from '../game/ctx';
import type { EndInfo } from '../game/flow';
import { remembranceLine } from '../rules/ossuary';
import type { ClassId } from '../rules/types';
import { type PanelCtx, showPanel } from '../ui';
import { endCopy } from '../ui/copy';
import { type ReportNote, reportPanel } from '../ui/report-view';
import { play, shared } from '../ui/shared';
import { createBackdrop } from './backdrop';

export interface EndOptions {
  info: EndInfo;
  sound: Sound;
  /** Who walked the night: the one left standing in the dawn. */
  heroClass?: ClassId;
}

export function createEndScene(ctx: GwCtx, opts: EndOptions): Scene<unknown, Frame, Camera> {
  const { info } = opts;
  // A night that was won ends in daylight, with whoever walked it still standing in it.
  const backdrop = createBackdrop(ctx, 2.4, info.result.won, info.result.won);
  backdrop.showClass(opts.heroClass ?? 'warden', false);
  let close: (() => void) | null = null;

  return {
    name: 'end',
    enter() {
      backdrop.enter();
      opts.sound.setMood(info.result.won ? 'dawn' : 'silent');
      const onEnd = shared(ctx).config.onEnd;
      // One answer per report: a double tap must not start two nights.
      let done = false;
      const answer = (action: 'again' | 'title' | 'classes') => {
        if (done || !onEnd) return;
        done = true;
        if (action !== 'title') play(ctx, 'pick');
        onEnd(action);
      };
      const pctx = ctx as unknown as PanelCtx;
      const view = reportPanel(pctx.ui.layers.panels.ownerDocument, {
        result: info.result,
        gaveUp: info.gaveUp,
        newBests: info.newBests,
        prev: info.prev,
        // What the night carried out: remembrance for the Ossuary, then what the codex gained.
        // What the night carried out (remembrance, the codex), or in a mode what it kept.
        notes: endNotes(info),
        againLabel:
          info.mode === 'practice'
            ? 'Practice again'
            : info.mode === 'daily'
              ? 'Try again'
              : `Again as ${CLASSES[opts.heroClass ?? 'warden'].name.replace(/^The /, 'the ')}`,
        onAgain: onEnd ? () => answer('again') : undefined,
        // A plain night can go back through the class choice; a yard or a daily keeps its own.
        onClasses: onEnd && !info.mode ? () => answer('classes') : undefined,
        onTitle: onEnd ? () => answer('title') : undefined,
      });
      if (info.mode) view.element.dataset.mode = info.mode;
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

const mmss = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * The quiet lines under the report's tiles. A plain night: remembrance, then the codex. The
 * practice yard: that nothing was kept, and how often you would have fallen. The daily night:
 * remembrance, today's best (gold when it is yours to claim), then the codex.
 */
export function endNotes(info: EndInfo): ReportNote[] {
  const notes: ReportNote[] = [];
  if (info.mode === 'practice') {
    notes.push({
      text: 'Practice: nothing was kept. No remembrance, no codex, no records.',
      key: 'practice',
    });
    const falls = info.result.falls ?? 0;
    if (falls > 0) {
      notes.push({
        text: `You would have fallen ${falls === 1 ? 'once' : `${falls} times`}.`,
        key: 'falls',
        value: String(falls),
      });
    }
    return notes;
  }
  notes.push({
    text: remembranceLine(info.remembrance.earned, info.remembrance.total),
    key: 'remembrance',
  });
  const d = info.mode === 'daily' ? info.daily : undefined;
  if (d) {
    const best = d.best.won ? 'saw the dawn' : `fell at ${mmss(d.best.time)}`;
    const streak = d.streak > 1 ? ` ${d.streak} days in a row.` : '';
    const state = d.beaten ? 'beaten' : d.first ? 'first' : 'stands';
    notes.push({
      text:
        state === 'stands'
          ? `Today's best still stands: ${best}, level ${d.best.level}.${streak}`
          : `Today's best: ${best}, level ${d.best.level}.${streak}`,
      key: 'daily',
      value: state,
      gold: state !== 'stands',
    });
  }
  if (info.codexNew > 0) {
    notes.push({
      text: `${info.codexNew} new in the codex`,
      key: 'codex-new',
      value: String(info.codexNew),
    });
  }
  return notes;
}
