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
        note:
          info.mode === 'practice'
            ? 'Practice: nothing was kept. No remembrance, no codex, no records.'
            : remembranceLine(info.remembrance.earned, info.remembrance.total),
      });
      if (info.mode === 'practice' || info.mode === 'daily') modeLines(ctx, info);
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

const mmss = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** The practice yard's and the daily night's lines on the end panel (modes lane, additive). */
function modeLines(ctx: GwCtx, info: EndInfo): void {
  const panel = ctx.ui.layers.panels.querySelector<HTMLElement>('.gw-panel[data-panel="end"]');
  const sheet = panel?.querySelector('.gw-sheet');
  if (!panel || !sheet) return;
  const doc = panel.ownerDocument;
  panel.dataset.mode = info.mode ?? 'night';
  const line = (text: string, gold = false) => {
    const p = doc.createElement('p');
    p.className = 'gw-lede gw-end-mode';
    p.textContent = text;
    if (gold) p.style.color = 'var(--gw-gold)';
    sheet.insertBefore(p, sheet.querySelector('.gw-stats'));
    return p;
  };
  // The primary button repeats the same kind of night: say so.
  const again = sheet.querySelector('.gw-actions .gw-btn[data-primary]');
  const label = again?.firstChild;
  if (info.mode === 'practice') {
    const falls = info.result.falls ?? 0;
    if (falls > 0) line(`You would have fallen ${falls === 1 ? 'once' : `${falls} times`}.`);
    if (label?.nodeType === 3) label.textContent = 'Practice again';
    return;
  }
  const d = info.daily;
  if (!d) return;
  const best = d.best.won ? 'saw the dawn' : `fell at ${mmss(d.best.time)}`;
  const streak = d.streak > 1 ? ` ${d.streak} days in a row.` : '';
  const p = d.beaten
    ? line(`Today's best: ${best}, level ${d.best.level}.${streak}`, true)
    : d.first
      ? line(`Your first daily night today. Today's best: ${best}.${streak}`, true)
      : line(`Today's best still stands: ${best}, level ${d.best.level}.${streak}`);
  p.dataset.daily = d.beaten ? 'beaten' : d.first ? 'first' : 'stands';
  if (label?.nodeType === 3) label.textContent = 'Try again';
}
