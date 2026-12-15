/**
 * The hero's keep-out: the part of the frame no label may cover. It is the hero and a metre round
 * (the pocket the damage numbers keep off too), as tall as the hero, padded a little so the next
 * lunge or wind-up that starts at the hero's feet is not under a label either.
 *
 * Off-screen pointers, threat names and the HUD's chain name and one-off line all test their box
 * against it (critic w13: "Font 23 m" and "Crushed in place" sat on the hero).
 *
 * Pure, allocates nothing: `heroKeep` fills an `out` rectangle.
 */

/** A rectangle on the frame, 0..1 from the left and from the top. */
export interface FrameRect {
  /** False until it has been measured (the hero not known, or behind the camera). */
  on: boolean;
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Metres round the hero, and how tall, as the damage numbers' pocket. */
export const KEEP_M = 1;
export const KEEP_H = 2.3;
/** Padding round the projected pocket, fractions of the frame. */
export const KEEP_PAD_X = 0.025;
export const KEEP_PAD_Y = 0.03;

export function frameRect(): FrameRect {
  return { on: false, l: 0, t: 0, r: 0, b: 0 };
}

/**
 * The hero at (hx, hz) through the view-projection `m` (column-major): the frame box of the
 * pocket, padded. `out.on` is false when a corner is behind the camera.
 */
export function heroKeep(out: FrameRect, m: ArrayLike<number>, hx: number, hz: number): FrameRect {
  out.on = false;
  let l = 2;
  let t = 2;
  let r = -1;
  let b = -1;
  for (let i = 0; i < 8; i++) {
    const x = hx + (i & 1 ? KEEP_M : -KEEP_M);
    const z = hz + (i & 2 ? KEEP_M : -KEEP_M);
    const y = i & 4 ? KEEP_H : 0;
    const w = (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[11] ?? 0) * z + (m[15] ?? 0);
    if (w <= 1e-6) return out;
    const sx =
      (((m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0)) / w) * 0.5 + 0.5;
    const sy =
      0.5 - (((m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0)) / w) * 0.5;
    if (sx < l) l = sx;
    if (sx > r) r = sx;
    if (sy < t) t = sy;
    if (sy > b) b = sy;
  }
  out.l = l - KEEP_PAD_X;
  out.r = r + KEEP_PAD_X;
  out.t = t - KEEP_PAD_Y;
  out.b = b + KEEP_PAD_Y;
  out.on = true;
  return out;
}

/** True when the box (l, t, r, b) meets `k` (a rectangle not yet measured meets nothing). */
export function meetsRect(k: FrameRect, l: number, t: number, r: number, b: number): boolean {
  return k.on && l < k.r && r > k.l && t < k.b && b > k.t;
}
