/**
 * What the player can see: the night camera's footprint on the ground, as the rules know it.
 * The director uses it to raise the dead just past the edge of the screen (never in the open,
 * never far off in the dark), and the pacing test uses it to count the dead on screen.
 *
 * The numbers mirror the night scene's camera (`scenes/night.ts`: distance, pitch, field of view;
 * `game/input.ts`: yaw). They are repeated here because rules import nothing from scenes. The
 * reference screen is 16:9, which is also 667x375; a wider screen sees a little more at the
 * sides, a narrower one a little less.
 */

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
 * How far outside the screen a ground point is, for a camera looking at (0, 0): the larger of
 * |x| and |y| in screen units where the edge is 1. Under 1 is on screen. `dx`, `dz` are metres
 * from the camera's focus; `dist` is the camera distance.
 */
export function screenReach(dx: number, dz: number, dist: number = VIEW.dist): number {
  const u = dx * UP_X + dz * UP_Z + dist * COS_P;
  const s = dx * RIGHT_X + dz * RIGHT_Z;
  const h = dist * SIN_P;
  const depth = u * COS_P + h * SIN_P;
  if (depth <= 0.01) return 99;
  const y = Math.abs(u * SIN_P - h * COS_P) / (depth * TAN_F);
  const x = Math.abs(s) / (depth * TAN_F * VIEW.aspect);
  return Math.max(x, y);
}

/** True when a point this far from the camera's focus is on the reference screen. */
export function onScreen(dx: number, dz: number, dist: number = VIEW.dist): boolean {
  return screenReach(dx, dz, dist) <= 1;
}

/** Directions the edge table holds, evenly round the compass. */
const EDGE_STEPS = 96;
const EDGE = new Float32Array(EDGE_STEPS);
for (let k = 0; k < EDGE_STEPS; k++) {
  const a = (k / EDGE_STEPS) * Math.PI * 2;
  const sx = Math.sin(a);
  const sz = Math.cos(a);
  let lo = 0;
  let hi = 80;
  for (let it = 0; it < 24; it++) {
    const mid = (lo + hi) / 2;
    if (screenReach(sx * mid, sz * mid) <= 1) lo = mid;
    else hi = mid;
  }
  EDGE[k] = lo;
}

/**
 * Metres from the camera's focus to the edge of the screen along world angle `a` (the same angle
 * as `atan2(dx, dz)`), at the usual camera distance. The footprint scales with the distance, so
 * multiply by `VIEW.distBoss / VIEW.dist` while the Bell-Eater stands.
 */
export function edgeDistance(a: number): number {
  const turn = Math.PI * 2;
  const f = ((((a % turn) + turn) % turn) / turn) * EDGE_STEPS;
  const i = Math.floor(f) % EDGE_STEPS;
  const j = (i + 1) % EDGE_STEPS;
  const k = f - Math.floor(f);
  return EDGE[i]! * (1 - k) + EDGE[j]! * k;
}

/** The nearest and the farthest the edge of the screen comes to the camera's focus, in metres. */
export function edgeRange(): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (let k = 0; k < EDGE_STEPS; k++) {
    min = Math.min(min, EDGE[k]!);
    max = Math.max(max, EDGE[k]!);
  }
  return { min, max };
}
