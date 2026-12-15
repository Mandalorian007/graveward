/**
 * Shrines: places in the yard that help if you walk to them. Fonts heal. The pyre burns a beam
 * into the nearest elite. The storm stone throws arcs at the dead around you for a while. Each
 * recharges after use (`ready01` climbs back to 1).
 */
import { F_ELITE } from './enemies';
import type { Shrine, ShrineFx } from './types';
import type { World } from './world';
import { YARD_SHRINES } from './yard';

export const SHRINE = {
  /** Step this close to use one. */
  reach: 1.5,
  fontHeal: 0.5,
  fontRecharge: 70,
  pyreRecharge: 80,
  pyreTime: 4,
  pyreDps: 180,
  pyreRange: 24,
  stormRecharge: 60,
  stormTime: 6,
  stormEvery: 0.35,
  stormTargets: 4,
  stormRange: 7,
  stormDamage: 14,
} as const;

/** Where they stand: the yard's layout says (`rules/yard.ts`), spread over its districts. */
export const SHRINE_PLACES: readonly { kind: Shrine['kind']; x: number; z: number }[] =
  YARD_SHRINES;

/** Removes one effect without allocating (order does not matter to the view). */
function drop(list: ShrineFx[], fx: ShrineFx): void {
  const k = list.indexOf(fx);
  if (k < 0) return;
  const last = list.pop()!;
  if (last !== fx) list[k] = last;
}

export class Shrines {
  private stormTick = 0;
  private beam: ShrineFx | null = null;
  /** The pyre that last lit: its beam starts there. */
  private pyreX = 0;
  private pyreZ = 0;
  private readonly arcs: ShrineFx[] = [];

  constructor(private readonly w: World) {
    for (const p of SHRINE_PLACES) w.shrines.push({ id: w.uid(), ...p, ready01: 1 });
    for (let k = 0; k < SHRINE.stormTargets; k++) {
      this.arcs.push({ id: w.uid(), kind: 'arc', x: 0, z: 0, x2: 0, z2: 0, t: 1 });
    }
  }

  step(dt: number): void {
    const w = this.w;
    const h = w.hero;
    for (const s of w.shrines) {
      const recharge =
        s.kind === 'font'
          ? SHRINE.fontRecharge
          : s.kind === 'pyre'
            ? SHRINE.pyreRecharge
            : SHRINE.stormRecharge;
      // The fonts are dry (a daily rule): they stay unlit all night.
      if (s.kind === 'font' && w.rule.fontHeal <= 0) {
        s.ready01 = 0;
        continue;
      }
      if (s.ready01 < 1) {
        s.ready01 = Math.min(1, s.ready01 + dt / recharge);
        continue;
      }
      if (Math.hypot(h.x - s.x, h.z - s.z) > SHRINE.reach) continue;
      if (s.kind === 'font' && h.hp >= h.hpMax) continue;
      if (s.kind === 'pyre' && w.nearestElite(h.x, h.z, SHRINE.pyreRange) < 0) continue;
      s.ready01 = 0;
      w.emit({ type: 'shrine', kind: s.kind, x: s.x, z: s.z });
      if (s.kind === 'font') w.heal(h.hpMax * SHRINE.fontHeal * w.rule.fontHeal);
      else if (s.kind === 'pyre') {
        w.pyreT = SHRINE.pyreTime;
        this.pyreX = s.x;
        this.pyreZ = s.z;
      } else {
        w.stormT = SHRINE.stormTime;
        this.stormTick = 0;
      }
    }
    this.stepPyre(dt);
    this.stepStorm(dt);
  }

  private stepPyre(dt: number): void {
    const w = this.w;
    const fx = w.shrineFx;
    if (w.pyreT <= 0) {
      if (this.beam) {
        drop(fx, this.beam);
        this.beam = null;
      }
      return;
    }
    w.pyreT = Math.max(0, w.pyreT - dt);
    const i = w.nearestElite(w.hero.x, w.hero.z, SHRINE.pyreRange * 2);
    if (i < 0) {
      w.pyreT = 0;
      return;
    }
    if (!this.beam) {
      this.beam = { id: w.uid(), kind: 'beam', x: this.pyreX, z: this.pyreZ, x2: 0, z2: 0, t: 0 };
      fx.push(this.beam);
    }
    const v = w.en.view;
    this.beam.x2 = v.x[i]!;
    this.beam.z2 = v.z[i]!;
    this.beam.t = 1 - w.pyreT / SHRINE.pyreTime;
    if (w.en.flags[i]! & F_ELITE) w.hit(i, SHRINE.pyreDps * dt, null);
  }

  private stepStorm(dt: number): void {
    const w = this.w;
    const fx = w.shrineFx;
    for (const a of this.arcs) {
      if (a.t < 1) {
        a.t = Math.min(1, a.t + dt / 0.25);
        if (a.t >= 1) drop(fx, a);
      }
    }
    if (w.stormT <= 0) return;
    w.stormT = Math.max(0, w.stormT - dt);
    this.stormTick -= dt;
    if (this.stormTick > 0) return;
    this.stormTick = SHRINE.stormEvery;
    const h = w.hero;
    const n = w.grid.query(w.en, h.x, h.z, SHRINE.stormRange, w.q1);
    const v = w.en.view;
    const hits = Math.min(n, SHRINE.stormTargets);
    for (let k = 0; k < hits; k++) {
      // Spread the strikes over what is near (deterministic stride).
      const i = w.q1[Math.floor((k * n) / hits)]!;
      const a = this.arcs[k]!;
      a.x = h.x;
      a.z = h.z;
      a.x2 = v.x[i]!;
      a.z2 = v.z[i]!;
      if (a.t >= 1) fx.push(a);
      a.t = 0;
      w.hit(i, SHRINE.stormDamage, null);
    }
  }
}
