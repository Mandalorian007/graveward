/**
 * C11: the HUD and the choice panels. Owned by the hud lane.
 *
 * `createHud` and `openChoice` keep their contract signatures. Extras the shell may use:
 * `configureUi` (sound, pause button, damage-number and flash settings, end-panel buttons),
 * `resetUiNight`, `showPanel` and the `titlePanel` / `pausePanel` / `settingsPanel` builders.
 */
import type { Camera } from '@thunderclap-engine/engine/render';
import type { PanelOptions } from '@thunderclap-engine/engine/ui';
import type { GwCtx } from '../game/ctx';
import type { Choice, Pending, RunEvent, RunHud } from '../rules/types';
import { buildHud, type HudCtx } from './hud';
import {
  dawnPanel,
  endPanel,
  levelUpPanel,
  type PanelView,
  reliquaryPanel,
  ritePanel,
} from './panels';
import { configureUi, play, resetUiNight, shared, type UiConfig } from './shared';
import { ensureUiStyles } from './style';

export { type CardView, cardView } from './copy';
export type { PauseOptions, SettingsOptions, SettingsValues, TitleOptions } from './menus';
export { pausePanel, settingsPanel, titlePanel } from './menus';
export type { EndPanelOptions, PanelView } from './panels';
export { cardFace, digitIndex, endPanel, stateChip } from './panels';
export type { UiConfig, UiSound } from './shared';
export { configureUi, resetUiNight } from './shared';

export interface Hud {
  /** Called every rendered frame with the run's HUD model. Cache DOM writes. */
  update(hud: RunHud, camera: Camera): void;
  /** Damage numbers, the first-chain line, level-up banner, elite name plate. */
  onEvents(events: readonly RunEvent[], count: number, camera: Camera): void;
  show(): void;
  hide(): void;
  dispose(): void;
  /** Optional: same as `configureUi(ctx, config)`, applied to this HUD at once. */
  configure?(config: UiConfig): void;
}

export function createHud(ctx: GwCtx): Hud {
  // A new HUD is a new night: forget last night's chain names and banner.
  resetUiNight(ctx);
  const view = buildHud(ctx as unknown as HudCtx);
  return {
    update: (hud, camera) => view.update(hud, camera),
    onEvents: (events, count, camera) => view.onEvents(events, count, camera),
    show: () => view.show(),
    hide: () => view.hide(),
    dispose: () => view.dispose(),
    configure(config) {
      configureUi(ctx, config);
      view.refresh();
    },
  };
}

/** What `showPanel` needs: the engine overlay's panel stack. */
export interface PanelCtx {
  ui: {
    layers: { panels: HTMLElement };
    stack: {
      push(opts: PanelOptions): { readonly open: boolean; close(): void };
      readonly top: unknown;
    };
  };
}

export interface ShowPanelOptions {
  /** Screen-reader name for the dialog. */
  label: string;
  /** Ms before keys and taps count (default from `configureUi`, else 350). */
  armMs?: number;
  /** Plays the open sound (default true). */
  sound?: boolean;
}

/**
 * Pushes a built panel on the engine stack (modal, no engine chrome), forwards keys to it while
 * it is the top panel, and swallows taps and keys for `armMs` so a held key cannot pick blind.
 * Returns a closer.
 */
export function showPanel(ctx: PanelCtx, view: PanelView, opts: ShowPanelOptions): () => void {
  const container = ctx.ui.layers.panels;
  const doc = container.ownerDocument;
  ensureUiStyles(doc);
  const cfg = shared(ctx).config;
  const armMs = opts.armMs ?? cfg.armMs ?? 350;
  let armed = armMs <= 0;
  const element = view.element;
  if (!armed) element.dataset.arming = '';

  const handle = ctx.ui.stack.push({
    content: element,
    label: opts.label,
    modal: true,
    dismissible: false,
    closeOnBackdrop: false,
    chrome: 'none',
    className: 'gw-stack-panel',
    initialFocus: view.focus ?? undefined,
    arrowNav: 'both',
  });

  const timer = armed
    ? null
    : setTimeout(() => {
        armed = true;
        delete element.dataset.arming;
      }, armMs);

  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || !handle.open || ctx.ui.stack.top !== handle) return;
    if (!armed) {
      if (e.code !== 'Tab') e.preventDefault();
      return;
    }
    if (view.key(e.code)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  // Swallow clicks until armed (capture, so the card's own handler never sees them).
  const onClickCapture = (e: Event) => {
    if (!armed) {
      e.stopPropagation();
      e.preventDefault();
    }
  };
  let lastHover: Element | null = null;
  const onOver = (e: Event) => {
    const t = (e.target as Element | null)?.closest?.('.gw-card, .gw-btn') ?? null;
    if (t && t !== lastHover) play(ctx, 'hover');
    lastHover = t;
  };
  doc.addEventListener('keydown', onKey);
  element.addEventListener('click', onClickCapture, true);
  element.addEventListener('pointerover', onOver);
  if (opts.sound !== false) play(ctx, 'open');
  modalCount(doc, 1);

  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    modalCount(doc, -1);
    if (timer) clearTimeout(timer);
    doc.removeEventListener('keydown', onKey);
    element.removeEventListener('click', onClickCapture, true);
    element.removeEventListener('pointerover', onOver);
    if (handle.open) handle.close();
  };
}

/** Dims the HUD under our panels (`:root[data-gw-modal]`). */
function modalCount(doc: Document, delta: number): void {
  const root = doc.documentElement;
  const n = Math.max(0, Number(root.dataset.gwModal ?? 0) + delta);
  if (n > 0) root.dataset.gwModal = String(n);
  else delete root.dataset.gwModal;
}

function soundFor(choice: Choice): 'reroll' | 'banish' | 'pick' {
  return choice.kind === 'reroll' ? 'reroll' : choice.kind === 'banish' ? 'banish' : 'pick';
}

/**
 * Opens the panel for a pending choice (level-up cards, reliquary, rite, dawn, end) and calls
 * `choose` with the player's pick. A reroll or banish calls `choose` and expects the panel to be
 * re-opened with the new `Pending`. Returns a closer.
 */
export function openChoice(
  ctx: GwCtx,
  pending: Pending,
  choose: (choice: Choice) => void,
): () => void {
  const pctx = ctx as unknown as PanelCtx;
  const doc = pctx.ui.layers.panels.ownerDocument;
  const s = shared(ctx);
  let done = false;
  const pick = (choice: Choice) => {
    if (done) return;
    done = true;
    if ((choice.kind === 'reroll' || choice.kind === 'banish') && s.hud) {
      const now = s.counts ?? s.hud;
      s.counts = {
        rerolls: now.rerolls - (choice.kind === 'reroll' ? 1 : 0),
        banishes: now.banishes - (choice.kind === 'banish' ? 1 : 0),
      };
    }
    play(ctx, soundFor(choice));
    choose(choice);
  };

  let view: PanelView;
  let label: string;
  switch (pending.kind) {
    case 'level-up': {
      const level = s.hud?.level ?? -1;
      const intro = s.hud === null || s.bannerShownAt !== level;
      s.bannerShownAt = level;
      view = levelUpPanel(doc, {
        cards: pending.cards,
        hud: s.hud,
        rerolls: s.counts?.rerolls,
        banishes: s.counts?.banishes,
        intro,
        pick,
        onBanishMode: () => play(ctx, 'hover'),
      });
      label = 'Level up: choose a card';
      break;
    }
    case 'reliquary':
      view = reliquaryPanel(doc, { items: pending.items, union: pending.union, hud: s.hud, pick });
      label = 'Reliquary: choose an item';
      break;
    case 'rite':
      view = ritePanel(doc, { rites: pending.rites, hud: s.hud, pick });
      label = 'Choose a rite';
      break;
    case 'dawn':
      view = dawnPanel(doc, { nextExitAt: pending.nextExitAt, hud: s.hud, pick });
      label = 'Dawn: leave or stay';
      break;
    case 'ended': {
      const onEnd = s.config.onEnd;
      view = endPanel(doc, {
        result: pending.result,
        chainNames: s.chains,
        onAgain: onEnd
          ? () => {
              play(ctx, 'pick');
              onEnd('again');
            }
          : undefined,
        onTitle: onEnd ? () => onEnd('title') : undefined,
      });
      label = pending.result.won ? 'You saw the dawn' : 'You fell';
      break;
    }
  }
  return showPanel(pctx, view, { label, armMs: pending.kind === 'ended' ? 900 : undefined });
}
