/**
 * The plain player: a driver for balance tests that plays the way a first-time player on a
 * keyboard plays, not the way the bot reads the rules. Owned by the balance lane.
 *
 * - It holds one of eight keyboard directions for one to three seconds, then looks up and picks
 *   the most open way, roughly: it counts the dead ahead in each direction, keeps off the fence
 *   and the stones, and likes to keep going the way it was going.
 * - Everything it sees it acts on `react` seconds late (a person's reaction time).
 * - It looks up early when something is in its face, but not more often than `glance` allows.
 * - It sees a warning only once it has been up a while, misses `miss` of them outright, and
 *   steps away from the middle of one by the nearest key, not along the best path.
 * - It never turns back for a shard or a font.
 * - Cards: a union first, then a card whose line is lit gold (it chains with what you have),
 *   then any card at random. Rites and caskets: the first one offered.
 *
 * Pure and deterministic: the same seed and night play the same way.
 */
import { createRandom, type Random } from './rng';
import type { Card, Choice, Run, RunInput, Telegraph } from './types';
import { YARD_OBSTACLES, yardDepth } from './yard';

export const PLAIN = {
  /** Seconds from seeing something to the key going down. */
  react: 0.3,
  /** A key is held this long (seconds, drawn evenly) before the player looks up again. */
  holdMin: 1,
  holdMax: 3,
  /** The soonest a player looks up again after a turn, whatever is in their face. */
  glance: 0.4,
  /** The dead this near and ahead make the player look up early (metres). */
  panic: 1.8,
  /** How far the player looks when picking a way (metres). */
  look: 9,
  /**
   * A warning is noticed once this share of its windup has passed (then `react` more to move);
   * this many are missed in the press of the night.
   */
  share: 0.1,
  miss: 0.35,
  /** Of two near-equal ways the player takes the second this often. */
  sloppy: 0.3,
} as const;

/** The eight keys as unit directions. */
const DIR_X = new Float64Array(8);
const DIR_Z = new Float64Array(8);
for (let k = 0; k < 8; k++) {
  DIR_X[k] = Math.cos((k * Math.PI) / 4);
  DIR_Z[k] = Math.sin((k * Math.PI) / 4);
}
/**
 * How much each kind weighs when the player picks a way: shambler, wraith, Brute, Knight, boss.
 * A first-time player does not yet fear a Brute more than the crowd (w13: at 2.2 the plain player
 * gave Brutes a berth no hand player gave them, so the tables never saw the Brute wall).
 */
const HEAVY = [1, 0.7, 1.2, 5, 8];

function seen(t: Telegraph): boolean {
  if (t.kind === 'rise') return false;
  if (t.t >= 1 && t.grow > 0 && t.kind !== 'toll') return false;
  if (t.t < PLAIN.share) return false;
  return ((Math.imul(t.id ^ 0x5bd1e995, 2654435761) >>> 8) % 1000) / 1000 >= PLAIN.miss;
}

/** Whether the hero stands in (or next to) a warning it has seen. */
function inWarning(run: Run): Telegraph | null {
  const h = run.view.hero;
  for (const t of run.view.telegraphs) {
    if (!seen(t)) continue;
    const d = Math.hypot(h.x - t.x, h.z - t.z);
    const reach = t.kind === 'charge' ? t.len : t.kind === 'toll' ? t.r + 1 : t.r + 0.8;
    if (d < reach) return t;
  }
  return null;
}

/** The cost of walking way `k` now: the dead ahead, warnings, the fence and the stones. */
function cost(run: Run, k: number, heading: number): number {
  const v = run.view;
  const h = v.hero;
  const e = v.enemies;
  const ux = DIR_X[k]!;
  const uz = DIR_Z[k]!;
  let c = 0;
  const look2 = PLAIN.look * PLAIN.look;
  for (let i = 0; i < e.count; i++) {
    if (e.phase[i] === 2) continue;
    const dx = e.x[i]! - h.x;
    const dz = e.z[i]! - h.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > look2) continue;
    const d = Math.sqrt(d2) || 0.01;
    const ahead = (dx * ux + dz * uz) / d;
    if (ahead <= 0.2) continue;
    c += ((HEAVY[e.kind[i]!] ?? 1) * ahead) / (d + 1);
  }
  for (const t of v.telegraphs) {
    if (!seen(t)) continue;
    const dx = t.x - h.x;
    const dz = t.z - h.z;
    const d = Math.hypot(dx, dz) || 0.01;
    const reach = t.kind === 'charge' ? t.len + 1 : t.r + 1;
    if (d > reach + 3) continue;
    // Away from its middle, by the key that points most nearly away: first of all when inside.
    c += Math.max(0, (dx * ux + dz * uz) / d + 0.3) * (d < reach ? 30 : 4);
  }
  // The fence and the stones, a few strides ahead.
  for (const s of [2.5, 5]) {
    const px = h.x + ux * s;
    const pz = h.z + uz * s;
    // Nobody keeps a key down into the fence.
    const depth = yardDepth(px, pz);
    if (depth < 0.8) c += s < 3 ? 100 : 6;
    else if (depth < 2) c += 2;
    for (const o of YARD_OBSTACLES) {
      if (Math.abs(o.x - px) > o.r + 1 || Math.abs(o.z - pz) > o.r + 1) continue;
      if (Math.hypot(o.x - px, o.z - pz) < o.r + 0.6) c += 1.5;
    }
  }
  // Keep going the way you were going; turning right round is a bigger decision.
  const turn = Math.min((k - heading + 8) % 8, (heading - k + 8) % 8);
  c += turn === 0 ? 0 : turn * 0.08;
  return c;
}

function pickWay(run: Run, heading: number, rng: Random): number {
  let best = heading;
  let bc = Number.POSITIVE_INFINITY;
  let second = heading;
  let sc = Number.POSITIVE_INFINITY;
  for (let k = 0; k < 8; k++) {
    const c = cost(run, k, heading);
    if (c < bc) {
      second = best;
      sc = bc;
      best = k;
      bc = c;
    } else if (c < sc) {
      second = k;
      sc = c;
    }
  }
  return sc - bc < 0.3 && rng.next() < PLAIN.sloppy ? second : best;
}

/** Whether something is in the player's face along the way they walk. */
function crowded(run: Run, heading: number): boolean {
  const v = run.view;
  const h = v.hero;
  const e = v.enemies;
  const ux = DIR_X[heading]!;
  const uz = DIR_Z[heading]!;
  for (let i = 0; i < e.count; i++) {
    if (e.phase[i] === 2) continue;
    const dx = e.x[i]! - h.x;
    const dz = e.z[i]! - h.z;
    const d = Math.hypot(dx, dz);
    if (d > PLAIN.panic) continue;
    if (dx * ux + dz * uz > 0) return true;
  }
  // Pressed against the fence or a stone: the hero has stopped.
  return !h.moving || yardDepth(h.x + ux * 1.5, h.z + uz * 1.5) < 0.5;
}

export type Drive = (run: Run, out: RunInput) => RunInput;

/** A plain player for one night. `seed` fixes its hands and its hesitations. */
export function plainDriver(seed: string | number): Drive {
  const rng = createRandom(seed).fork('plain');
  let heading = rng.int(0, 7);
  let next = heading;
  let applyAt = -1;
  let holdUntil = 0;
  let turnedAt = 0;
  return (run, out) => {
    const t = run.hud().time;
    if (applyAt >= 0 && t >= applyAt) {
      heading = next;
      applyAt = -1;
      turnedAt = t;
      holdUntil = t + rng.range(PLAIN.holdMin, PLAIN.holdMax);
    }
    if (applyAt < 0) {
      const look = t >= holdUntil;
      const urgent = t - turnedAt >= PLAIN.glance && (crowded(run, heading) || !!inWarning(run));
      if (look || urgent) {
        next = pickWay(run, heading, rng);
        applyAt = t + PLAIN.react;
        if (next === heading && !urgent) {
          // Looked up and kept going: no key to press.
          applyAt = -1;
          holdUntil = t + rng.range(PLAIN.holdMin, PLAIN.holdMax);
        }
      }
    }
    out.moveX = DIR_X[heading]!;
    out.moveZ = DIR_Z[heading]!;
    return out;
  };
}

/** The plain player's pick for whatever panel is open. */
export function plainChooser(seed: string | number): (run: Run) => Choice | null {
  const rng = createRandom(seed).fork('plain-cards');
  return (run) => {
    const p = run.pending;
    if (!p) return null;
    switch (p.kind) {
      case 'level-up': {
        const lit: Card[] = p.cards.filter((c) => c.chainsWith.length > 0);
        const from = lit.length > 0 ? lit : p.cards;
        if (from.length === 0) return run.build.rerolls > 0 ? { kind: 'reroll' } : null;
        return { kind: 'card', cardId: rng.pick(from).id };
      }
      case 'reliquary':
        if (p.union) return { kind: 'union' };
        return p.items.length > 0 ? { kind: 'gear', gearId: p.items[0]! } : null;
      case 'rite':
        return { kind: 'rite', rite: p.rites[0]! };
      case 'dawn':
        return { kind: 'leave' };
      case 'ended':
        return null;
    }
  };
}
