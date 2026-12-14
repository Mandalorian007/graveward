/**
 * The world every system steps: the dead, the hero, the ground, actors, shards, events and the
 * few shared operations (hit, kill, pin, chain, hurt). Systems are plain functions over a World.
 */
import { CHAIN_NAME, type ChainId } from './chains';
import { ENEMY_CAP, Enemies, F_BOSS, F_ELITE, Grid, KIND_STATS, PHASE_DYING } from './enemies';
import type { ShrineFx, Telegraph } from './extra';
import { ActorPool, type Ground, GroundPool } from './pools';
import type { Random } from './rng';
import type {
  BuildState,
  EnemyKind,
  HeroView,
  Modifiers,
  RunEvent,
  ShardView,
  Shrine,
  SkillId,
} from './types';
import { ENEMY_KINDS, STATE_BIT } from './types';

/** Skill index order for compact per-enemy bookkeeping (`pinBy`, `lastBy`). */
export const SKILL_ORDER: readonly SkillId[] = [
  'gravediggers-arc',
  'coffin-nails',
  'hearse-wheel',
  'vigil-candles',
  'passing-bell',
  'last-words',
  'pallbearers',
  'grasping-plot',
  'murder-of-ravens',
  'funeral-march',
  'ossuary-choir',
];

export function skillIndex(id: SkillId): number {
  return SKILL_ORDER.indexOf(id);
}

// ------------------------------------------------------------------ hero ----

export const HERO = {
  /** Metres per second. */
  speed: 5,
  life: 100,
  /** Body radius. */
  r: 0.5,
  /** Seconds of mercy after a hit (no more contact damage). */
  mercy: 0.5,
  /** Guard: reach, per-enemy reduction per Iron skill, and the cap per Iron skill and overall. */
  guardReach: 2.4,
  guardPerEnemy: 0.03,
  guardCapPerIron: 0.15,
  guardCapMax: 0.45,
  /** Life per second, always (the night is long and fonts are few). */
  regen: 0.5,
};

export interface HeroState {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  hp: number;
  hpMax: number;
  /** Seconds since last hurt. */
  hurtT: number;
  /** Knockback velocity. */
  kx: number;
  kz: number;
  /** 0..cap damage reduction right now. */
  guard: number;
  /** Elites whose first hit the Veiled Helm already turned (ids). */
  veiled: Set<number>;
}

// ---------------------------------------------------------------- shards ----

export const SHARD_CAP = 1200;

export class Shards {
  readonly view: ShardView = {
    count: 0,
    x: new Float32Array(SHARD_CAP),
    z: new Float32Array(SHARD_CAP),
    homing: new Uint8Array(SHARD_CAP),
  };
  readonly xp = new Float32Array(SHARD_CAP);
  readonly vel = new Float32Array(SHARD_CAP);
  /** Seconds this shard has lain on the ground. */
  readonly age = new Float32Array(SHARD_CAP);
  private spill = 0;

  add(x: number, z: number, xp: number): void {
    const v = this.view;
    if (v.count >= SHARD_CAP) {
      // Full: fold the value into an old shard so no xp is ever lost.
      const j = this.spill++ % SHARD_CAP;
      this.xp[j]! += xp;
      return;
    }
    const i = v.count++;
    v.x[i] = x;
    v.z[i] = z;
    v.homing[i] = 0;
    this.xp[i] = xp;
    this.vel[i] = 0;
    this.age[i] = 0;
  }

  remove(i: number): void {
    const v = this.view;
    const last = --v.count;
    if (i === last) return;
    v.x[i] = v.x[last]!;
    v.z[i] = v.z[last]!;
    v.homing[i] = v.homing[last]!;
    this.xp[i] = this.xp[last]!;
    this.vel[i] = this.vel[last]!;
    this.age[i] = this.age[last]!;
  }
}

// --------------------------------------------------------------- flags ----

/** Rule-breaking gear and rite flags, read from `Modifiers.flags` and the build's rites. */
export interface Flags {
  longSpade: boolean;
  veiledHelm: boolean;
  mourningPlate: boolean;
  pallbearersTread: boolean;
  bellRingersRope: boolean;
  salt: boolean;
  openGate: boolean;
  mourning: boolean;
}

export function readFlags(mods: Modifiers, build: BuildState): Flags {
  const has = (...ids: string[]) => ids.some((id) => mods.flags.includes(id));
  return {
    longSpade: has('long-spade', 'gear:long-spade'),
    veiledHelm: has('veiled-helm', 'gear:veiled-helm'),
    mourningPlate: has('mourning-plate', 'gear:mourning-plate'),
    pallbearersTread: has('pallbearers-tread', 'gear:pallbearers-tread'),
    bellRingersRope: has('bell-ringers-rope', 'gear:bell-ringers-rope'),
    salt: build.rites.includes('salt') || has('rite:salt'),
    openGate: build.rites.includes('open-gate') || has('rite:open-gate'),
    mourning: build.rites.includes('mourning') || has('rite:mourning'),
  };
}

// ----------------------------------------------------------------- world ----

export interface NamedDeath {
  x: number;
  z: number;
  hpMax: number;
}

export class World {
  time = 0;
  dt = 1 / 60;
  readonly en = new Enemies();
  readonly grid = new Grid();
  readonly ground = new GroundPool();
  readonly actors = new ActorPool();
  readonly shards = new Shards();
  readonly shrines: Shrine[] = [];
  readonly telegraphs: Telegraph[] = [];
  readonly shrineFx: ShrineFx[] = [];
  readonly events: RunEvent[] = [];
  /** Scratch index buffers for grid queries (one per nesting level). */
  readonly q0 = new Int32Array(ENEMY_CAP);
  readonly q1 = new Int32Array(ENEMY_CAP);
  readonly q2 = new Int32Array(ENEMY_CAP);
  readonly hero: HeroState;
  readonly heroView: HeroView;
  mods: Modifiers;
  flags: Flags;
  kills = 0;
  xp = 0;
  /** Mourning Plate: you were hit this step (run.ts lights a candle at your feet). */
  plateHit = false;
  /** Elites killed under the Rite of Mourning: each one makes you stronger. */
  mourningStacks = 0;
  /** Reliquaries owed (elite kills) not yet turned into a pending choice. */
  reliquariesOwed = 0;
  /** The boss: alive id or 0, and whether it has been beaten. */
  bossId = 0;
  bossBeaten = false;
  bossPhase = 0;
  /** 0 the night; +1 at each exit stayed past. */
  tier = 0;
  /** Hero's storm and pyre gifts. */
  stormT = 0;
  pyreT = 0;
  /** Seconds the hero has stood in candlelight this night, and whether in it now. */
  candleTime = 0;
  heroLit = false;
  /** Named deaths this step, for Last Words' Oath. */
  readonly namedDeaths: NamedDeath[] = [];
  namedDeathCount = 0;
  /** Chain ids in the order first seen. */
  readonly chainsSeen: string[] = [];
  private readonly chainSet = new Set<string>();
  /** Last time each chain fired (to keep the flash honest but not a strobe). */
  private readonly chainLast = new Map<string, number>();
  /** Candle-school casts this step, for the Ossuary Choir to echo. */
  readonly candleCasts: { skill: SkillId; x: number; z: number; yaw: number }[] = [];
  private nextUid = 1;

  constructor(
    readonly build: BuildState,
    mods: Modifiers,
    readonly rng: Random,
  ) {
    this.mods = mods;
    this.flags = readFlags(mods, build);
    this.hero = {
      x: 0,
      z: 0,
      yaw: 0,
      moving: false,
      hp: HERO.life * mods.maxLife,
      hpMax: HERO.life * mods.maxLife,
      hurtT: 99,
      kx: 0,
      kz: 0,
      guard: 0,
      veiled: new Set(),
    };
    this.heroView = {
      x: 0,
      z: 0,
      yaw: 0,
      moving: false,
      hp: this.hero.hp,
      hpMax: this.hero.hpMax,
      guard01: 0,
      hurtT: 99,
    };
    for (let i = 0; i < 8; i++) this.namedDeaths.push({ x: 0, z: 0, hpMax: 0 });
  }

  /** A fresh id for actors and telegraphs (stable across steps while the thing lives). */
  uid(): number {
    return this.nextUid++;
  }

  emit(e: RunEvent): void {
    this.events.push(e);
  }

  /** Damage multiplier the build and the night give a skill with these traits. */
  power(traits: readonly import('./types').Trait[], endless = 0): number {
    let m = 0;
    for (const t of traits) m = Math.max(m, this.mods.damage[t]);
    if (m === 0) m = 1;
    return m * (1 + 0.08 * this.mourningStacks) * (1 + 0.05 * endless);
  }

  /** The Ossuary Choir repeats a cast through this (run.ts wires it to the skill runtimes). */
  echoCast: ((skill: SkillId, x: number, z: number, yaw: number) => void) | null = null;

  /** Honor Guard: the bearers will catch the next blow meant for the hero. */
  honorBlock = false;

  /** Multiplier on extra damage the Named take (Last Words sets it). */
  namedBonus = 0.25;

  /**
   * Deals damage to enemy i. Returns true if this hit killed it. Dying dead ignore hits.
   * `skill` is null for shrines.
   */
  hit(i: number, amount: number, skill: SkillId | null, crit = false): boolean {
    const v = this.en.view;
    if (v.phase[i] === PHASE_DYING) return false;
    let dmg = amount;
    if (v.states[i]! & STATE_BIT.named) dmg *= 1 + this.namedBonus;
    if (!(dmg > 0)) return false;
    const hp = this.en.hp[i]! - dmg;
    this.en.hp[i] = hp;
    v.hp01[i] = Math.max(0, hp / this.en.hpMax[i]!);
    v.hitT[i] = 0;
    if (skill) this.en.lastBy[i] = skillIndex(skill) + 1;
    this.emit({
      type: 'hit',
      enemyId: v.id[i]!,
      x: v.x[i]!,
      z: v.z[i]!,
      amount: Math.round(dmg),
      crit,
      skill,
    });
    if (hp <= 0) {
      this.kill(i);
      return true;
    }
    return false;
  }

  /** Kills enemy i: dying phase, a shard, a grave if the Arc did it, rewards for elites. */
  kill(i: number): void {
    const en = this.en;
    const v = en.view;
    if (v.phase[i] === PHASE_DYING) return;
    const kindIdx = v.kind[i]!;
    const kind: EnemyKind = ENEMY_KINDS[kindIdx]!;
    const x = v.x[i]!;
    const z = v.z[i]!;
    if (v.states[i]! & STATE_BIT.named && this.namedDeathCount < this.namedDeaths.length) {
      const d = this.namedDeaths[this.namedDeathCount++]!;
      d.x = x;
      d.z = z;
      d.hpMax = en.hpMax[i]!;
    }
    v.phase[i] = PHASE_DYING;
    v.phaseT[i] = 0;
    v.hp01[i] = 0;
    v.states[i] = 0;
    en.pinT[i] = 0;
    this.kills++;
    this.emit({ type: 'kill', enemyId: v.id[i]!, kind, x, z });
    const stats = KIND_STATS[kindIdx]!;
    // Open Gate's "twice the shards" comes from twice the dead (director.ts).
    const xp = stats.xp;
    if (xp > 0) this.shards.add(x, z, xp);
    const by = en.lastBy[i]! - 1;
    if (by === 0 /* gravediggers-arc */) this.addGrave(x, z);
    if (en.flags[i]! & F_ELITE) {
      if (this.flags.mourning) this.mourningStacks++;
      if (en.flags[i]! & F_BOSS) {
        this.bossBeaten = true;
        this.bossId = 0;
        this.emit({ type: 'boss', phase: 'dead' });
      } else {
        this.reliquariesOwed++;
      }
    }
  }

  /** Graves: where the Arc buries the dead. Capped; the oldest goes first. */
  graveTtl = 9;
  addGrave(x: number, z: number): Ground {
    if (this.ground.count('grave') >= 36) this.ground.removeOldest('grave', 'gravediggers-arc');
    const g = this.ground.add(
      'grave',
      x,
      z,
      0.9,
      this.graveTtl * this.mods.groundDuration,
      'grave',
      'gravediggers-arc',
    );
    this.emit({ type: 'state', state: 'grave', enemyId: null, x, z });
    return g;
  }

  /** Pins enemy i for `dur` seconds (kind resistance applies). Emits `state` when it lands. */
  pin(i: number, dur: number, skill: SkillId): void {
    const en = this.en;
    const v = en.view;
    if (v.phase[i] === PHASE_DYING) return;
    const d = dur * KIND_STATS[v.kind[i]!]!.pinMul;
    const was = en.pinT[i]! > 0;
    if (d > en.pinT[i]!) en.pinT[i] = d;
    en.pinBy[i] = skillIndex(skill);
    if (!was) {
      v.states[i]! |= STATE_BIT.pinned;
      this.emit({ type: 'state', state: 'pinned', enemyId: v.id[i]!, x: v.x[i]!, z: v.z[i]! });
    }
  }

  /** Breaks a pin (the Wheel shatters it). */
  unpin(i: number): void {
    this.en.pinT[i] = 0;
    this.en.view.states[i]! &= ~STATE_BIT.pinned;
  }

  /** The skill that pinned enemy i. */
  pinner(i: number): SkillId {
    return SKILL_ORDER[this.en.pinBy[i]!] ?? 'coffin-nails';
  }

  /**
   * A chain fired: one skill cashed in a state another left. `first` is set the first time
   * each chain id fires this night. Repeats of one chain id closer than 0.12 s are folded into
   * one event so a slam over ten pinned dead flashes once.
   */
  chain(id: ChainId, from: SkillId, to: SkillId, x: number, z: number): void {
    const first = !this.chainSet.has(id);
    if (!first) {
      const last = this.chainLast.get(id) ?? -1;
      if (this.time - last < 0.12) return;
    }
    if (first) {
      this.chainSet.add(id);
      this.chainsSeen.push(id);
    }
    this.chainLast.set(id, this.time);
    this.emit({ type: 'chain', chainId: id, name: CHAIN_NAME[id], from, to, x, z, first });
  }

  hasChained(id: ChainId): boolean {
    return this.chainSet.has(id);
  }

  /**
   * The hero takes a hit from (sx, sz). Guard and mercy apply. `knock` pushes the hero away
   * unless Pallbearer's Tread holds them. Returns the damage taken.
   */
  hurt(amount: number, sx: number, sz: number, knock = 0, attackerId = 0, elite = false): number {
    const h = this.hero;
    if (h.hp <= 0) return 0;
    if (elite && this.flags.veiledHelm && attackerId > 0 && !h.veiled.has(attackerId)) {
      // The Veiled Helm: the first hit from each elite misses.
      h.veiled.add(attackerId);
      return 0;
    }
    if (this.honorBlock) {
      this.honorBlock = false;
      return 0;
    }
    const dmg = amount * (1 - h.guard);
    h.hp = Math.max(0, h.hp - dmg);
    h.hurtT = 0;
    if (knock > 0 && !this.flags.pallbearersTread) {
      const dx = h.x - sx;
      const dz = h.z - sz;
      const d = Math.hypot(dx, dz) || 1;
      h.kx += (dx / d) * knock;
      h.kz += (dz / d) * knock;
    }
    if (this.flags.mourningPlate) this.plateHit = true;
    this.emit({ type: 'hurt', amount: Math.round(dmg) });
    return dmg;
  }

  heal(amount: number): void {
    const h = this.hero;
    if (h.hp <= 0) return;
    h.hp = Math.min(h.hpMax, h.hp + amount);
  }

  /** Nearest live enemy to (x, z) within r, or -1. Elites count like anyone. */
  nearest(x: number, z: number, r: number): number {
    const n = this.grid.query(this.en, x, z, r, this.q2);
    const v = this.en.view;
    let best = -1;
    let bd = Number.POSITIVE_INFINITY;
    for (let k = 0; k < n; k++) {
      const i = this.q2[k]!;
      const dx = v.x[i]! - x;
      const dz = v.z[i]! - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** The live enemy with the most life within r of (x, z) that passes `skipMask`, or -1. */
  strongest(x: number, z: number, r: number, skipStates = 0): number {
    const n = this.grid.query(this.en, x, z, r, this.q2);
    const v = this.en.view;
    let best = -1;
    let bh = -1;
    for (let k = 0; k < n; k++) {
      const i = this.q2[k]!;
      if (v.states[i]! & skipStates) continue;
      const hp = this.en.hp[i]!;
      if (hp > bh) {
        bh = hp;
        best = i;
      }
    }
    return best;
  }

  /**
   * The point near (x, z) within r where the dead are thickest: the live enemy with the most
   * neighbours within 2.5 m (sampled). Returns its index or -1.
   */
  densest(x: number, z: number, r: number): number {
    const n = this.grid.query(this.en, x, z, r, this.q2);
    const v = this.en.view;
    let best = -1;
    let bc = -1;
    const step = n > 24 ? Math.ceil(n / 24) : 1;
    for (let k = 0; k < n; k += step) {
      const i = this.q2[k]!;
      const c = this.grid.query(this.en, v.x[i]!, v.z[i]!, 2.5, this.q1);
      if (c > bc) {
        bc = c;
        best = i;
      }
    }
    return best;
  }

  /** Live elites and the boss count for targeting by Procession and the pyre. */
  nearestElite(x: number, z: number, r: number): number {
    const v = this.en.view;
    let best = -1;
    let bd = r * r;
    for (let i = 0; i < v.count; i++) {
      if (!(this.en.flags[i]! & F_ELITE) || v.phase[i] === PHASE_DYING) continue;
      const dx = v.x[i]! - x;
      const dz = v.z[i]! - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
}
