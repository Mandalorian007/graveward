/**
 * View fields the contract (C3) does not carry yet. They sit beside `RunView` on the same object,
 * so art, fx and hud can read them today with `readExtra(view)`; the rules-core log asks the PM
 * to fold them into `rules/types.ts`.
 */
import type { RunView } from './types';

/**
 * An enemy attack being wound up: the truthful warning of where it will land.
 * - `cleave`: an arc of radius `r` and half-angle `arc` facing `yaw` (Grave Knight).
 * - `slam`: a circle of radius `r` at x, z (Bell-Eater).
 * - `charge`: a lane from x, z along `yaw`, `len` long and `r` half-wide (Bell-Eater).
 * - `toll`: a ring growing from x, z out to `r` (Bell-Eater); `t` runs the windup, then `grow`
 *   is the ring's current radius while it travels.
 */
export interface Telegraph {
  id: number;
  enemyId: number;
  kind: 'cleave' | 'slam' | 'charge' | 'toll';
  x: number;
  z: number;
  yaw: number;
  r: number;
  arc: number;
  len: number;
  /** 0..1 through the windup; 1 means it lands now. */
  t: number;
  /** For `toll`: the ring's current radius once it is travelling (0 while winding up). */
  grow: number;
}

/** A shrine's gift in progress: the pyre's beam, the storm's arcs. */
export interface ShrineFx {
  id: number;
  kind: 'beam' | 'arc';
  x: number;
  z: number;
  x2: number;
  z2: number;
  /** 0..1 through its life. */
  t: number;
}

export interface RunExtra {
  telegraphs: readonly Telegraph[];
  shrineFx: readonly ShrineFx[];
  /** The Bell-Eater's phase: 0 none, 1 first, 2 enraged (below half life). */
  bossPhase: number;
  /** Seconds the hero has left of the storm shrine's arcs, and of the pyre's beam. */
  stormT: number;
  pyreT: number;
  /** The difficulty tier: 0 for the night, +1 at each exit you stay past. */
  tier: number;
}

export function readExtra(view: RunView): RunExtra {
  return view as unknown as RunExtra;
}
