/**
 * Passing Bell (Candle, toll). A toll that spreads outward and sets things off.
 * Uses Candlelight: the toll detonates every candle it reaches (chain "Toll for the flame").
 * Uses Named: the toll echoes again around the Named (chain "The bell knows the name").
 *
 * Ranks (rules-core's reading until content lands): 2 +40% damage · 3 the toll carries farther
 * · 4 +40% damage · 5 it tolls twice.
 * Oath, Death Knell: the dead the toll kills toll too.
 * Gear, Bell-Ringer's Rope: one more toll.
 */
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';
import { Rings } from './rings';

export const BELL = {
  damage: 12,
  cooldown: 3.8,
  radius: 7,
  radiusWide: 9.5,
  /** Seconds between tolls when it tolls more than once. */
  again: 0.45,
} as const;

export function bellDamage(w: World, s: OwnedSkill): number {
  return BELL.damage * harder(s, RANK_DAMAGE) * w.power(['toll'], endlessOf(s));
}

export function createBell(): SkillRuntime {
  const timer = new Timer(1.2);
  const rings = new Rings('passing-bell');
  let bellId = 0;
  let bellT = 1;
  const toll = (w: World, s: OwnedSkill, x: number, z: number) => {
    const rank = rankOf(s);
    const max = rank >= 3 ? BELL.radiusWide : BELL.radius;
    const dmg = bellDamage(w, s);
    const knell = oathOf(s) !== null;
    const times = (rank >= 5 ? 2 : 1) + (w.flags.bellRingersRope ? 1 : 0);
    for (let t = 0; t < times; t++) rings.add(w, x, z, max, dmg, 0, knell, t * BELL.again);
  };
  const rt: SkillRuntime = {
    id: 'passing-bell',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const cd = BELL.cooldown * w.mods.cooldown;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        toll(w, s, h.x, h.z);
        bellId = w.uid();
        bellT = 0;
        w.emit({ type: 'cast', skill: 'passing-bell', x: h.x, z: h.z, yaw: h.yaw });
        w.candleCasts.push({ skill: 'passing-bell', x: h.x, z: h.z, yaw: h.yaw });
      }
      rt.cooldown01 = timer.frac(cd);
      if (bellT < 1) {
        bellT += dt / 0.6;
        w.actors.put(bellId, 'passing-bell', 'bell', h.x, 3, h.z, h.yaw, bellT, 1);
      }
      rings.step(w, dt);
    },
    echo(w: World, s: OwnedSkill, x: number, z: number) {
      toll(w, s, x, z);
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
