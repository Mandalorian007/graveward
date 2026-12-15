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
import { endCopy } from './copy';
import { type BossHideView, buildHud, type HudCtx } from './hud';
import {
  dawnPanel,
  type EndBest,
  endPanel,
  levelUpPanel,
  type PanelView,
  padCode,
  reliquaryPanel,
  ritePanel,
} from './panels';
import type { PointerBox } from './pointer';
import { configureUi, play, resetUiNight, shared, type UiConfig } from './shared';
import { ensureUiStyles } from './style';

export {
  buildOf,
  type CardText,
  type ChainCopy,
  canBanish,
  cardCopy,
  chainCopy,
  type EndCopy,
  endCopy,
  unionCopy,
} from './copy';
export type { PauseOptions, SettingsOptions, SettingsValues, TitleOptions } from './menus';
export { pausePanel, settingsPanel, titlePanel } from './menus';
export type { EndBest, EndPanelOptions, PanelView } from './panels';
export { bestLine, buildList, cardFace, digitIndex, endPanel, stateChip } from './panels';
export type { UiConfig, UiSound } from './shared';
export { configureUi, resetUiNight } from './shared';

export interface Hud {
  /** Called every rendered frame with the run's HUD model. Cache DOM writes. */
  update(hud: RunHud, camera: Camera, boss?: BossHideView): void;
  /** Damage numbers, the first-chain line, level-up banner, elite name plate. */
  onEvents(events: readonly RunEvent[], count: number, camera: Camera): void;
  show(): void;
  hide(): void;
  dispose(): void;
  /** Optional: same as `configureUi(ctx, config)`, applied to this HUD at once. */
  configure?(config: UiConfig): void;
  /** A one-off line explaining something new (a class's passive). False: not now, ask again. */
  tell(small: string, big: string, sub?: string, seconds?: number): boolean;
  /** The HUD's root, for marks the scene adds over the world (the boss warning arrow). */
  readonly root?: HTMLElement;
  /** Where the pointer to places stands, which the threat marks keep off (`ui/threat-mark.ts`). */
  readonly pointerBox?: PointerBox;
}

export function createHud(ctx: GwCtx): Hud {
  // A new HUD is a new night: forget last night's chain names and banner.
  resetUiNight(ctx);
  const view = buildHud(ctx as unknown as HudCtx);
  return {
    root: view.root,
    pointerBox: view.pointerBox,
    update: (hud, camera, boss) => view.update(hud, camera, boss),
    onEvents: (events, count, camera) => view.onEvents(events, count, camera),
    show: () => view.show(),
    hide: () => view.hide(),
    dispose: () => view.dispose(),
    tell: (small, big, sub, seconds) => view.tell(small, big, sub, seconds),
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

  let released = false;
  /** Undoes everything this call set up, once, however the panel went away. */
  const release = () => {
    if (released) return;
    released = true;
    modalCount(doc, -1);
    if (timer) clearTimeout(timer);
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('keyup', onKeyUp);
    element.removeEventListener('click', onClickCapture, true);
    element.removeEventListener('pointerover', onOver);
    element.removeEventListener('pointermove', onMove);
  };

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
    // The shell may clear the stack itself (a scene change): still stop listening and undim.
    onClose: release,
  });

  const timer = armed
    ? null
    : setTimeout(() => {
        armed = true;
        delete element.dataset.arming;
      }, armMs);

  /** Enter or Space pressed before the panel armed: its release must not click a button. */
  let heldActivate: string | null = null;
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || !handle.open || ctx.ui.stack.top !== handle) return;
    // Browser and system shortcuts (Ctrl+R, Cmd+B, Alt+1) are never a pick.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!armed) {
      if (isActivate(e.code)) {
        heldActivate = e.code;
        e.preventDefault();
      }
      return;
    }
    // A key the shell sent for a pad button is not the player's key (`isTrusted` is false).
    if (view.key(padCode(e.code, e.isTrusted))) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code !== heldActivate) return;
    heldActivate = null;
    e.preventDefault();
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
  // One selection, not two: the card or button under a moving mouse takes the focus, so the
  // ring Enter acts on is the one the pointer is on. Only a move counts (a panel that opens
  // under a resting pointer keeps its first focus), and never a finger.
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const t = (e.target as Element | null)?.closest?.('.gw-card, .gw-btn') as HTMLElement | null;
    if (!t || t === doc.activeElement || (t as HTMLButtonElement).disabled) return;
    t.focus({ preventScroll: true });
  };
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('keyup', onKeyUp);
  element.addEventListener('click', onClickCapture, true);
  element.addEventListener('pointerover', onOver);
  element.addEventListener('pointermove', onMove);
  if (opts.sound !== false) play(ctx, 'open');
  modalCount(doc, 1);

  return () => {
    release();
    if (handle.open) handle.close();
  };
}

function isActivate(code: string): boolean {
  return code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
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

/** What only the shell knows about an ended night (`openChoice` with `kind: 'ended'`). */
export interface EndExtras {
  /** The player gave the night up from the pause menu. */
  gaveUp?: boolean;
  /** The bests this night beat. */
  newBests?: readonly EndBest[];
  /** One more plain line under the bests (the Ossuary's remembrance). */
  note?: string;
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
  extras?: EndExtras,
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
      // One answer per end panel: a double tap must not start two nights.
      const end = (action: 'again' | 'title') => {
        if (done || !onEnd) return;
        done = true;
        if (action === 'again') play(ctx, 'pick');
        onEnd(action);
      };
      view = endPanel(doc, {
        result: pending.result,
        chainNames: s.chains,
        gaveUp: extras?.gaveUp,
        newBests: extras?.newBests,
        note: extras?.note,
        onAgain: onEnd ? () => end('again') : undefined,
        onTitle: onEnd ? () => end('title') : undefined,
      });
      label = endCopy(pending.result, extras?.gaveUp).banner;
      break;
    }
  }
  const opts = { label, armMs: pending.kind === 'ended' ? 900 : undefined };
  // A choice never opens over the pause menu: it waits until the menu has closed, so one panel
  // reads at a time and the player comes back to the night before they are asked anything.
  const layer = pctx.ui.layers.panels;
  if (!pauseOpen(layer)) return showPanel(pctx, view, opts);
  let close: (() => void) | null = null;
  let cancelled = false;
  const watch = new MutationObserver(() => {
    if (cancelled || pauseOpen(layer)) return;
    watch.disconnect();
    close = showPanel(pctx, view, opts);
  });
  watch.observe(layer, { childList: true, subtree: true });
  return () => {
    cancelled = true;
    watch.disconnect();
    close?.();
  };
}

/** The pause menu is on the panel stack. */
function pauseOpen(layer: HTMLElement): boolean {
  return layer.querySelector('[data-panel="pause"]') !== null;
}
