/**
 * Hearse Wheel (Iron, thrown). A burning wheel rolls out through the horde and comes back.
 * Uses Pinned: the wheel hits the Pinned three times as hard and breaks the pin ("Nailed and
 * broken").
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 a second wheel, rolling the other way · 4 +40%
 * damage and the wheel rolls 50% farther · 5 wheels are 50% bigger.
 * Oath, Last Ride: on the way back, the wheel leaps from pinned enemy to pinned enemy, up to six
 * times.
 * Gear, Sexton's Flail: on the way out the wheel pins what it rolls over instead of knocking it
 * back, so the way home breaks them.
 * Awakened Oath, Runaway (Spare Nails): the wheel never comes back. It rolls on through the yard,
 * glancing off the fence, for `runaway` seconds, and may strike the same enemy again each second.
 */
import { GEAR } from '../../content/gear';
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import {
  aimFromHero,
  endlessOf,
  HitMemory,
  harder,
  knock,
  oathOf,
  rankOf,
  type SkillRuntime,
  Timer,
} from './common';

export const WHEEL = {
  damage: 11,
  cooldown: 3.6,
  range: 9,
  /** Rank 4: rolls this many times as far. */
  rangeLong: 1.5,
  speedOut: 11,
  speedBack: 14,
  radius: 0.9,
  /** Rank 5: this many times as big. */
  bigScale: 1.5,
  knock: 4,
  /** Damage multiplier on a pinned enemy, and the pin breaks. */
  pinnedMul: 3,
  /** Radians between extra wheels from Spare Nails. */
  spread: 0.45,
  /** Last Ride: how many leaps, how far one leap can reach, and how fast the wheel leaps. */
  leaps: 6,
  leapReach: 8,
  leapSpeed: 22,
  /** Sexton's Flail: seconds the way out pins for. */
  flailPin: GEAR['sextons-flail'].params.pin ?? 2.5,
  /** Runaway: seconds a wheel rolls, and how often it may strike the same enemy again. */
  runaway: 4,
  runawayRehit: 1,
  /** Runaway wheels turn back from the fence this far from the middle of the yard. */
  fence: 27,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

const CAP = 8;

interface Wheel {
  id: number;
  live: boolean;
  out: boolean;
  x: number;
  z: number;
  dx: number;
  dz: number;
  traveled: number;
  hits: HitMemory;
  /** Last Ride: leaps made on this way back, and the pinned enemy it is leaping at (0 none). */
  leaps: number;
  leapAt: number;
  /** Runaway: seconds rolled, and seconds since its hit memory was cleared. */
  age: number;
  rehit: number;
}

export function createWheel(): SkillRuntime {
  const timer = new Timer(0.8);
  const wheels: Wheel[] = Array.from({ length: CAP }, () => ({
    id: 0,
    live: false,
    out: true,
    x: 0,
    z: 0,
    dx: 0,
    dz: 0,
    traveled: 0,
    hits: new HitMemory(),
    leaps: 0,
    leapAt: 0,
    age: 0,
    rehit: 0,
  }));

  const launch = (w: World, yaw: number): void => {
    for (let k = 0; k < CAP; k++) {
      const wh = wheels[k]!;
      if (wh.live) continue;
      wh.id = w.uid();
      wh.live = true;
      wh.out = true;
      wh.x = w.hero.x;
      wh.z = w.hero.z;
      wh.dx = Math.sin(yaw);
      wh.dz = Math.cos(yaw);
      wh.traveled = 0;
      wh.leaps = 0;
      wh.leapAt = 0;
      wh.age = 0;
      wh.rehit = 0;
      wh.hits.reset();
      return;
    }
  };

  /** The nearest pinned enemy this wheel has not yet struck on its way back, or -1. */
  const nextPinned = (w: World, wh: Wheel): number => {
    const v = w.en.view;
    const n = w.grid.query(w.en, wh.x, wh.z, WHEEL.leapReach, w.q2);
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (let k = 0; k < n; k++) {
      const i = w.q2[k]!;
      if (!(v.states[i]! & STATE_BIT.pinned) || wh.hits.has(v.id[i]!)) continue;
      const d = (v.x[i]! - wh.x) ** 2 + (v.z[i]! - wh.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const rt: SkillRuntime = {
    id: 'hearse-wheel',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const lastRide = oathOf(s) === 'oath';
      const runaway = oathOf(s) === 'awakened';
      const h = w.hero;
      const scale = rank >= 5 ? WHEEL.bigScale : 1;
      const r = WHEEL.radius * scale;
      const dmg = WHEEL.damage * harder(s, RANK_DAMAGE) * w.power(['thrown'], endlessOf(s));
      const range = WHEEL.range * (rank >= 4 ? WHEEL.rangeLong : 1);

      const cd = WHEEL.cooldown * w.cdMul;
      if (timer.tick(dt, cd)) {
        const yaw = aimFromHero(w, range + 2);
        const count = 1 + w.mods.extraProjectiles;
        for (let c = 0; c < count; c++) {
          const a = yaw + (c - (count - 1) / 2) * WHEEL.spread;
          launch(w, a);
          if (rank >= 3) launch(w, a + Math.PI);
        }
        w.cast('hearse-wheel', h.x, h.z, yaw);
      }
      rt.cooldown01 = timer.frac(cd);

      for (let k = 0; k < CAP; k++) {
        const wh = wheels[k]!;
        if (!wh.live) continue;
        let leaping = false;
        if (runaway) {
          // Runaway: it rolls on and on, turning back into the yard from the fence.
          const step = WHEEL.speedOut * dt;
          wh.x += wh.dx * step;
          wh.z += wh.dz * step;
          wh.age += dt;
          wh.rehit += dt;
          if (wh.rehit >= WHEEL.runawayRehit) {
            wh.rehit = 0;
            wh.hits.reset();
          }
          const d = Math.hypot(wh.x, wh.z);
          if (d > WHEEL.fence) {
            // Reflect the heading off the fence (its normal points out of the yard).
            const nx = wh.x / d;
            const nz = wh.z / d;
            const dot = wh.dx * nx + wh.dz * nz;
            if (dot > 0) {
              wh.dx -= 2 * dot * nx;
              wh.dz -= 2 * dot * nz;
            }
          }
          if (wh.age >= WHEEL.runaway) {
            wh.live = false;
            continue;
          }
          roll(w, wh.x, wh.z, r, dmg, wh.hits, 0);
          w.actors.put(
            wh.id,
            'hearse-wheel',
            'wheel',
            wh.x,
            r,
            wh.z,
            Math.atan2(wh.dx, wh.dz),
            Math.min(wh.age / WHEEL.runaway, 0.999) * 0.5,
            scale,
          );
          continue;
        }
        if (wh.out) {
          const step = WHEEL.speedOut * dt;
          wh.x += wh.dx * step;
          wh.z += wh.dz * step;
          wh.traveled += step;
          if (wh.traveled >= range || Math.hypot(wh.x, wh.z) > 29) {
            wh.out = false;
            wh.hits.reset();
          }
        } else {
          // Last Ride: before it rolls home, the wheel leaps to the nearest pinned enemy.
          let tx = h.x;
          let tz = h.z;
          // A leap is spent once its target is struck (the rim reaches it before the hub does).
          if (wh.leapAt && wh.hits.has(wh.leapAt)) {
            wh.leaps++;
            wh.leapAt = 0;
          }
          if (lastRide && wh.leaps < WHEEL.leaps) {
            let ti = wh.leapAt ? w.en.find(wh.leapAt) : -1;
            if (ti < 0 || !w.en.alive(ti) || !(w.en.view.states[ti]! & STATE_BIT.pinned)) {
              ti = nextPinned(w, wh);
              wh.leapAt = ti >= 0 ? w.en.view.id[ti]! : 0;
            }
            if (ti >= 0) {
              leaping = true;
              tx = w.en.view.x[ti]!;
              tz = w.en.view.z[ti]!;
            }
          }
          const ddx = tx - wh.x;
          const ddz = tz - wh.z;
          const d = Math.hypot(ddx, ddz);
          const step = (leaping ? WHEEL.leapSpeed : WHEEL.speedBack) * dt;
          if (leaping) {
            if (d <= step + r * 0.5) {
              // It lands on the pinned one: `roll` below strikes it and breaks the pin.
              wh.x = tx;
              wh.z = tz;
            } else {
              wh.dx = ddx / d;
              wh.dz = ddz / d;
              wh.x += wh.dx * step;
              wh.z += wh.dz * step;
            }
          } else {
            if (d <= step + 0.5) {
              wh.live = false;
              continue;
            }
            wh.dx = ddx / d;
            wh.dz = ddz / d;
            wh.x += wh.dx * step;
            wh.z += wh.dz * step;
          }
        }
        roll(w, wh.x, wh.z, r, dmg, wh.hits, w.flags.sextonsFlail && wh.out ? WHEEL.flailPin : 0);
        const home = Math.hypot(wh.x - h.x, wh.z - h.z);
        const t = wh.out ? wh.traveled / range / 2 : 0.5 + 0.5 * (1 - Math.min(1, home / range));
        const part = leaping ? 'wheel-leap' : 'wheel';
        w.actors.put(
          wh.id,
          'hearse-wheel',
          part,
          wh.x,
          r,
          wh.z,
          Math.atan2(wh.dx, wh.dz),
          t,
          scale,
        );
      }
    },
    dispose() {
      for (let k = 0; k < CAP; k++) wheels[k]!.live = false;
    },
  };

  return rt;
}

/** The wheel rolls over everything it touches once per pass; pinned dead break. */
function roll(
  w: World,
  x: number,
  z: number,
  r: number,
  dmg: number,
  hits: HitMemory,
  flailPin: number,
): void {
  const n = w.grid.query(w.en, x, z, r, w.q1);
  const v = w.en.view;
  for (let k = 0; k < n; k++) {
    const i = w.q1[k]!;
    const id = v.id[i]!;
    if (hits.has(id)) continue;
    hits.add(id);
    if (v.states[i]! & STATE_BIT.pinned) {
      const from = w.pinner(i);
      w.chain('nailed-and-broken', from, 'hearse-wheel', v.x[i]!, v.z[i]!, x, z);
      // The blow lands while the pin still holds (the Rite of the Bound Dead sees the mark).
      if (!w.hit(i, dmg * WHEEL.pinnedMul, 'hearse-wheel', true)) {
        w.unpin(i);
        knock(w, i, x, z, WHEEL.knock);
      }
    } else if (!w.hit(i, dmg, 'hearse-wheel')) {
      if (flailPin > 0) w.pin(i, flailPin, 'hearse-wheel');
      else knock(w, i, x, z, WHEEL.knock);
    }
  }
}
