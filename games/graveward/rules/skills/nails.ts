/**
 * Coffin Nails (Iron, thrown). A fan of long nails that pin the dead where they stand.
 *
 * Ranks (rules-core's reading until content lands): 2 +40% damage · 3 two more nails, a wider
 * fan · 4 +40% damage, pins hold longer · 5 each nail drives through two more of the dead.
 * Oath, Iron Rain: the nails go up instead of out and fall in a ring on the dead around you,
 * pinning everything they land on.
 */
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { aimFromHero, endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const NAILS = {
  damage: 9,
  cooldown: 1.25,
  count: 3,
  countWide: 5,
  /** Radians between nails in the fan. */
  spread: 0.17,
  speed: 24,
  range: 13,
  /** Hit radius of a nail. */
  radius: 0.3,
  pin: 1.3,
  pinLong: 1.9,
  /** Dead a nail pierces before it stops (rank 5 adds two). */
  pierce: 1,
  pierceDeep: 3,
  /** Iron Rain: nails falling within this radius, the fall time and the impact radius. */
  rainRadius: 7,
  rainCount: 10,
  rainFall: 0.4,
  rainImpact: 0.9,
} as const;

const CAP = 64;

export function createNails(): SkillRuntime {
  const timer = new Timer(0.5);
  // Flying nails, struct-of-arrays.
  const id = new Uint32Array(CAP);
  const x = new Float32Array(CAP);
  const z = new Float32Array(CAP);
  const dx = new Float32Array(CAP);
  const dz = new Float32Array(CAP);
  const dist = new Float32Array(CAP);
  const pierce = new Uint8Array(CAP);
  const lastHit = new Uint32Array(CAP);
  /** 0 flying out, 1 falling (Iron Rain). */
  const mode = new Uint8Array(CAP);
  /** Falling: seconds left. */
  const fall = new Float32Array(CAP);
  let n = 0;

  const add = (w: World, px: number, pz: number, yaw: number, m: number, f: number) => {
    if (n >= CAP) return;
    const k = n++;
    id[k] = w.uid();
    x[k] = px;
    z[k] = pz;
    dx[k] = Math.sin(yaw);
    dz[k] = Math.cos(yaw);
    dist[k] = 0;
    pierce[k] = 0;
    lastHit[k] = 0;
    mode[k] = m;
    fall[k] = f;
  };
  const removeAt = (k: number) => {
    const last = --n;
    if (k === last) return;
    id[k] = id[last]!;
    x[k] = x[last]!;
    z[k] = z[last]!;
    dx[k] = dx[last]!;
    dz[k] = dz[last]!;
    dist[k] = dist[last]!;
    pierce[k] = pierce[last]!;
    lastHit[k] = lastHit[last]!;
    mode[k] = mode[last]!;
    fall[k] = fall[last]!;
  };

  const rt: SkillRuntime = {
    id: 'coffin-nails',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const cd = NAILS.cooldown * w.mods.cooldown;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        const yaw = aimFromHero(w, NAILS.range);
        if (oath) {
          // Iron Rain: nails fall on the dead around you (random dead, else random ground).
          const count = NAILS.rainCount + w.mods.extraProjectiles * 2;
          const near = w.grid.query(w.en, h.x, h.z, NAILS.rainRadius, w.q1);
          for (let c = 0; c < count; c++) {
            let tx: number;
            let tz: number;
            if (near > 0) {
              const i = w.q1[Math.floor(w.rng.next() * near)]!;
              tx = w.en.view.x[i]!;
              tz = w.en.view.z[i]!;
            } else {
              const a = w.rng.next() * Math.PI * 2;
              const r = 2 + w.rng.next() * (NAILS.rainRadius - 2);
              tx = h.x + Math.sin(a) * r;
              tz = h.z + Math.cos(a) * r;
            }
            add(w, tx, tz, w.rng.next() * Math.PI * 2, 1, NAILS.rainFall + c * 0.03);
          }
        } else {
          const count = (rank >= 3 ? NAILS.countWide : NAILS.count) + w.mods.extraProjectiles;
          for (let c = 0; c < count; c++) {
            const off = (c - (count - 1) / 2) * NAILS.spread;
            add(w, h.x, h.z, yaw + off, 0, 0);
          }
        }
        w.emit({ type: 'cast', skill: 'coffin-nails', x: h.x, z: h.z, yaw });
      }
      rt.cooldown01 = timer.frac(cd);

      const dmg = NAILS.damage * harder(s, RANK_DAMAGE) * w.power(['thrown'], endlessOf(s));
      const pin = rank >= 4 ? NAILS.pinLong : NAILS.pin;
      const maxPierce = rank >= 5 ? NAILS.pierceDeep : NAILS.pierce;
      const v = w.en.view;
      for (let k = n - 1; k >= 0; k--) {
        if (mode[k] === 1) {
          fall[k]! -= dt;
          if (fall[k]! <= 0) {
            const c = w.grid.query(w.en, x[k]!, z[k]!, NAILS.rainImpact, w.q1);
            for (let q = 0; q < c; q++) {
              const i = w.q1[q]!;
              if (!w.hit(i, dmg, 'coffin-nails')) w.pin(i, pin, 'coffin-nails');
            }
            removeAt(k);
            continue;
          }
          w.actors.put(
            id[k]!,
            'coffin-nails',
            'nail-fall',
            x[k]!,
            fall[k]! * 12,
            z[k]!,
            Math.atan2(dx[k]!, dz[k]!),
            1 - fall[k]! / NAILS.rainFall,
            1,
          );
          continue;
        }
        const step = NAILS.speed * dt;
        x[k]! += dx[k]! * step;
        z[k]! += dz[k]! * step;
        dist[k]! += step;
        const c = w.grid.query(w.en, x[k]!, z[k]!, NAILS.radius, w.q1);
        let stop = false;
        for (let q = 0; q < c; q++) {
          const i = w.q1[q]!;
          if (v.id[i] === lastHit[k]) continue;
          lastHit[k] = v.id[i]!;
          if (!w.hit(i, dmg, 'coffin-nails')) w.pin(i, pin, 'coffin-nails');
          pierce[k]!++;
          if (pierce[k]! >= maxPierce) {
            stop = true;
            break;
          }
        }
        if (stop || dist[k]! >= NAILS.range || Math.hypot(x[k]!, z[k]!) > 31) {
          removeAt(k);
          continue;
        }
        w.actors.put(
          id[k]!,
          'coffin-nails',
          'nail',
          x[k]!,
          1,
          z[k]!,
          Math.atan2(dx[k]!, dz[k]!),
          dist[k]! / NAILS.range,
          1,
        );
      }
    },
    dispose() {
      n = 0;
    },
  };
  return rt;
}

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;
