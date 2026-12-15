/**
 * What the tests can see. Every build: `window.__gwOverflows()` (the layout regions that
 * overflow; expected none). Dev builds only: `window.__gw` with `state()`, the flow, the ctx and
 * a few levers (`begin(seed)`, `pause()`, `toTitle()`, `choose(choice)`, `botPick()`, `speed(n)`).
 *
 * The night writes its numbers into a `NightProbe` (plain fields, no allocation per step); in a
 * production build nothing reads it.
 */
import type { Choice, ClassId } from '../rules/types';
import { textOverflows } from '../ui/overflow';
import type { GwCtx } from './ctx';
import type { SceneName } from './flow';
import type { Perf } from './perf';
import type { Quality } from './quality';

export interface NightProbe {
  seed: number;
  time: number;
  level: number;
  kills: number;
  hp: number;
  /** The pending choice's kind, or null while the night runs. */
  pending: string | null;
  /** Level-up and reliquary choices seen this night. */
  levelUps: number;
  reliquaries: number;
  rites: number;
  /** Chain and elite-rise events this night. */
  chains: number;
  elites: number;
  /** The Bell-Eater's phase (0 not here, 1 risen, 2 enraged). */
  boss: number;
  /** What killed the warden, once something has. */
  death: string | null;
  /** Who walks the night, and the skill they began it with. */
  heroClass: string;
  startSkill: string;
}

export function createProbe(): NightProbe {
  return {
    seed: 0,
    time: 0,
    level: 1,
    kills: 0,
    hp: 1,
    pending: null,
    levelUps: 0,
    reliquaries: 0,
    rites: 0,
    chains: 0,
    elites: 0,
    boss: 0,
    death: null,
    heroClass: 'warden',
    startSkill: '',
  };
}

export interface GwState extends NightProbe {
  scene: SceneName | null;
  paused: boolean;
}

export interface DevHandle {
  state(): GwState;
  ctx: GwCtx;
  /** A night; `classId` also makes it the class picked last. */
  begin(seed?: number, classId?: ClassId): void;
  pause(): void;
  toTitle(): void;
  /** Open the codex from wherever the flow is. */
  toCodex(): void;
  /** Replace the save with a made-up one (`some`: a few nights in; `all`: everything met). */
  seedSave(kind: 'some' | 'all'): void;
  /** Answer the night's open choice (false when there is none). */
  choose(choice: Choice): boolean;
  /** What the rules bot would pick for the open choice, or null. */
  botPick(): Choice | null;
  /** Fixed steps per tick for the night in play (1..64). */
  speed(n: number): void;
  /** The frame meter: `perf.reset()`, `perf.report()`, `perf.overlay(on)`. */
  perf: Perf;
  /** The picture's detail governor (game/quality.ts). */
  quality: Quality;
  /** The save as it stands, and the kind of night in play (modes lane). */
  saveData?(): unknown;
  mode?(): string;
}

/** The layout check the e2e guard reads, in every build. */
export function exposeOverflows(ctx: GwCtx): void {
  (window as unknown as { __gwOverflows: () => unknown }).__gwOverflows = () => [
    ...ctx.ui.layout.overflows(),
    ...textOverflows(ctx.ui.layers.panels),
  ];
}

/** Dev builds only (the caller checks `import.meta.env.DEV`). */
export function exposeDev(handle: DevHandle): void {
  (window as unknown as { __gw: DevHandle }).__gw = handle;
}
