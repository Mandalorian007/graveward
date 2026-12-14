/**
 * Breaking Wheel (Iron, thrown). The union of Coffin Nails and Hearse Wheel.
 *
 * A wheel studded with coffin nails rolls out two ways at once. On the way out it flings nails to
 * either side that pin what they strike, and it rolls past the Pinned without breaking them. On
 * the way back it rolls over the Pinned for three times the damage and breaks the pin ("Nailed
 * and broken"): it leaves the state it then cashes in.
 *
 * Actors: 'wheel' (as Hearse Wheel draws it) and 'nail' (as Coffin Nails draws it).
 */
import type { OwnedSkill } from '../types';
import { STATE_BIT } from '../types';
import type { World } from '../world';
import { aimFromHero, endlessOf, HitMemory, knock, type SkillRuntime, Timer } from './common';

export const BREAKING = {
  damage: 18,
  cooldown: 3.2,
  range: 11,
  speedOut: 9,
  speedBack: 14,
  radius: 1.1,
  scale: 1.25,
  knock: 4,
  pinnedMul: 3,
  /** Radians between extra wheels from Spare Nails. */
  spread: 0.45,
  /** Seconds between nails flung from one wheel on its way out. */
  flingEvery: 0.16,
  nailDamage: 10,
  nailSpeed: 22,
  nailRange: 6,
  nailRadius: 0.3,
  pin: 1.8,
} as const;

const WHEELS = 8;
const NAILS = 96;

interface Wheel {
  id: number;
  live: boolean;
  out: boolean;
  x: number;
  z: number;
  dx: number;
  dz: number;
  traveled: number;
  fling: number;
  side: number;
  hits: HitMemory;
}

export function createBreakingWheel(): SkillRuntime {
  const timer = new Timer(0.8);
  const wheels: Wheel[] = Array.from({ length: WHEELS }, () => ({
    id: 0,
    live: false,
    out: true,
    x: 0,
    z: 0,
    dx: 0,
    dz: 0,
    traveled: 0,
    fling: 0,
    side: 1,
    hits: new HitMemory(),
  }));
  // Flung nails, struct-of-arrays: each strikes once and stops.
  const nid = new Uint32Array(NAILS);
  const nx = new Float32Array(NAILS);
  const nz = new Float32Array(NAILS);
  const ndx = new Float32Array(NAILS);
  const ndz = new Float32Array(NAILS);
  const ndist = new Float32Array(NAILS);
  let nn = 0;

  const launch = (w: World, yaw: number) => {
    for (const wh of wheels) {
      if (wh.live) continue;
      wh.id = w.uid();
      wh.live = true;
      wh.out = true;
      wh.x = w.hero.x;
      wh.z = w.hero.z;
      wh.dx = Math.sin(yaw);
      wh.dz = Math.cos(yaw);
      wh.traveled = 0;
      wh.fling = 0;
      wh.hits.reset();
      return;
    }
  };

  const fling = (w: World, x: number, z: number, yaw: number) => {
    if (nn >= NAILS) return;
    const k = nn++;
    nid[k] = w.uid();
    nx[k] = x;
    nz[k] = z;
    ndx[k] = Math.sin(yaw);
    ndz[k] = Math.cos(yaw);
    ndist[k] = 0;
  };

  const rt: SkillRuntime = {
    id: 'breaking-wheel',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const h = w.hero;
      const power = w.power(['thrown'], endlessOf(s));
      const dmg = BREAKING.damage * power;
      const nailDmg = BREAKING.nailDamage * power;
      const r = BREAKING.radius * BREAKING.scale;
      const cd = BREAKING.cooldown * w.cdMul;
      if (timer.tick(dt, cd)) {
        const yaw = aimFromHero(w, BREAKING.range + 2);
        const count = 1 + w.mods.extraProjectiles;
        for (let c = 0; c < count; c++) {
          const a = yaw + (c - (count - 1) / 2) * BREAKING.spread;
          launch(w, a);
          launch(w, a + Math.PI);
        }
        w.cast('breaking-wheel', h.x, h.z, yaw);
      }
      rt.cooldown01 = timer.frac(cd);

      for (const wh of wheels) {
        if (!wh.live) continue;
        if (wh.out) {
          const st = BREAKING.speedOut * dt;
          wh.x += wh.dx * st;
          wh.z += wh.dz * st;
          wh.traveled += st;
          wh.fling -= dt;
          if (wh.fling <= 0) {
            // A nail to one side, then the other.
            wh.fling = BREAKING.flingEvery;
            wh.side = -wh.side;
            fling(w, wh.x, wh.z, Math.atan2(wh.dx, wh.dz) + (wh.side * Math.PI) / 2);
          }
          if (wh.traveled >= BREAKING.range || Math.hypot(wh.x, wh.z) > 29) {
            wh.out = false;
            wh.hits.reset();
          }
        } else {
          const dx = h.x - wh.x;
          const dz = h.z - wh.z;
          const d = Math.hypot(dx, dz);
          const st = BREAKING.speedBack * dt;
          if (d <= st + 0.5) {
            wh.live = false;
            continue;
          }
          wh.dx = dx / d;
          wh.dz = dz / d;
          wh.x += wh.dx * st;
          wh.z += wh.dz * st;
        }
        roll(w, wh.x, wh.z, r, dmg, wh.hits, wh.out);
        const home = Math.hypot(wh.x - h.x, wh.z - h.z);
        const t = wh.out
          ? wh.traveled / BREAKING.range / 2
          : 0.5 + 0.5 * (1 - Math.min(1, home / BREAKING.range));
        const yaw = Math.atan2(wh.dx, wh.dz);
        w.actors.put(wh.id, 'breaking-wheel', 'wheel', wh.x, r, wh.z, yaw, t, BREAKING.scale);
      }

      const v = w.en.view;
      for (let k = nn - 1; k >= 0; k--) {
        const st = BREAKING.nailSpeed * dt;
        nx[k]! += ndx[k]! * st;
        nz[k]! += ndz[k]! * st;
        ndist[k]! += st;
        let stop = ndist[k]! >= BREAKING.nailRange;
        if (!stop) {
          const c = w.grid.query(w.en, nx[k]!, nz[k]!, BREAKING.nailRadius + 0.2, w.q1);
          for (let q = 0; q < c; q++) {
            const i = w.q1[q]!;
            if (v.states[i]! & STATE_BIT.pinned) continue;
            if (!w.hit(i, nailDmg, 'breaking-wheel')) w.pin(i, BREAKING.pin, 'breaking-wheel');
            stop = true;
            break;
          }
        }
        if (stop) {
          const last = --nn;
          nid[k] = nid[last]!;
          nx[k] = nx[last]!;
          nz[k] = nz[last]!;
          ndx[k] = ndx[last]!;
          ndz[k] = ndz[last]!;
          ndist[k] = ndist[last]!;
          continue;
        }
        const yaw = Math.atan2(ndx[k]!, ndz[k]!);
        const t = ndist[k]! / BREAKING.nailRange;
        w.actors.put(nid[k]!, 'breaking-wheel', 'nail', nx[k]!, 1, nz[k]!, yaw, t, 1);
      }
    },
    dispose() {
      for (const wh of wheels) wh.live = false;
      nn = 0;
    },
  };
  return rt;
}

/**
 * The wheel rolls over what it touches once per pass. Out, it leaves the Pinned standing (its
 * nails just pinned them); back, it breaks them for three times the damage.
 */
function roll(
  w: World,
  x: number,
  z: number,
  r: number,
  dmg: number,
  hits: HitMemory,
  out: boolean,
): void {
  const n = w.grid.query(w.en, x, z, r, w.q2);
  const v = w.en.view;
  for (let k = 0; k < n; k++) {
    const i = w.q2[k]!;
    const id = v.id[i]!;
    if (hits.has(id)) continue;
    const pinned = (v.states[i]! & STATE_BIT.pinned) !== 0;
    if (out && pinned) continue;
    hits.add(id);
    if (pinned) {
      w.chain('nailed-and-broken', w.pinner(i), 'breaking-wheel', v.x[i]!, v.z[i]!, x, z);
      if (!w.hit(i, dmg * BREAKING.pinnedMul, 'breaking-wheel', true)) {
        w.unpin(i);
        knock(w, i, x, z, BREAKING.knock);
      }
    } else if (!w.hit(i, dmg, 'breaking-wheel')) {
      knock(w, i, x, z, BREAKING.knock);
    }
  }
}
