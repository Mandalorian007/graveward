/**
 * The title: the empty graveyard under a slow drifting camera, the name, one line of what the
 * game is, and two buttons. The last best night shows under them once there is one.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { h, type PanelHandle } from '@thunderclap-engine/engine/ui';
import { createSound, type Sound } from '../audio';
import type { GwCtx } from '../game/ctx';
import { action, clock, openPanel } from '../game/panels';
import type { BestNight } from '../game/save';
import { createBackdrop } from './backdrop';

export interface TitleOptions {
  best: BestNight;
  version: string;
  onBegin(): void;
  onSettings(): void;
}

/** "Best night: 7:12, level 14, 902 dead", or null before the first night. */
export function bestLine(best: BestNight): string | null {
  if (best.nights <= 0) return null;
  const dawns = best.dawns > 0 ? ` · Dawns seen: ${best.dawns}` : '';
  return `Best night: ${clock(best.longestTime)}, level ${best.highestLevel}, ${best.mostKills} dead${dawns}`;
}

export function createTitleScene(ctx: GwCtx, opts: TitleOptions): Scene<unknown, Frame, Camera> {
  const backdrop = createBackdrop(ctx, 0.6);
  let sound: Sound | null = null;
  let panel: PanelHandle | null = null;
  let stamp: HTMLElement | null = null;

  return {
    name: 'title',
    enter() {
      backdrop.enter();
      sound = createSound(ctx);
      sound.setMood('title');
      const begin = action('Begin the night', 'begin', () => opts.onBegin(), true);
      const best = bestLine(opts.best);
      panel = openPanel(ctx, {
        label: 'Graveward',
        content: h(
          'div',
          { class: 'gw-title' },
          h('h1', { class: 'gw-name' }, 'Graveward'),
          h(
            'p',
            { class: 'gw-tag' },
            'One night in the graveyard. Your skills cast themselves. You only move.',
          ),
          h(
            'div',
            { class: 'gw-menu' },
            begin,
            action('Settings', 'settings', () => opts.onSettings()),
          ),
          best ? h('p', { class: 'gw-note', 'data-best-night': '' }, best) : null,
        ),
        className: 'gw-title-panel',
        modal: false,
        dismissible: false,
        initialFocus: begin,
      });
      stamp = h('div', { class: 'gw-version' }, `v${opts.version}`);
      ctx.ui.root.append(stamp);
    },
    exit() {
      if (panel?.open) panel.close();
      panel = null;
      stamp?.remove();
      stamp = null;
      sound?.dispose();
      sound = null;
      backdrop.dispose();
    },
    update(dt) {
      backdrop.update(dt);
      // Enter or Space on the canvas (nothing focused) begins, as the focused button would.
      if (!ctx.ui.stack.hasModal && ctx.input.pressed('confirm')) {
        const focused = document.activeElement;
        if (!focused || focused === document.body || focused === ctx.surface.canvas) opts.onBegin();
      }
    },
    render(frame, camera, alpha) {
      backdrop.render(frame, camera, alpha);
    },
  };
}
