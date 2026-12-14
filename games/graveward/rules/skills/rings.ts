/**
 * Toll rings: the Passing Bell's sound made solid. A ring grows from where it was struck, hits
 * each of the dead once as its front passes, detonates candlelight it reaches, and echoes on the
 * Named. Shared by Passing Bell, Funeral March (every slam tolls) and the Ossuary Choir.
 */
import type { SkillId } from '../types';
import { STATE_BIT } from '../types';
import { HEAVY_BLOW, type World } from '../world';
import { knock } from './common';

export const RING = {
  /** Metres per second the ring's front travels. */
  speed: 15,
  /** Rank 5 of the bell: knock-back speed that carries one of the common dead three metres. */
  push: 18,
  /** Toll for the flame: a candle the ring reaches bursts for this much damage in its pool. */
  burst: 22,
  /** Death Knell: the dead under this share of their life die when the toll reaches them. */
  knellBelow: 0.15,
} as const;

/** What a toll does besides its damage (the bell's ranks and Oath). */
export interface TollOpts {
  /** Death Knell. */
  knell: boolean;
  /** Seconds the dead it reaches are stunned (0 for none). */
  stun: number;
  /** Knock-back speed (0 for none). */
  push: number;
}

export const PLAIN_TOLL: TollOpts = { knell: false, stun: 0, push: 0 };

const CAP = 32;
const DET = 16;

/** Ring kind, for the actor part: 'ring' (a toll), 'echo' (the toll again, from the Named). */
type RingKind = 0 | 1;
const PART = ['ring', 'echo'] as const;

export class Rings {
  private readonly id = new Uint32Array(CAP);
  private readonly x = new Float32Array(CAP);
  private readonly z = new Float32Array(CAP);
  private readonly r = new Float32Array(CAP);
  private readonly max = new Float32Array(CAP);
  private readonly dmg = new Float32Array(CAP);
  private readonly kind = new Uint8Array(CAP);
  private readonly knell = new Uint8Array(CAP);
  private readonly stun = new Float32Array(CAP);
  private readonly push = new Float32Array(CAP);
  private readonly delay = new Float32Array(CAP);
  /** Candle ids each ring already burst. */
  private readonly det = new Float64Array(CAP * DET);
  private readonly detN = new Uint8Array(CAP);
  private n = 0;

  constructor(
    /** The skill the rings belong to (hit events, chain `to`, actor skill). */
    readonly skill: SkillId,
  ) {}

  get count(): number {
    return this.n;
  }

  /**
   * Strikes a toll at (x, z): a ring out to `max` metres dealing `dmg`. `delay` holds it back
   * (the Bell-Ringer's Rope's second toll).
   */
  add(
    w: World,
    x: number,
    z: number,
    max: number,
    dmg: number,
    kind: RingKind = 0,
    opts: TollOpts = PLAIN_TOLL,
    delay = 0,
  ): void {
    if (this.n >= CAP) return;
    const k = this.n++;
    this.id[k] = w.uid();
    this.x[k] = x;
    this.z[k] = z;
    this.r[k] = 0;
    this.max[k] = max;
    this.dmg[k] = dmg;
    this.kind[k] = kind;
    this.knell[k] = opts.knell ? 1 : 0;
    this.stun[k] = opts.stun;
    this.push[k] = opts.push;
    this.delay[k] = delay;
    this.detN[k] = 0;
  }

  clear(): void {
    this.n = 0;
  }

  step(w: World, dt: number): void {
    const v = w.en.view;
    for (let k = this.n - 1; k >= 0; k--) {
      if (this.delay[k]! > 0) {
        this.delay[k]! -= dt;
        if (this.delay[k]! <= 0) {
          w.cast(this.skill, this.x[k]!, this.z[k]!, 0);
        }
        continue;
      }
      const prev = this.r[k]!;
      const r = Math.min(this.max[k]!, prev + RING.speed * dt);
      this.r[k] = r;
      const x = this.x[k]!;
      const z = this.z[k]!;
      const pass = this.id[k]!;
      const dmg = this.dmg[k]!;
      const kind = this.kind[k]!;
      // The front: everything whose near edge it crossed this step (each body struck once, with
      // no per-enemy marks, so any number of rings can overlap).
      const n = w.grid.query(w.en, x, z, r, w.q1);
      for (let q = 0; q < n; q++) {
        const i = w.q1[q]!;
        const edge = Math.hypot(v.x[i]! - x, v.z[i]! - z) - w.en.r[i]!;
        if (prev > 0 && edge <= prev) continue;
        // A toll that throws the dead outruns its own front for a moment; it must not strike
        // them again when it catches up.
        if (w.en.markA[i] === pass) continue;
        w.en.markA[i] = pass;
        const named = (v.states[i]! & STATE_BIT.named) !== 0;
        const ex = v.x[i]!;
        const ez = v.z[i]!;
        // The bell knows the name: the toll rings again from where the Named stands (even if
        // this toll is the one that kills it).
        if (named && kind === 0) {
          w.chain('the-bell-knows-the-name', 'last-words', this.skill, ex, ez, x, z);
          this.addEcho(w, k, ex, ez);
        }
        // Death Knell: under 15% life when the toll reaches it, it dies outright (elites and
        // the Bell-Eater take a heavy blow instead).
        const killed =
          this.knell[k] && v.hp01[i]! < RING.knellBelow
            ? w.execute(i, HEAVY_BLOW, this.skill)
            : w.hit(i, dmg, this.skill);
        if (!killed) {
          if (this.push[k]! > 0) knock(w, i, x, z, this.push[k]!);
          if (this.stun[k]! > 0) w.stun(i, this.stun[k]!);
        }
      }
      // Candlelight the front reaches bursts.
      if (kind === 0) {
        for (const g of w.ground.live) {
          if (g.kind !== 'candle') continue;
          const d = Math.hypot(g.x - x, g.z - z);
          if (d > r || this.burst(k, g.id)) continue;
          this.markBurst(k, g.id);
          w.chain('toll-for-the-flame', 'vigil-candles', this.skill, g.x, g.z, x, z, g.skill);
          const c = w.grid.query(w.en, g.x, g.z, g.r, w.q2);
          for (let q = 0; q < c; q++) w.hit(w.q2[q]!, RING.burst * (dmg / 12), this.skill);
        }
      }
      if (r >= this.max[k]!) {
        this.removeAt(k);
        continue;
      }
      w.actors.put(pass, this.skill, PART[kind]!, x, 0.3, z, 0, r / this.max[k]!, r);
    }
  }

  /** The same toll again (same reach, damage and ranks) from (x, z); it does not echo again. */
  private addEcho(w: World, from: number, x: number, z: number): void {
    if (this.n >= CAP) return;
    const k = this.n++;
    this.id[k] = w.uid();
    this.x[k] = x;
    this.z[k] = z;
    this.r[k] = 0;
    this.max[k] = this.max[from]!;
    this.dmg[k] = this.dmg[from]!;
    this.kind[k] = 1;
    this.knell[k] = this.knell[from]!;
    this.stun[k] = this.stun[from]!;
    this.push[k] = this.push[from]!;
    this.delay[k] = 0;
    this.detN[k] = 0;
  }

  private burst(k: number, gid: number): boolean {
    const n = this.detN[k]!;
    for (let j = 0; j < n; j++) if (this.det[k * DET + j] === gid) return true;
    return false;
  }

  private markBurst(k: number, gid: number): void {
    const n = this.detN[k]!;
    if (n >= DET) return;
    this.det[k * DET + n] = gid;
    this.detN[k] = n + 1;
  }

  private removeAt(k: number): void {
    const last = --this.n;
    if (k === last) return;
    this.id[k] = this.id[last]!;
    this.x[k] = this.x[last]!;
    this.z[k] = this.z[last]!;
    this.r[k] = this.r[last]!;
    this.max[k] = this.max[last]!;
    this.dmg[k] = this.dmg[last]!;
    this.kind[k] = this.kind[last]!;
    this.knell[k] = this.knell[last]!;
    this.stun[k] = this.stun[last]!;
    this.push[k] = this.push[last]!;
    this.delay[k] = this.delay[last]!;
    this.detN[k] = this.detN[last]!;
    for (let j = 0; j < DET; j++) this.det[k * DET + j] = this.det[last * DET + j]!;
  }
}
