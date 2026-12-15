/**
 * State the HUD and the choice panels share per game context: the last HUD model (reroll and
 * banish counts, owned skills and gear for comparisons), the chain names seen tonight (for the
 * end panel) and the shell's wiring (sound, pause, settings). Keyed by ctx so `createHud` and
 * `openChoice` keep their C11 signatures.
 */
import type { RunHud } from '../rules/types';

export type UiSound = 'hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close';

export interface UiConfig {
  /** Plays a UI sound (`audio` lane's `Sound.ui`). */
  sound?: (kind: UiSound) => void;
  /** Shows a 44 px pause button in the HUD (top right) that calls this. Off when absent. */
  onPause?: () => void;
  /** Damage numbers over the dead. Default true. */
  damageNumbers?: boolean;
  /** Softer hurt flash and no screen-edge pulse. Default false. */
  reducedFlashes?: boolean;
  /** Buttons on the end panel ("Again" / "Title"). Without it the end panel shows no buttons. */
  onEnd?: (action: 'again' | 'title' | 'classes') => void;
  /** Ms after a panel opens before keys and taps pick (stops a held key choosing blind). */
  armMs?: number;
  /**
   * First-night prompts ("Move", "Your skills cast themselves", what a chain is). Default: shown
   * on the first night of a session, until they have played through once. False turns them off
   * (a player who has seen nights before); true shows them again.
   */
  teach?: boolean;
}

export interface UiShared {
  hud: RunHud | null;
  /** chainId → name, in the order first seen tonight. */
  chains: Map<string, string>;
  config: UiConfig;
  /** The level-up banner plays once per level, not again after a reroll or banish. */
  bannerShownAt: number;
  /**
   * Counts after a reroll or banish, until the next HUD update: the night re-opens the panel in
   * the same tick, before the HUD model has refreshed.
   */
  counts: { rerolls: number; banishes: number } | null;
  /** The first-night prompts have played through this session. */
  taught: boolean;
  /** Guard has been explained this session (said once, the first time it does anything). */
  guardTold: boolean;
  /** The Lamplighter's lantern has been explained this session (game scene asks, HUD says). */
  lanternTold: boolean;
  /** The Ossuarist's Gravekeeper has been explained this session (game scene asks, HUD says). */
  keeperTold: boolean;
  /** Shards mending a badly hurt hero have been explained this session (HUD, first big mend). */
  mendTold: boolean;
  /** The kinds of place the edge mark has explained this session (`pointer.ts`, `OBJECTIVE_WHY`). */
  placesTold: Set<string>;
}

const SHARED = new WeakMap<object, UiShared>();

export function shared(ctx: object): UiShared {
  let s = SHARED.get(ctx);
  if (!s) {
    s = {
      hud: null,
      chains: new Map(),
      config: {},
      bannerShownAt: -1,
      counts: null,
      taught: false,
      guardTold: false,
      lanternTold: false,
      keeperTold: false,
      mendTold: false,
      placesTold: new Set(),
    };
    SHARED.set(ctx, s);
  }
  return s;
}

/** Wire sound, pause and settings into the HUD and panels. Patches; call again on change. */
export function configureUi(ctx: object, config: UiConfig): void {
  const s = shared(ctx);
  s.config = { ...s.config, ...config };
}

/** Forget tonight (chain names, banner); call when a new night starts. */
export function resetUiNight(ctx: object): void {
  const s = shared(ctx);
  s.chains.clear();
  s.hud = null;
  s.bannerShownAt = -1;
  s.counts = null;
}

export function play(ctx: object, kind: UiSound): void {
  shared(ctx).config.sound?.(kind);
}
