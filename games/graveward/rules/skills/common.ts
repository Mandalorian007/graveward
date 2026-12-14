/**
 * What every skill module shares: the runtime interface, rank and oath helpers, and small
 * geometry. A skill casts itself on a cooldown, writes its actors each step and emits events.
 */
import { endlessMultiplier } from '../build/modifiers';
import { KIND_STATS } from '../enemies';
import type { OwnedSkill, SkillId } from '../types';
import type { World } from '../world';

export interface SkillRuntime {
  readonly id: SkillId;
  /** 0 ready .. 1 just cast (the HUD slot sweep). */
  cooldown01: number;
  /** One fixed step: tick the cooldown, cast when ready, move actors, write them to the view. */
  step(w: World, s: OwnedSkill, dt: number): void;
  /**
   * The Ossuary Choir repeats a Candle skill's cast from a chorister at (x, z), at `strength`
   * (0.5 for half) of its damage.
   */
  echo?(w: World, s: OwnedSkill, x: number, z: number, yaw: number, strength: number): void;
  /** The skill left the build (a union freed its slot): clear anything it left behind. */
  dispose?(w: World): void;
}

/** Effective rank 1..6 (endless ranks beyond 6 add damage elsewhere). */
export function rankOf(s: OwnedSkill): number {
  return s.rank > 6 ? 6 : Math.max(s.rank, 1);
}

/** Which Oath is active: null below rank 6. Rank 6 without a choice counts as the Oath. */
export function oathOf(s: OwnedSkill): 'oath' | 'awakened' | null {
  if (s.rank < 6) return null;
  return s.oath ?? 'oath';
}

/** The "hits harder" ranks: multiply for each listed rank reached. */
export function harder(s: OwnedSkill, ranks: readonly (readonly [number, number])[]): number {
  const r = rankOf(s);
  let m = 1;
  for (const [at, mul] of ranks) if (r >= at) m *= mul;
  return m;
}

/** The damage multiplier a skill's endless ranks give it (C13: 10% each). Pass to `w.power`. */
export function endlessOf(s: OwnedSkill): number {
  return endlessMultiplier(s);
}

/** Smallest signed difference between two angles. */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Yaw (world convention: atan2(dx, dz)) from (x, z) toward (tx, tz). */
export function yawTo(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(tx - x, tz - z);
}

/** Distance from point (px, pz) to segment (ax, az)-(bx, bz). */
export function segDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const len2 = abx * abx + abz * abz;
  let t = len2 > 0 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

/** Aim yaw for a hero-cast skill: the nearest enemy within r, else the hero's facing. */
export function aimFromHero(w: World, r: number): number {
  const h = w.hero;
  const i = w.nearest(h.x, h.z, r);
  if (i < 0) return h.yaw;
  return yawTo(h.x, h.z, w.en.view.x[i]!, w.en.view.z[i]!);
}

/** A cooldown that counts down and reports when it fires. */
export class Timer {
  t: number;
  constructor(first = 0.4) {
    this.t = first;
  }
  /** Ticks by dt; returns true (and rearms to `cd`) when it reaches zero. */
  tick(dt: number, cd: number): boolean {
    this.t -= dt;
    if (this.t <= 0) {
      this.t += cd;
      if (this.t < 0) this.t = cd;
      return true;
    }
    return false;
  }
  /** 0 ready .. 1 just cast. */
  frac(cd: number): number {
    const f = this.t / cd;
    return f < 0 ? 0 : Math.min(f, 1);
  }
}

/** Knocks enemy i away from (x, z) at `speed` m/s. */
export function knock(w: World, i: number, x: number, z: number, speed: number): void {
  const v = w.en.view;
  if (w.en.pinT[i]! > 0) return;
  const dx = v.x[i]! - x;
  const dz = v.z[i]! - z;
  const d = Math.hypot(dx, dz) || 1;
  const m = 1 / Math.max(1, KIND_STATS[v.kind[i]!]!.mass * 0.5);
  w.en.kx[i]! += (dx / d) * speed * m;
  w.en.kz[i]! += (dz / d) * speed * m;
}

/**
 * Which of the dead one moving thing has already struck this pass (by enemy id). Fixed size and
 * allocation-free; when full the oldest entries are forgotten.
 */
export class HitMemory {
  private readonly ids: Uint32Array;
  private n = 0;
  private head = 0;
  constructor(cap = 128) {
    this.ids = new Uint32Array(cap);
  }
  has(id: number): boolean {
    for (let k = 0; k < this.n; k++) if (this.ids[k] === id) return true;
    return false;
  }
  add(id: number): void {
    this.ids[this.head] = id;
    this.head = (this.head + 1) % this.ids.length;
    if (this.n < this.ids.length) this.n++;
  }
  reset(): void {
    this.n = 0;
    this.head = 0;
  }
}
