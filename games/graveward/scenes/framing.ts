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
