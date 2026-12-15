/**
 * The dead: a preallocated struct-of-arrays store with swap-remove and stable ids, the per-kind
 * numbers, and a uniform-grid spatial hash. Pure data and loops: no allocation after creation.
 */
import type { EnemyKind, EnemyView } from './types';

/** Most of the dead alive at once (the brief's ~600, with headroom for summons). */
export const ENEMY_CAP = 640;

export const K_SHAMBLER = 0;
export const K_WRAITH = 1;
export const K_BRUTE = 2;
export const K_KNIGHT = 3;
export const K_BELL_EATER = 4;

/** Phases the art reads (`EnemyView.phase`). */
export const PHASE_RISING = 0;
export const PHASE_ACTIVE = 1;
export const PHASE_DYING = 2;

export interface KindStats {
  kind: EnemyKind;
  name: string;
  hp: number;
  /** Metres per second. */
  speed: number;
  /** Body radius in metres. */
  r: number;
  /** Contact (or attack) damage before Guard. */
  dmg: number;
  /** Shard value on death. */
  xp: number;
  /** Separation weight: heavy bodies shove light ones. */
  mass: number;
  /** Multiplier on how long pins hold this kind. */
  pinMul: number;
  /** 0..1: how much this kind ignores the crowd (wraiths drift through it). */
  ghost: number;
  /** Seconds spent rising from the ground. */
  rise: number;
  /** Seconds spent dying (the art's death animation). */
  die: number;
}

/** Indexed like `ENEMY_KINDS`. Every number is listed in docs/design/game-design.md. */
export const KIND_STATS: readonly KindStats[] = [
  {
    kind: 'shambler',
    name: 'Shambler',
    hp: 10,
    speed: 2.1,
    r: 0.45,
    dmg: 6,
    xp: 1,
    mass: 1,
    pinMul: 1,
    ghost: 0,
    rise: 0.8,
    die: 0.6,
  },
  {
    kind: 'wraith',
    name: 'Wraith',
    hp: 7,
    speed: 4.6,
    r: 0.4,
    dmg: 5,
    xp: 1,
    mass: 0.5,
    pinMul: 1,
    ghost: 0.85,
    rise: 0.6,
    die: 0.5,
  },
  {
    kind: 'brute',
    name: 'Brute',
    hp: 60,
    speed: 1.5,
    r: 0.8,
    dmg: 12,
    xp: 4,
    mass: 4,
    pinMul: 0.7,
    ghost: 0,
    rise: 1.1,
    die: 0.8,
  },
  {
    kind: 'grave-knight',
    name: 'Grave Knight',
    hp: 700,
    speed: 2.0,
    r: 1.0,
    dmg: 24,
    xp: 30,
    mass: 20,
    pinMul: 0.35,
    ghost: 0,
    rise: 2.0,
    die: 1.4,
  },
  {
    kind: 'bell-eater',
    name: 'The Bell-Eater',
    hp: 8400,
    speed: 1.6,
    r: 1.8,
    dmg: 30,
    xp: 0,
    mass: 200,
    pinMul: 0.15,
    ghost: 0,
    rise: 3.0,
    die: 3.0,
  },
];

export const F_ELITE = 1;
export const F_BOSS = 2;

export class Enemies {
  readonly view: EnemyView;
  readonly hp = new Float32Array(ENEMY_CAP);
  readonly hpMax = new Float32Array(ENEMY_CAP);
  readonly r = new Float32Array(ENEMY_CAP);
  readonly speed = new Float32Array(ENEMY_CAP);
  readonly dmg = new Float32Array(ENEMY_CAP);
  /** Seconds left pinned. */
  readonly pinT = new Float32Array(ENEMY_CAP);
  /** Seconds it has been pinned without a break, and seconds until it can be pinned again. */
  readonly pinAge = new Float32Array(ENEMY_CAP);
  readonly pinRest = new Float32Array(ENEMY_CAP);
  /** Index into SKILL_ORDER of the skill that pinned this one (for chain events). */
  readonly pinBy = new Uint8Array(ENEMY_CAP);
  /** Seconds until this one may hit the hero again. */
  readonly atkCd = new Float32Array(ENEMY_CAP);
  /** Knockback velocity, decays. */
  readonly kx = new Float32Array(ENEMY_CAP);
  readonly kz = new Float32Array(ENEMY_CAP);
  /** External pull velocity this step (Sexton, Potter's Field), cleared each step. */
  readonly px = new Float32Array(ENEMY_CAP);
  readonly pz = new Float32Array(ENEMY_CAP);
  readonly flags = new Uint8Array(ENEMY_CAP);
  /** Per-pass hit marks so a big actor hits each of the dead once per pass. */
  readonly markA = new Uint32Array(ENEMY_CAP);
  readonly markB = new Uint32Array(ENEMY_CAP);
  readonly markC = new Uint32Array(ENEMY_CAP);
  /** Which skill dealt the last hit (SKILL_ORDER index + 1; 0 none). Graves follow the Arc. */
  readonly lastBy = new Uint8Array(ENEMY_CAP);
  /** Seconds this one has stood in candlelight (Deathwatch-ready; also scorch ticks). */
  readonly litT = new Float32Array(ENEMY_CAP);
  /** Seconds left stunned (the Passing Bell at rank 4): it neither walks nor strikes. */
  readonly stunT = new Float32Array(ENEMY_CAP);
  /** Seconds into a Brute's swing (0 none): it plants its feet and raises its fists, then strikes. */
  readonly swingT = new Float32Array(ENEMY_CAP);
  /** The view's `wind01`, always present here. */
  readonly wind01 = new Float32Array(ENEMY_CAP);

  private nextId = 1;
  private readonly all: (Float32Array | Uint8Array | Uint32Array)[];

  constructor() {
    this.view = {
      count: 0,
      id: new Uint32Array(ENEMY_CAP),
      kind: new Uint8Array(ENEMY_CAP),
      x: new Float32Array(ENEMY_CAP),
      z: new Float32Array(ENEMY_CAP),
      yaw: new Float32Array(ENEMY_CAP),
      hp01: new Float32Array(ENEMY_CAP),
      states: new Uint8Array(ENEMY_CAP),
      phase: new Uint8Array(ENEMY_CAP),
      phaseT: new Float32Array(ENEMY_CAP),
      hitT: new Float32Array(ENEMY_CAP),
      wind01: this.wind01,
    };
    const v = this.view;
    this.all = [
      v.id,
      v.kind,
      v.x,
      v.z,
      v.yaw,
      v.hp01,
      v.states,
      v.phase,
      v.phaseT,
      v.hitT,
      this.hp,
      this.hpMax,
      this.r,
      this.speed,
      this.dmg,
      this.pinT,
      this.pinAge,
      this.pinRest,
      this.pinBy,
      this.atkCd,
      this.kx,
      this.kz,
      this.px,
      this.pz,
      this.flags,
      this.markA,
      this.markB,
      this.markC,
      this.lastBy,
      this.litT,
      this.stunT,
      this.swingT,
      this.wind01,
    ];
  }

  get count(): number {
    return this.view.count;
  }

  /** Adds one of the dead, rising. Returns its index, or -1 when the store is full. */
  spawn(kind: number, x: number, z: number, hpScale: number, dmgScale: number, yaw = 0): number {
    const v = this.view;
    if (v.count >= ENEMY_CAP) return -1;
    const i = v.count++;
    const k = KIND_STATS[kind]!;
    v.id[i] = this.nextId++;
    v.kind[i] = kind;
    v.x[i] = x;
    v.z[i] = z;
    v.yaw[i] = yaw;
    v.hp01[i] = 1;
    v.states[i] = 0;
    v.phase[i] = PHASE_RISING;
    v.phaseT[i] = 0;
    v.hitT[i] = 99;
    this.hpMax[i] = k.hp * hpScale;
    this.hp[i] = this.hpMax[i]!;
    this.r[i] = k.r;
    this.speed[i] = k.speed;
    this.dmg[i] = k.dmg * dmgScale;
    this.pinT[i] = 0;
    this.pinAge[i] = 0;
    this.pinRest[i] = 0;
    this.pinBy[i] = 0;
    this.atkCd[i] = 0.5;
    this.kx[i] = 0;
    this.kz[i] = 0;
    this.px[i] = 0;
    this.pz[i] = 0;
    this.flags[i] = kind === K_KNIGHT ? F_ELITE : kind === K_BELL_EATER ? F_BOSS | F_ELITE : 0;
    this.markA[i] = 0;
    this.markB[i] = 0;
    this.markC[i] = 0;
    this.lastBy[i] = 0;
    this.litT[i] = 0;
    this.stunT[i] = 0;
    this.swingT[i] = 0;
    this.wind01[i] = 0;
    return i;
  }

  /** Removes index i by moving the last one into it. Ids stay with their enemy. */
  remove(i: number): void {
    const last = --this.view.count;
    if (i === last) return;
    for (const a of this.all) a[i] = a[last]!;
  }

  /** The index of the enemy with this id, trying `hint` first. -1 if it is gone. */
  find(id: number, hint = -1): number {
    const v = this.view;
    if (hint >= 0 && hint < v.count && v.id[hint] === id) return hint;
    for (let i = 0; i < v.count; i++) if (v.id[i] === id) return i;
    return -1;
  }

  /** Alive and targetable: not dying. Rising dead can be hit. */
  alive(i: number): boolean {
    return this.view.phase[i] !== PHASE_DYING;
  }
}

// ------------------------------------------------------------------ grid ----

const CELL = 2;
/**
 * The grid is centred on the hero and reaches well past the edge of the screen, whatever the
 * size or shape of the yard. Anything farther off is kept in the border cells, so a query out
 * there is still right, only slower.
 */
const HALF = 44;
const DIM = Math.ceil((HALF * 2) / CELL);

/** A counting-sort uniform grid round the hero, rebuilt each step in O(n). */
export class Grid {
  readonly start = new Int32Array(DIM * DIM + 1);
  readonly items = new Int32Array(ENEMY_CAP);
  private readonly cellOf = new Int32Array(ENEMY_CAP);

  /** The grid's centre, set by `rebuild`. */
  private ox = 0;
  private oz = 0;

  cell(x: number, z: number): number {
    let cx = Math.floor((x - this.ox + HALF) / CELL);
    let cz = Math.floor((z - this.oz + HALF) / CELL);
    if (cx < 0) cx = 0;
    else if (cx >= DIM) cx = DIM - 1;
    if (cz < 0) cz = 0;
    else if (cz >= DIM) cz = DIM - 1;
    return cz * DIM + cx;
  }

  rebuild(e: Enemies, ox = 0, oz = 0): void {
    this.ox = ox;
    this.oz = oz;
    const v = e.view;
    const n = v.count;
    const start = this.start;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      const c = this.cell(v.x[i]!, v.z[i]!);
      this.cellOf[i] = c;
      start[c + 1]!++;
    }
    for (let c = 0; c < DIM * DIM; c++) start[c + 1]! += start[c]!;
    // Fill using a running cursor: reuse cellOf as the write slot after reading it.
    for (let i = 0; i < n; i++) {
      const c = this.cellOf[i]!;
      this.items[start[c]!++] = i;
    }
    // start[c] now points at the end of cell c: shift back by one cell.
    for (let c = DIM * DIM; c > 0; c--) start[c] = start[c - 1]!;
    start[0] = 0;
  }

  /**
   * Writes the indices of the live (not dying) dead whose bodies touch the circle into `out`.
   * Returns how many. `out` must be ENEMY_CAP long.
   */
  query(e: Enemies, x: number, z: number, r: number, out: Int32Array, withDying = false): number {
    const v = e.view;
    const pad = r + 2;
    const last = DIM - 1;
    const x0 = Math.max(0, Math.min(last, Math.floor((x - this.ox - pad + HALF) / CELL)));
    const x1 = Math.max(0, Math.min(last, Math.floor((x - this.ox + pad + HALF) / CELL)));
    const z0 = Math.max(0, Math.min(last, Math.floor((z - this.oz - pad + HALF) / CELL)));
    const z1 = Math.max(0, Math.min(last, Math.floor((z - this.oz + pad + HALF) / CELL)));
    let n = 0;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = cz * DIM + cx;
        const end = this.start[c + 1]!;
        for (let k = this.start[c]!; k < end; k++) {
          const i = this.items[k]!;
          if (i >= v.count) continue;
          if (!withDying && v.phase[i] === PHASE_DYING) continue;
          const dx = v.x[i]! - x;
          const dz = v.z[i]! - z;
          const rr = r + e.r[i]!;
          if (dx * dx + dz * dz <= rr * rr) out[n++] = i;
        }
      }
    }
    return n;
  }
}
