/**
 * Passing Bell (Candle, toll). A toll that spreads outward and sets things off.
 * Uses Candlelight: the toll detonates every candle it reaches (chain "Toll for the flame").
 * Uses Named: the toll echoes again around the Named (chain "The bell knows the name").
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 the toll spreads 50% farther · 4 +40% damage and
 * the toll stuns the dead for half a second · 5 the toll knocks the dead back three steps.
 * Oath, Death Knell: any enemy under 15% life when the toll reaches it dies outright (elites and
 * the Bell-Eater take a heavy blow instead).
 * Gear, Bell-Ringer's Rope: a second toll, a moment after the first.
 * Awakened Oath, Vespers (Tallow): where the toll stops spreading, it lights three candles
 * (Candlelight; the next toll sets them off).
 */
import { GEAR } from '../../content/gear';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { placeCandle } from './candles';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';
import { RING, Rings, type TollOpts } from './rings';

export const BELL = {
  damage: 12,
  cooldown: 3.8,
  radius: 5.5,
  /** Rank 3: the toll spreads this many times as far. */
  radiusWide: 1.5,
  /** Rank 4: seconds the toll stuns. */
  stun: 0.5,
  /** Bell-Ringer's Rope: seconds before the second toll. */
  again: GEAR['bell-ringers-rope'].params.delay ?? 0.8,
  /** Vespers: candles lit where the toll stops, and how far in from its edge. */
  vespers: 3,
  vespersIn: 0.85,
} as const;

/** The candles Vespers lights: plain rank 1 Vigil Candles, credited to the Passing Bell. */
const VESPERS_CANDLE: OwnedSkill = { id: 'vigil-candles', rank: 1, oath: null, endless: 0 };

/** The toll a Passing Bell of this rank strikes (written into `out`, no allocation). */
export function bellToll(s: OwnedSkill, out: TollOpts): TollOpts {
  const rank = rankOf(s);
  out.knell = oathOf(s) === 'oath';
  out.stun = rank >= 4 ? BELL.stun : 0;
  out.push = rank >= 5 ? RING.push : 0;
  return out;
}

export function bellRadius(s: OwnedSkill): number {
  return BELL.radius * (rankOf(s) >= 3 ? BELL.radiusWide : 1);
}

export function bellDamage(w: World, s: OwnedSkill): number {
  return BELL.damage * harder(s, RANK_DAMAGE) * w.power(['toll'], endlessOf(s));
}

export function createBell(): SkillRuntime {
  const timer = new Timer(1.2);
  const rings = new Rings('passing-bell');
  let bellId = 0;
  let bellT = 1;
  const opts: TollOpts = { knell: false, stun: 0, push: 0 };
  // Vespers: one toll's candles wait until its ring has spread (seconds left, where, how far).
  let vespersT = -1;
  let vx = 0;
  let vz = 0;
  let vr = 0;
  let vTurn = 0;
  const toll = (w: World, s: OwnedSkill, x: number, z: number, mul: number) => {
    const max = bellRadius(s);
    const dmg = bellDamage(w, s) * mul;
    bellToll(s, opts);
    rings.add(w, x, z, max, dmg, 0, opts, 0);
    if (w.flags.bellRingersRope) rings.add(w, x, z, max, dmg, 0, opts, BELL.again);
  };
  const rt: SkillRuntime = {
    id: 'passing-bell',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const cd = BELL.cooldown * w.cdMul;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        toll(w, s, h.x, h.z, 1);
        if (oathOf(s) === 'awakened') {
          vr = bellRadius(s) * BELL.vespersIn;
          vespersT = vr / RING.speed;
          vx = h.x;
          vz = h.z;
        }
        bellId = w.uid();
        bellT = 0;
        w.cast('passing-bell', h.x, h.z, h.yaw);
        w.noteCandleCast('passing-bell', h.x, h.z, h.yaw);
      }
      rt.cooldown01 = timer.frac(cd);
      if (vespersT >= 0) {
        vespersT -= dt;
        if (vespersT < 0) {
          vTurn += 0.9;
          for (let c = 0; c < BELL.vespers; c++) {
            const a = vTurn + (c * Math.PI * 2) / BELL.vespers;
            placeCandle(
              w,
              VESPERS_CANDLE,
              vx + Math.sin(a) * vr,
              vz + Math.cos(a) * vr,
              0,
              1,
              'passing-bell',
            );
          }
        }
      }
      if (bellT < 1) {
        bellT += dt / 0.6;
        w.actors.put(bellId, 'passing-bell', 'bell', h.x, 3, h.z, h.yaw, bellT, 1);
      }
      rings.step(w, dt);
    },
    echo(w: World, s: OwnedSkill, x: number, z: number, _yaw: number, strength = 1) {
      toll(w, s, x, z, strength);
    },
    dispose() {
      rings.clear();
    },
  };
  return rt;
}

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;
