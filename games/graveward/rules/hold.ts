/**
 * Holding a level-up or a casket back for a moment (critic w11, problem 6). A panel that opens
 * while an attack is being wound up near the hero, or just as an elite rises, hides the warning:
 * the player closes the panel and the hit lands on them from nowhere. So the night keeps running
 * a short while first, until an elite's or the Bell-Eater's wind-up has landed and the rise has been read, never longer
 * than `CHOICE_HOLD.cap` in all. Pure and deterministic.
 */
import type { Telegraph } from './types';

export const CHOICE_HOLD = {
  /** The longest a choice is held back, in seconds of play. */
  cap: 2.5,
  /** A wind-up whose shape comes this close to the hero (m) holds the choice. */
  near: 8,
  /** After an elite or the Bell-Eater rises, seconds its banner is left to be read. */
  riseRead: 1.5,
} as const;

/** How far the hero is from the edge of a wind-up's shape (m); 0 inside it. */
export function telegraphGap(t: Telegraph, hx: number, hz: number): number {
  let dx = hx - t.x;
  let dz = hz - t.z;
  if (t.kind === 'charge') {
    // A lane: distance to the segment from (x, z) along yaw, `len` long.
    const ax = Math.sin(t.yaw);
    const az = Math.cos(t.yaw);
    const along = Math.min(Math.max(dx * ax + dz * az, 0), t.len);
    dx -= ax * along;
    dz -= az * along;
  }
  const reach = t.kind === 'toll' ? Math.max(t.r, t.grow) : t.r;
  return Math.max(0, Math.hypot(dx, dz) - reach);
}

/**
 * A wind-up near the hero has not landed yet. `counts` says which attackers matter (by enemy id):
 * the night passes the elites and the Bell-Eater only, so the common dead never delay a level.
 * An elite's rise (`rise`, no attacker) always counts.
 */
export function windupNear(
  telegraphs: readonly Telegraph[],
  hx: number,
  hz: number,
  near: number = CHOICE_HOLD.near,
  counts?: (enemyId: number) => boolean,
): boolean {
  for (let i = 0; i < telegraphs.length; i++) {
    const t = telegraphs[i]!;
    if (t.t >= 1) continue;
    if (counts && t.kind !== 'rise' && !counts(t.enemyId)) continue;
    if (telegraphGap(t, hx, hz) <= near) return true;
  }
  return false;
}

/**
 * Whether a choice that is due should wait another step. `held` is how long it has waited so
 * far (s), `sinceRise` the seconds since an elite or the Bell-Eater last rose.
 */
export function holdChoice(
  held: number,
  telegraphs: readonly Telegraph[],
  hx: number,
  hz: number,
  sinceRise: number,
  counts?: (enemyId: number) => boolean,
): boolean {
  if (held >= CHOICE_HOLD.cap) return false;
  if (sinceRise < CHOICE_HOLD.riseRead) return true;
  return windupNear(telegraphs, hx, hz, CHOICE_HOLD.near, counts);
}
