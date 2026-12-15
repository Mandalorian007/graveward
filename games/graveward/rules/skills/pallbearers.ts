/**
 * Pallbearers (Bone, summon). Four spirits carry a coffin around you and bring it down hard.
 * Uses Candlelight: the coffin slams twice as hard in candlelight ("Carried by candlelight").
 * Uses Pinned: the coffin crushes the Pinned for three times the damage ("Crushed in place").
 *
 * Ranks (content/skills.ts): 2 the coffin slams more often · 3 +50% slam damage · 4 a second
 * coffin · 5 a wider slam.
 * Oath, Honor Guard: the bearers block enemies (the coffins shove the dead aside) and their
 * shots (every few seconds the bearers catch one blow meant for you).
 * Awakened (Black Ribbon), Procession: the coffins march through the horde to the nearest elite.
 *
 * Funeral March (the union of Passing Bell and Pallbearers) is this skill with the bell aboard:
 * every slam tolls (`createFuneralMarch`). The toll is a plain one: both Oaths are given up, so
 * it does not knell, stun or push. It still flares candlelight, rings again from the Named, and
 * the Bell-Ringer's Rope tolls it a second time.
 */
import { litAt } from '../ground';
import type { OwnedSkill, SkillId } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { BELL } from './bell';
import { endlessOf, harder, knock, oathOf, rankOf, type SkillRuntime } from './common';
import { PLAIN_TOLL, Rings } from './rings';

export const PALL = {
  damage: 56,
  cooldown: 2.8,
  cooldownFast: 0.75,
  radius: 2.0,
  radiusWide: 1.35,
  orbit: 3.2,
  /** Radians per second around you. */
  orbitSpeed: 1.5,
  /** Seconds the coffin is lifted before it lands. */
  lift: 0.35,
  knock: 5,
  /** Carried by candlelight: twice as hard. */
  litMul: 2,
  /** Crushed in place: three times the damage. */
  pinnedMul: 3,
  maxCoffins: 4,
  /** Honor Guard: shove radius around a coffin, shove speed, chip damage, block every n s. */
  guardRadius: 1.6,
  guardShove: 7,
  guardDamage: 4,
  guardBlockEvery: 6,
  /** Procession: march speed, slams on the way, the reach to find an elite, the way back. */
  marchSpeed: 7,
  marchSlamEvery: 0.8,
  marchReach: 22,
  returnSpeed: 10,
  /** Funeral March: more coffins, harder and faster slams, and the toll each slam rings. */
  marchCoffins: 2,
  marchDamage: 54,
  marchCooldown: 1.8,
  marchRadius: 2.5,
  marchToll: 6.5,
} as const;

interface Coffin {
  id: number;
  bearers: number[];
  slamId: number;
  slamT: number;
  slamX: number;
  slamZ: number;
  slamR: number;
  x: number;
  z: number;
  timer: number;
  /** 0 orbit, 1 lifting, then lands. */
  lift: number;
  mode: 'orbit' | 'march' | 'return';
  targetId: number;
  marchT: number;
}

function makeCoffin(w: World, phase: number): Coffin {
  return {
    id: w.uid(),
    bearers: [w.uid(), w.uid(), w.uid(), w.uid()],
    slamId: 0,
    slamT: 1,
    slamX: 0,
    slamZ: 0,
    slamR: 0,
    x: w.hero.x,
    z: w.hero.z,
    timer: 1 + phase,
    lift: -1,
    mode: 'orbit',
    targetId: 0,
    marchT: 0,
  };
}

export function createPallbearers(): SkillRuntime {
  return createCarriers('pallbearers', false);
}

export function createFuneralMarch(): SkillRuntime {
  return createCarriers('funeral-march', true);
}

function createCarriers(id: SkillId, march: boolean): SkillRuntime {
  const coffins: Coffin[] = [];
  const rings = march ? new Rings('funeral-march') : null;
  let angle = 0;
  let blockT = 0;

  const rt: SkillRuntime = {
    id,
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = march ? 6 : rankOf(s);
      const oath = march ? null : oathOf(s);
      const h = w.hero;
      const want = Math.min(
        PALL.maxCoffins,
        (march ? PALL.marchCoffins : rank >= 4 ? 2 : 1) + w.mods.extraSummons,
      );
      while (coffins.length < want) coffins.push(makeCoffin(w, coffins.length * 0.7));
      if (coffins.length > want) coffins.length = want;

      const baseCd = march ? PALL.marchCooldown : PALL.cooldown;
      const cd = baseCd * (!march && rank >= 2 ? PALL.cooldownFast : 1) * w.cdMul;
      const radius =
        (march ? PALL.marchRadius : PALL.radius) * (!march && rank >= 5 ? PALL.radiusWide : 1);
      const dmg =
        (march ? PALL.marchDamage : PALL.damage) *
        (march ? 1 : harder(s, [[3, 1.5]])) *
        w.power(march ? ['summon', 'toll'] : ['summon'], endlessOf(s));
      const tollDmg = march ? BELL.damage * 1.96 * w.power(['toll'], endlessOf(s)) : 0;

      angle += PALL.orbitSpeed * dt;
      let ready = 1;
      for (let c = 0; c < coffins.length; c++) {
        const cf = coffins[c]!;
        const slot = angle + (c * Math.PI * 2) / coffins.length;
        const ox = h.x + Math.sin(slot) * PALL.orbit;
        const oz = h.z + Math.cos(slot) * PALL.orbit;

        // Where the coffin is going.
        if (cf.mode === 'orbit') {
          cf.x = ox;
          cf.z = oz;
        } else if (cf.mode === 'march') {
          const ti = w.en.find(cf.targetId);
          if (ti < 0 || !w.en.alive(ti)) {
            cf.mode = 'return';
          } else {
            const tx = w.en.view.x[ti]! - cf.x;
            const tz = w.en.view.z[ti]! - cf.z;
            const d = Math.hypot(tx, tz);
            if (d > 1.2) {
              const st = Math.min(d, PALL.marchSpeed * dt);
              cf.x += (tx / d) * st;
              cf.z += (tz / d) * st;
            }
            cf.marchT += dt;
            if (cf.lift < 0 && (cf.marchT >= PALL.marchSlamEvery || d <= 1.5)) {
              cf.marchT = 0;
              cf.lift = 0;
              if (d <= 1.5) cf.mode = 'return';
            }
          }
        } else {
          const tx = ox - cf.x;
          const tz = oz - cf.z;
          const d = Math.hypot(tx, tz);
          const st = PALL.returnSpeed * dt;
          if (d <= st + 0.2) cf.mode = 'orbit';
          else {
            cf.x += (tx / d) * st;
            cf.z += (tz / d) * st;
          }
        }

        // The slam cycle.
        if (cf.lift < 0) {
          cf.timer -= dt;
          if (cf.timer <= 0) {
            cf.timer += cd;
            if (cf.timer < 0) cf.timer = cd;
            cf.lift = 0;
            if (oath === 'awakened' && cf.mode === 'orbit') {
              const e = w.nearestElite(h.x, h.z, PALL.marchReach);
              const target = e >= 0 ? e : w.densest(h.x, h.z, 10);
              if (target >= 0) {
                cf.mode = 'march';
                cf.targetId = w.en.view.id[target]!;
                cf.marchT = 0;
                cf.lift = -1; // the first slam comes on the way
              }
            }
          }
        }
        ready = Math.min(ready, cf.timer / cd);
        if (cf.lift >= 0) {
          cf.lift += dt / PALL.lift;
          if (cf.lift >= 1) {
            cf.lift = -1;
            const r = slam(w, id, cf.x, cf.z, radius, dmg);
            cf.slamId = w.uid();
            cf.slamT = 0;
            cf.slamX = cf.x;
            cf.slamZ = cf.z;
            cf.slamR = r;
            if (rings) {
              rings.add(w, cf.x, cf.z, PALL.marchToll, tollDmg);
              if (w.flags.bellRingersRope) {
                rings.add(w, cf.x, cf.z, PALL.marchToll, tollDmg, 0, PLAIN_TOLL, BELL.again);
              }
            }
          }
        }

        // Honor Guard: the coffins shove the dead aside.
        if (oath === 'oath') {
          const n = w.grid.query(w.en, cf.x, cf.z, PALL.guardRadius, w.q0);
          for (let k = 0; k < n; k++) {
            const i = w.q0[k]!;
            knock(w, i, h.x, h.z, PALL.guardShove * dt * 8);
            if (w.en.markC[i] !== ((w.time * 2) | 0)) {
              w.en.markC[i] = (w.time * 2) | 0;
              w.hit(i, PALL.guardDamage * w.power(['summon']), id);
            }
          }
        }

        // Draw: the coffin, its four bearers, and the slam's dust.
        const lift = Math.max(cf.lift, 0);
        const y = 1.1 + Math.sin(lift * Math.PI * 0.5) * 1.6 * (cf.lift >= 0 ? 1 : 0);
        const yaw = slot + Math.PI / 2;
        w.actors.put(cf.id, id, 'coffin', cf.x, y, cf.z, yaw, lift, march ? 1.15 : 1);
        for (let b = 0; b < 4; b++) {
          const fx = b < 2 ? 0.9 : -0.9;
          const sx = b % 2 === 0 ? 0.55 : -0.55;
          const bx = cf.x + Math.sin(yaw) * fx + Math.cos(yaw) * sx;
          const bz = cf.z + Math.cos(yaw) * fx - Math.sin(yaw) * sx;
          w.actors.put(cf.bearers[b]!, id, 'bearer', bx, 0, bz, yaw, lift, 1);
        }
        if (cf.slamT < 1) {
          cf.slamT += dt / 0.3;
          w.actors.put(cf.slamId, id, 'slam', cf.slamX, 0.1, cf.slamZ, 0, cf.slamT, cf.slamR);
        }
      }
      rt.cooldown01 = ready < 0 ? 0 : Math.min(ready, 1);

      if (oath === 'oath') {
        blockT += dt;
        if (blockT >= PALL.guardBlockEvery) {
          blockT = 0;
          w.honorBlock = true;
        }
      } else if (!march) {
        w.honorBlock = false;
      }
      rings?.step(w, dt);
    },
    dispose(w: World) {
      coffins.length = 0;
      rings?.clear();
      if (!march) w.honorBlock = false;
    },
  };
  return rt;
}

/**
 * The coffin comes down at (x, z). Candlelight under it makes it land twice as hard; the pinned
 * under it are crushed. Returns the slam's radius.
 */
export function slam(
  w: World,
  skill: SkillId,
  x: number,
  z: number,
  r0: number,
  d0: number,
): number {
  let dmg = d0;
  const r = r0;
  if (litAt(w, x, z)) {
    dmg *= PALL.litMul;
    // The chain's other end is the candle (or wall of fire) that lit the landing.
    let sx = x;
    let sz = z;
    let best = Number.POSITIVE_INFINITY;
    for (const g of w.ground.live) {
      if (g.kind !== 'candle' && g.kind !== 'fire-wall') continue;
      const d = (g.x - x) ** 2 + (g.z - z) ** 2;
      if (d < best) {
        best = d;
        sx = g.x;
        sz = g.z;
      }
    }
    w.chain('carried-by-candlelight', 'vigil-candles', skill, x, z, sx, sz);
  }
  const v = w.en.view;
  const n = w.grid.query(w.en, x, z, r, w.q1);
  for (let k = 0; k < n; k++) {
    const i = w.q1[k]!;
    if (v.states[i]! & STATE_BIT.pinned) {
      w.chain('crushed-in-place', w.pinner(i), skill, v.x[i]!, v.z[i]!, x, z);
      w.hit(i, dmg * PALL.pinnedMul, skill, true);
    } else if (!w.hit(i, dmg, skill)) {
      knock(w, i, x, z, PALL.knock);
    }
  }
  w.cast(skill, x, z, 0);
  return r;
}
