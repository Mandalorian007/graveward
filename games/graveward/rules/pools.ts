/**
 * Object pools for the two drawable lists in `RunView`: ground effects (persistent, with a ttl)
 * and skill actors (rewritten every step). Objects are reused, so steady play allocates nothing.
 */
import type { GroundEffect, GroundKind, SkillActor, SkillId, StateId } from './types';

/** A ground effect plus the rules' private bookkeeping (fx may ignore the extra fields). */
export interface Ground extends GroundEffect {
  /** The skill that made it (null for open graves). */
  skill: SkillId | null;
  /** A fresh grave the Ossuarist's Gravekeeper dug (the report credits its chains to him). */
  keeper: boolean;
  /** Damage per tick, and seconds to the next tick. */
  dmg: number;
  tick: number;
  /** Free-use flags: graves set USED_* bits when a skill cashes them in. */
  used: number;
  /** Free-use number (e.g. an open grave's spawn timer, a candle's grave bonus). */
  aux: number;
}

/** Bits on `Ground.used` for graves. */
export const USED_BY_CANDLE = 1;
export const USED_BY_PLOT = 2;
/** Sexton's Boots have shut this grave's pin (build/gear-effects.ts). */
export const USED_BY_BOOTS = 4;

export class GroundPool {
  readonly live: Ground[] = [];
  private readonly free: Ground[] = [];
  private nextId = 1;

  add(
    kind: GroundKind,
    x: number,
    z: number,
    r: number,
    ttl: number,
    state: StateId | null,
    skill: SkillId | null,
  ): Ground {
    const g: Ground = this.free.pop() ?? {
      id: 0,
      kind,
      x: 0,
      z: 0,
      r: 0,
      ttl: 0,
      life: 0,
      state: null,
      skill: null,
      keeper: false,
      dmg: 0,
      tick: 0,
      used: 0,
      aux: 0,
    };
    g.id = this.nextId++;
    g.kind = kind;
    g.x = x;
    g.z = z;
    g.r = r;
    g.ttl = ttl;
    g.life = ttl;
    g.state = state;
    g.skill = skill;
    g.keeper = false;
    g.dmg = 0;
    g.tick = 0;
    g.used = 0;
    g.aux = 0;
    delete g.x2;
    delete g.z2;
    this.live.push(g);
    return g;
  }

  /** Removes the effect at index i (swap-remove) and returns it to the pool. */
  removeAt(i: number): void {
    const list = this.live;
    const g = list[i]!;
    const last = list.pop()!;
    if (last !== g) list[i] = last;
    this.free.push(g);
  }

  /** Counts live effects of one kind. */
  count(kind: GroundKind): number {
    let n = 0;
    for (const g of this.live) if (g.kind === kind) n++;
    return n;
  }

  /** Removes the oldest (least ttl) live effect of one kind made by one skill. */
  /** Removes the oldest ground of `kind` left by `skill` (absent: left by anything). */
  removeOldest(kind: GroundKind, skill?: SkillId | null): void {
    let best = -1;
    let bestTtl = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.live.length; i++) {
      const g = this.live[i]!;
      if (g.kind === kind && (skill === undefined || g.skill === skill) && g.ttl < bestTtl) {
        best = i;
        bestTtl = g.ttl;
      }
    }
    if (best >= 0) this.removeAt(best);
  }

  clear(): void {
    while (this.live.length > 0) this.removeAt(this.live.length - 1);
  }
}

/** Skill actors: skills call `put` every step; `end` trims the list to what was written. */
export class ActorPool {
  readonly live: SkillActor[] = [];
  private readonly store: SkillActor[] = [];
  private n = 0;

  begin(): void {
    this.n = 0;
  }

  put(
    id: number,
    skill: SkillId,
    part: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    t: number,
    scale: number,
  ): void {
    let a = this.store[this.n];
    if (!a) {
      a = { id: 0, skill, part, x: 0, y: 0, z: 0, yaw: 0, t: 0, scale: 1 };
      this.store.push(a);
    }
    a.id = id;
    a.skill = skill;
    a.part = part;
    a.x = x;
    a.y = y;
    a.z = z;
    a.yaw = yaw;
    a.t = t < 0 ? 0 : Math.min(t, 1);
    a.scale = scale;
    if (this.live.length <= this.n) this.live.push(a);
    else this.live[this.n] = a;
    this.n++;
  }

  end(): void {
    if (this.live.length !== this.n) this.live.length = this.n;
  }
}
