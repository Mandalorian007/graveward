/**
 * How far back the night camera stands for the shape of the window.
 *
 * The camera's numbers (22 m, 40 degree vertical field, 52 degree pitch) were set on a 16:9
 * screen, where the short axis is the height: about 14 m of ground ahead of the focus and 8 m
 * behind it, 14 m each side. On an upright phone the short axis is the width, and at 22 m it
 * would show only 3.7 m of ground each side of him: a wraith would be on him before it was on
 * screen. So a narrow window pulls the camera back until the width shows `SIDE_REACH` metres of
 * ground each side of the camera's focus, and never comes closer than the 16:9 distance.
 *
 * Why 8.5 m: a wraith (4.6 m/s, the fastest of the common dead) starts its lunge from at most
 * `LUNGE.far` = 8 m away and braces for 0.9 s first (rules/lunge.ts). At 8.5 m every lunge starts
 * on screen, the wraith's whole body (0.4 m) included, so the brace is seen for its full 0.9 s,
 * past the 0.5 s `REACTION` every telegraph leaves room for (rules/elites.ts). The same 8.5 m is
 * 1.85 s of a wraith's plain walk, and 4 s of a shambler's. Up and down the screen an upright
 * phone sees far more than a 16:9 screen does (about 33 m ahead of the focus and 18 m behind).
 * Further back than that and the Warden is too small to read on a 390 px wide screen
 * (about 22 CSS px a metre at 8.5 m; 13.7 in the old letterboxed strip, 48 on a 1366 px laptop).
 *
 * Windows from 16:9 (or wider) down to 1.06:1 keep the 16:9 distance exactly; the pull grows
 * smoothly below that (6% on a square window, 2.3 times on an upright phone).
 */

/** Vertical field of view of the night camera, radians. */
export const NIGHT_FOV = (40 * Math.PI) / 180;
/** Metres of ground the short axis shows each side of the focus on a narrow window. */
export const SIDE_REACH = 8.5;

const TAN_HALF = Math.tan(NIGHT_FOV / 2);

/**
 * How many times further back than its usual distance the camera stands on a window this
 * `aspect` (width / height) wide: 1 for any window wide enough, more for an upright one.
 */
export function framePull(aspect: number, baseDist: number): number {
  if (!(aspect > 0) || !(baseDist > 0)) return 1;
  const half = baseDist * TAN_HALF * aspect;
  return half >= SIDE_REACH ? 1 : SIDE_REACH / half;
}

/** Metres of ground each side of the focus that a window shows, at this camera distance. */
export function sideReach(aspect: number, dist: number): number {
  return dist * TAN_HALF * aspect;
}

/** The Bell-Eater's half-width on the ground (m), counted when it is beside the skill bar. */
const BELL_HALF_W = 2.5;
/** Ground kept between the Bell-Eater's feet and the top of the skill bar (m). */
const BELL_FEET = 1;
/** Heights kept clear of the HUD (m): the Bell-Eater's bell (its horns may go under the boss
 * plate), and the warden to his plume. */
const BELL_BODY = 4;
const HERO_TALL = 2.4;
/** Ground kept between the warden's feet and the top of the skill bar (m). */
const HERO_FEET = 1;
/** The camera may stand at most this many times further back to keep the pair framed. */
const CLEAR_MAX_PULL = 1.3;

/** Where the camera's focus goes so the Bell-Eater is not under the HUD (`clearOfBar`). */
export interface BarFrame {
  /** Focus, metres up the screen from the warden, on the ground. */
  up: number;
  /** How many times further back than now the camera stands. */
  pull: number;
}

/** The screen line at `ndcY` (+1 top) meets the ground `k * dist` m up the screen from the focus,
 * and a point `y` m high `y * m` m nearer. */
function lineK(ndcY: number, pitch: number): number {
  const a = Math.atan(ndcY * TAN_HALF);
  return Math.sin(pitch) / Math.tan(pitch - a) - Math.cos(pitch);
}
function lineM(ndcY: number, pitch: number): number {
  return 1 / Math.tan(pitch - Math.atan(ndcY * TAN_HALF));
}
/**
 * After the rise the camera only leans toward the Bell-Eater, so it can end up under the skill
 * bar (bottom centre, below `bands.bottom`) or under the boss plate (the top band). This moves
 * the focus up or down the screen just far enough that its feet stand `BELL_FEET` above the bar
 * and its body below the top band, without ever putting the warden under the banner or the bar;
 * when they will not all fit, the camera stands back, up to `CLEAR_MAX_PULL` times.
 * Everything is measured on the ground, up the screen (world +x, -z) from the warden, at the
 * camera's current distance `dist` and `pitch`.
 *
 * `up0` is where the focus would be anyway; `bellUp` and `bellSide` are the Bell-Eater's feet,
 * up the screen from the warden and across the screen from the focus. Writes `out`.
 */
export function clearOfBar(
  out: BarFrame,
  up0: number,
  bellUp: number,
  bellSide: number,
  dist: number,
  pitch: number,
  aspect: number,
  bands: {
    readonly top: number;
    readonly bannerBottom: number;
    readonly bottom: number;
    readonly centre: number;
  },
): BarFrame {
  out.up = up0;
  out.pull = 1;
  if (!(dist > 0) || !(aspect > 0)) return out;
  // Under the bar or beside it, and on the screen or off its side, each with a metre of give
  // either way so the camera eases.
  const halfW = dist * TAN_HALF * aspect;
  const side = Math.abs(bellSide) - BELL_HALF_W;
  const under = Math.min(1, Math.max(0, (bands.centre * 2 * halfW + 1 - side) / 2));
  const seen = Math.min(1, Math.max(0, (halfW + 1 - side) / 2));
  if (seen <= 0) return out;
  // Ground per metre of camera distance to the top band, the banner and the bar.
  const tTop = 1 - 2 * bands.top;
  const tBan = 1 - 2 * bands.bannerBottom;
  const kTop = lineK(tTop, pitch);
  const kBan = lineK(tBan, pitch);
  const kBar = lineK(1 - 2 * bands.bottom, pitch);
  const heroUp = HERO_TALL * lineM(tBan, pitch);
  const bellLo = bellUp + BELL_BODY * lineM(tTop, pitch);
  const bellHi = bellUp - BELL_FEET;
  // Beside the bar only its body counts; under it, its feet too. Blend the two.
  fitBell(out, up0, bellLo, Number.POSITIVE_INFINITY, heroUp, dist, kTop, kBan, kBar);
  const besideUp = out.up;
  const besidePull = out.pull;
  fitBell(out, up0, bellLo, bellHi, heroUp, dist, kTop, kBan, kBar);
  const w = seen;
  out.up = up0 + (besideUp + (out.up - besideUp) * under - up0) * w;
  out.pull = 1 + (besidePull + (out.pull - besidePull) * under - 1) * w;
  return out;
}

/**
 * The focus (up the screen from the warden) and the pull back that keep the Bell-Eater between
 * `lo` and `hi` and the warden clear of the HUD (`clearOfBar`). Each bound on the focus is
 * `a - s * dist * k` for a camera `s` times further back:
 *
 *   at least  heroUp - s d kBan       the warden's head under the banner
 *   at least  lo - s d kTop           the Bell-Eater's body under the boss plate
 *   at most   -HERO_FEET - s d kBar   the warden's feet over the bar
 *   at most   hi - s d kBar           the Bell-Eater's feet over the bar
 */
function fitBell(
  out: BarFrame,
  up0: number,
  lo: number,
  hi: number,
  heroUp: number,
  dist: number,
  kTop: number,
  kBan: number,
  kBar: number,
): void {
  // Only the Bell-Eater's bounds ever pull the camera back: the warden's always fit.
  let pull = 1;
  if (lo - dist * kTop > hi - dist * kBar)
    pull = Math.max(pull, (lo - hi) / (dist * (kTop - kBar)));
  if (heroUp - dist * kBan > hi - dist * kBar) {
    pull = Math.max(pull, (heroUp - hi) / (dist * (kBan - kBar)));
  }
  if (lo - dist * kTop > -HERO_FEET - dist * kBar) {
    pull = Math.max(pull, (lo + HERO_FEET) / (dist * (kTop - kBar)));
  }
  pull = Math.min(CLEAR_MAX_PULL, pull);
  const d = dist * pull;
  // The Bell-Eater's bounds first, then the warden's, which always win.
  let up = Math.max(Math.min(up0, hi - d * kBar), lo - d * kTop);
  up = Math.max(Math.min(up, -HERO_FEET - d * kBar), heroUp - d * kBan);
  out.up = up;
  out.pull = pull;
}
