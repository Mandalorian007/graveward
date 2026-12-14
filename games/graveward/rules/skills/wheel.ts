/**
 * Hearse Wheel (Iron, thrown). A burning wheel rolls out through the horde and comes back.
 * Uses Pinned: a pinned enemy the wheel rolls over takes heavy bonus damage and the pin
 * shatters (chain "Nailed and broken").
 *
 * Ranks (rules-core's reading until content lands): 2 +40% damage · 3 rolls farther, a bigger
 * wheel · 4 +40% damage · 5 a second wheel, rolling the other way.
 * Oath, Black Carriage: the wheel never comes back; it circles you without end.
 */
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
  damage: 20,
  cooldown: 3.2,
  range: 9,
  rangeLong: 13,
  speedOut: 11,
  speedBack: 14,
  radius: 0.9,
  bigScale: 1.3,
  knock: 4,
  /** Damage multiplier on a pinned enemy, and the pin shatters. */
  pinnedMul: 2.5,
  /** Radians between extra wheels from Spare Nails. */
  spread: 0.45,
  /** Black Carriage: orbit radius, angular speed, and seconds between hits on one enemy. */
  orbit: 4.5,
  orbitSpeed: 1.9,
  orbitRehit: 0.6,
} as const;

const CAP = 8;

export function createWheel(): SkillRuntime {
  const timer = new Timer(0.8);
  const wheels = Array.from({ length: CAP }, () => ({
    id: 0,
    live: false,
    out: true,
    x: 0,
    z: 0,
    dx: 0,
    dz: 0,
    traveled: 0,
    hits: new HitMemory(),
    spin: 0,
  }));
  let carriageAngle = 0;
  const carriageIds = new Uint32Array(CAP);
  const carriageHits = Array.from({ length: CAP }, () => new HitMemory());
  let carriageT = 0;

  const rt: SkillRuntime = {
    id: 'hearse-wheel',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const h = w.hero;
      const scale = rank >= 3 ? WHEEL.bigScale : 1;
      const r = WHEEL.radius * scale;
      const dmg = WHEEL.damage * harder(s, RANK_DAMAGE) * w.power(['thrown'], endlessOf(s));
      const extra = w.mods.extraProjectiles;

      if (oath) {
        // Black Carriage: wheels circle the hero without end.
        rt.cooldown01 = 0;
        for (const wh of wheels) wh.live = false;
        const count = (rank >= 5 ? 2 : 1) + extra;
        carriageAngle += WHEEL.orbitSpeed * dt;
        carriageT += dt;
        if (carriageT >= WHEEL.orbitRehit) {
          carriageT -= WHEEL.orbitRehit;
          for (const m of carriageHits) m.reset();
        }
        for (let c = 0; c < count && c < CAP; c++) {
          if (carriageIds[c] === 0) carriageIds[c] = w.uid();
          const a = carriageAngle + (c * Math.PI * 2) / count;
          const x = h.x + Math.sin(a) * WHEEL.orbit;
          const z = h.z + Math.cos(a) * WHEEL.orbit;
          roll(w, x, z, r, dmg, carriageHits[c]!);
          w.actors.put(
            carriageIds[c]!,
            'hearse-wheel',
            'wheel',
            x,
            r,
            z,
            a + Math.PI / 2,
            1,
            scale,
          );
        }
        return;
      }

      const cd = WHEEL.cooldown * w.mods.cooldown;
      if (timer.tick(dt, cd)) {
        const yaw = aimFromHero(w, WHEEL.range + 2);
        const count = 1 + extra;
        for (let c = 0; c < count; c++) {
          launch(w, yaw + (c - (count - 1) / 2) * WHEEL.spread);
          if (rank >= 5) launch(w, yaw + Math.PI + (c - (count - 1) / 2) * WHEEL.spread);
        }
        w.emit({ type: 'cast', skill: 'hearse-wheel', x: h.x, z: h.z, yaw });
      }
      rt.cooldown01 = timer.frac(cd);
      const range = rank >= 3 ? WHEEL.rangeLong : WHEEL.range;

      for (const wh of wheels) {
        if (!wh.live) continue;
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
          const tx = h.x - wh.x;
          const tz = h.z - wh.z;
          const d = Math.hypot(tx, tz);
          const step = WHEEL.speedBack * dt;
          if (d <= step + 0.5) {
            wh.live = false;
            continue;
          }
          wh.dx = tx / d;
          wh.dz = tz / d;
          wh.x += wh.dx * step;
          wh.z += wh.dz * step;
        }
        roll(w, wh.x, wh.z, r, dmg, wh.hits);
        const t = wh.out
          ? wh.traveled / range / 2
          : 0.5 + 0.5 * (1 - Math.min(1, dist(wh, h) / range));
        w.actors.put(
          wh.id,
          'hearse-wheel',
          'wheel',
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
      for (const wh of wheels) wh.live = false;
    },
  };

  function launch(w: World, yaw: number): void {
    const wh = wheels.find((x) => !x.live);
    if (!wh) return;
    wh.id = w.uid();
    wh.live = true;
    wh.out = true;
    wh.x = w.hero.x;
    wh.z = w.hero.z;
    wh.dx = Math.sin(yaw);
    wh.dz = Math.cos(yaw);
    wh.traveled = 0;
    wh.hits.reset();
  }

  return rt;
}

function dist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** The wheel rolls over everything it touches once per pass; pinned dead break. */
function roll(w: World, x: number, z: number, r: number, dmg: number, hits: HitMemory): void {
  const n = w.grid.query(w.en, x, z, r, w.q1);
  const v = w.en.view;
  for (let k = 0; k < n; k++) {
    const i = w.q1[k]!;
    const id = v.id[i]!;
    if (hits.has(id)) continue;
    hits.add(id);
    if (v.states[i]! & STATE_BIT.pinned) {
      const from = w.pinner(i);
      w.chain('nailed-and-broken', from, 'hearse-wheel', v.x[i]!, v.z[i]!);
      w.unpin(i);
      if (!w.hit(i, dmg * WHEEL.pinnedMul, 'hearse-wheel', true)) knock(w, i, x, z, WHEEL.knock);
    } else if (!w.hit(i, dmg, 'hearse-wheel')) {
      knock(w, i, x, z, WHEEL.knock);
    }
  }
}

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;
