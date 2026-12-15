/**
 * What the player can see: the night camera's footprint on the ground, as the rules know it.
 * The director uses it to raise the dead just past the edge of the screen (never in the open,
 * never far off in the dark), and the pacing test uses it to count the dead on screen.
 *
 * The numbers mirror the night scene's camera (`scenes/night.ts`: distance, pitch, field of view;
 * `game/input.ts`: yaw). They are repeated here because rules import nothing from scenes. The
 * reference screen is 16:9, which is also 667x375. The night scene tells the run the shape of
 * the real window (`Run.setView`, a `ViewShape`), and the run keeps that window's `Footprint` on
 * the world (`World.frame`), so on an upright phone the dead still rise just out of sight.
 */

import type { ViewShape } from './types';

export const VIEW = {
  /** Metres from the camera to the spot it looks at; further while the Bell-Eater stands. */
  dist: 22,
  distBoss: 27,
  /** Radians the camera looks down, and its turn round the yard. */
  pitch: (52 * Math.PI) / 180,
  yaw: Math.PI / 4,
  /** Vertical field of view in radians, and the reference aspect (width / height). */
  fov: (40 * Math.PI) / 180,
  aspect: 16 / 9,
  /** Metres the camera leads the hero per metre-a-second of walking, and how fast it eases. */
  lead: 0.45,
  leadEase: 3,
} as const;

const COS_P = Math.cos(VIEW.pitch);
const SIN_P = Math.sin(VIEW.pitch);
const TAN_F = Math.tan(VIEW.fov / 2);
/** Screen-up on the ground (away from the camera), and screen-right. */
const UP_X = Math.sin(VIEW.yaw);
const UP_Z = -Math.cos(VIEW.yaw);
const RIGHT_X = Math.cos(VIEW.yaw);
const RIGHT_Z = Math.sin(VIEW.yaw);

/**
 * The shape of the player's window, as the night scene tells the run (`Run.setView`): the
 * window's `aspect` (width / height) and `pull`, how many times further back than `VIEW.dist`
 * the camera stands for that shape (scenes/framing.ts `framePull`; 1 on any window 16:9 or
 * wider, about 2.3 on an upright phone). The default is the reference screen exactly.
 */
export type { ViewShape };

export const DEFAULT_VIEW_SHAPE: ViewShape = { aspect: VIEW.aspect, pull: 1 };

/**
 * Directions the edge table holds, evenly round the compass, for a window 16:9 or wider. A pulled
 * window (an upright phone) is long and thin, and its far corners turn sharply as the angle
 * sweeps past them, so its table is `ceil(pull)` squared times as long (nine times on a phone).
 */
const EDGE_STEPS = 96;

/**
 * The camera's footprint on the ground for one window shape: what is on screen, and how far the
 * edge of the screen is in each direction. Built once per shape (a 96-entry table), so asking it
 * costs nothing per step.
 */
export class Footprint {
  readonly aspect: number;
  readonly pull: number;
  private readonly steps: number;
  private readonly edge: Float32Array;

  constructor(shape: ViewShape = DEFAULT_VIEW_SHAPE) {
    this.aspect = shape.aspect;
    this.pull = shape.pull;
    const n = Math.ceil(shape.pull);
    this.steps = EDGE_STEPS * n * n;
    this.edge = new Float32Array(this.steps);
    const top = 80 * shape.pull;
    for (let k = 0; k < this.steps; k++) {
      const a = (k / this.steps) * Math.PI * 2;
      const sx = Math.sin(a);
      const sz = Math.cos(a);
      let lo = 0;
      let hi = top;
      for (let it = 0; it < 24; it++) {
        const mid = (lo + hi) / 2;
        if (this.reach(sx * mid, sz * mid) <= 1) lo = mid;
        else hi = mid;
      }
      this.edge[k] = lo;
    }
  }

  /** True when this footprint is for `shape`. */
  is(shape: ViewShape): boolean {
    return shape.aspect === this.aspect && shape.pull === this.pull;
  }

  /**
   * How far outside the screen a ground point is, for a camera looking at (0, 0): the larger of
   * |x| and |y| in screen units where the edge is 1. Under 1 is on screen. `dx`, `dz` are metres
   * from the camera's focus; `dist` is the camera's usual distance (before the window's pull).
   */
  reach(dx: number, dz: number, dist: number = VIEW.dist): number {
    const d = dist * this.pull;
    const u = dx * UP_X + dz * UP_Z + d * COS_P;
    const s = dx * RIGHT_X + dz * RIGHT_Z;
    const h = d * SIN_P;
    const depth = u * COS_P + h * SIN_P;
    if (depth <= 0.01) return 99;
    const y = Math.abs(u * SIN_P - h * COS_P) / (depth * TAN_F);
    const x = Math.abs(s) / (depth * TAN_F * this.aspect);
    return Math.max(x, y);
  }

  /** True when a point this far from the camera's focus is on screen. */
  onScreen(dx: number, dz: number, dist: number = VIEW.dist): boolean {
    return this.reach(dx, dz, dist) <= 1;
  }

  /**
   * Metres from the camera's focus to the edge of the screen along world angle `a` (the same
   * angle as `atan2(dx, dz)`), at the usual camera distance. The footprint scales with the
   * distance, so multiply by `VIEW.distBoss / VIEW.dist` while the Bell-Eater stands.
   */
  edgeDistance(a: number): number {
    const turn = Math.PI * 2;
    const f = ((((a % turn) + turn) % turn) / turn) * this.steps;
    const i = Math.floor(f) % this.steps;
    const j = (i + 1) % this.steps;
    const k = f - Math.floor(f);
    return this.edge[i]! * (1 - k) + this.edge[j]! * k;
  }

  /** The nearest and the farthest the edge of the screen comes to the camera's focus, in metres. */
  edgeRange(): { min: number; max: number } {
    let min = Number.POSITIVE_INFINITY;
    let max = 0;
    for (let k = 0; k < this.steps; k++) {
      min = Math.min(min, this.edge[k]!);
      max = Math.max(max, this.edge[k]!);
    }
    return { min, max };
  }
}

/** The reference screen's footprint (16:9, no pull): what the rules use unless told otherwise. */
export const REFERENCE_FOOTPRINT = new Footprint();

/** `REFERENCE_FOOTPRINT.reach`: how far outside the reference screen a ground point is. */
export function screenReach(dx: number, dz: number, dist: number = VIEW.dist): number {
  return REFERENCE_FOOTPRINT.reach(dx, dz, dist);
}

/** True when a point this far from the camera's focus is on the reference screen. */
export function onScreen(dx: number, dz: number, dist: number = VIEW.dist): boolean {
  return REFERENCE_FOOTPRINT.reach(dx, dz, dist) <= 1;
}

/** `REFERENCE_FOOTPRINT.edgeDistance`, the reference screen's edge along world angle `a`. */
export function edgeDistance(a: number): number {
  return REFERENCE_FOOTPRINT.edgeDistance(a);
}

/** The nearest and the farthest the reference screen's edge comes to the camera's focus. */
export function edgeRange(): { min: number; max: number } {
  return REFERENCE_FOOTPRINT.edgeRange();
}
