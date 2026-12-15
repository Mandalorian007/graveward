/**
 * Fence Line (Iron, ground). A row of iron pickets bursts from the ground across the thickest of
 * the dead, or across a brute that comes near. Leaves Pinned: everything a picket spears is hurt and held on it. While the row
 * stands the common dead cannot cross it (elites and the Bell-Eater walk through).
 *
 * Why it leaves Pinned and does not use it: three skills already cash Pinned in (the Wheel, the
 * Pallbearers, the Ravens) and only two leave it. A row pins a whole line of the dead at once,
 * which is the shape the Wheel rolls down and the coffin lands on (the pitch's "Nailed Down").
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 eleven pickets in the row instead of seven ·
 * 4 +40% damage, and the fence stands 2 seconds longer · 5 a second row bursts up behind the
 * first.
 * Oath, No Trespass: the dead that walk into a standing fence are speared on it: hurt, and
 * Pinned.
 * Awakened Oath, Driven Deep (Tallow): each second a row stands, its pickets drive up again and
 * spear what is on them, at `driven` of the burst's damage.
 *
 * Actors: one 'row' per standing row. x,z = its middle, y = how many pickets (plus 0..0.4 while
 * Driven Deep drives them up again), yaw = the way the
 * row runs, t = 0..1 of its standing time, scale = half its length (m).
 */
import { F_ELITE, K_BRUTE } from '../enemies';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const FENCE = {
  damage: 120,
  cooldown: 2.5,
  pickets: 7,
  /** Rank 3. */
  picketsMore: 11,
  /** Metres between pickets. */
  spacing: 0.9,
  pin: 1.5,
  /**
   * Seconds a row stands. Never longer than the cooldown at rank 1: a fence that never comes down
   * makes standing still safe (review.test "standing still does kill you").
   */
  stand: 2.5,
  /** Rank 4. */
  standMore: 2,
  /** The row bursts up across the thickest of the dead within this of you. */
  reach: 7,
  /** A brute within this of you is fenced before the thickest of the pack. */
  brute: 6,
  /** Never closer to you than this. */
  near: 1.6,
  /** Half the depth of the band a bursting row spears. */
  spear: 0.55,
  /** How far each side of the row the dead are kept. */
  wall: 0.45,
  /** Rank 5: the second row is this much farther from you. */
  secondGap: 1.9,
  /** No Trespass: walking into the fence does this share of the row's damage. */
  contact: 0.5,
  /** Driven Deep: seconds between drives, and the share of the burst's damage each one does. */
  driveEvery: 1,
  driven: 0.6,
  maxRows: 8,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

const MAX = FENCE.maxRows;

export function createFence(): SkillRuntime {
  const timer = new Timer(0.9);
  const id = new Uint32Array(MAX);
  const cx = new Float32Array(MAX);
  const cz = new Float32Array(MAX);
  /** Unit vector along the row. */
  const ux = new Float32Array(MAX);
  const uz = new Float32Array(MAX);
  const half = new Float32Array(MAX);
  const count = new Uint8Array(MAX);
  const ttl = new Float32Array(MAX);
  const life = new Float32Array(MAX);
  /** Driven Deep: seconds to the row's next drive. */
  const drive = new Float32Array(MAX);
  let n = 0;

  /** Everything standing on row k is speared: hurt, and held on the picket. */
  const spear = (w: World, k: number, dmg: number) => {
    const x = cx[k]!;
    const z = cz[k]!;
    const ax = ux[k]!;
    const az = uz[k]!;
    const h = half[k]!;
    const v = w.en.view;
    const c = w.grid.query(w.en, x, z, h + FENCE.spear + 0.3, w.q0);
    for (let q = 0; q < c; q++) {
      const i = w.q0[q]!;
      const dx = v.x[i]! - x;
      const dz = v.z[i]! - z;
      const along = dx * ax + dz * az;
      const across = dx * az - dz * ax;
      const r = w.en.r[i]!;
      if (Math.abs(along) > h + 0.3 + r || Math.abs(across) > FENCE.spear + r) continue;
      if (!w.hit(i, dmg, 'fence-line')) w.pin(i, FENCE.pin, 'fence-line');
    }
  };

  const erupt = (
    w: World,
    x: number,
    z: number,
    ax: number,
    az: number,
    pickets: number,
    stand: number,
    dmg: number,
  ) => {
    let k = n;
    if (n >= MAX) {
      // Full: the row with the least time left goes.
      k = 0;
      for (let r = 1; r < n; r++) if (ttl[r]! < ttl[k]!) k = r;
    } else n++;
    const h = ((pickets - 1) * FENCE.spacing) / 2;
    id[k] = w.uid();
    cx[k] = x;
    cz[k] = z;
    ux[k] = ax;
    uz[k] = az;
    half[k] = h;
    count[k] = pickets;
    ttl[k] = stand;
    life[k] = stand;
    drive[k] = FENCE.driveEvery;
    spear(w, k, dmg);
  };

  const rt: SkillRuntime = {
    id: 'fence-line',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s) === 'oath';
      const driven = oathOf(s) === 'awakened';
      const h = w.hero;
      const v = w.en.view;
      const en = w.en;
      const cd = FENCE.cooldown * w.cdMul;
      const dmg = FENCE.damage * harder(s, RANK_DAMAGE) * w.power(['ground'], endlessOf(s));
      if (timer.tick(dt, cd)) {
        // A brute coming for you is fenced first; otherwise the thickest of the pack.
        let t = -1;
        let bd = FENCE.brute * FENCE.brute;
        const c = w.grid.query(en, h.x, h.z, FENCE.brute, w.q0);
        for (let q = 0; q < c; q++) {
          const i = w.q0[q]!;
          if (v.kind[i] !== K_BRUTE || en.pinT[i]! > 0) continue;
          const d2 = (v.x[i]! - h.x) ** 2 + (v.z[i]! - h.z) ** 2;
          if (d2 < bd) {
            bd = d2;
            t = i;
          }
        }
        if (t < 0) t = w.densest(h.x, h.z, FENCE.reach);
        if (t < 0) {
          // Nothing to fence in: wait for the dead to come.
          timer.t = 0.25;
        } else {
          let dx = v.x[t]! - h.x;
          let dz = v.z[t]! - h.z;
          let d = Math.hypot(dx, dz);
          if (d < 1e-4) {
            dx = Math.sin(h.yaw);
            dz = Math.cos(h.yaw);
            d = 1;
          }
          dx /= d;
          dz /= d;
          const out = Math.max(d, FENCE.near);
          const x = h.x + dx * out;
          const z = h.z + dz * out;
          // The row runs across the way to the pack.
          const ax = dz;
          const az = -dx;
          const pickets = rank >= 3 ? FENCE.picketsMore : FENCE.pickets;
          const stand =
            (FENCE.stand + (rank >= 4 ? FENCE.standMore : 0)) * Math.max(1, w.mods.groundDuration);
          erupt(w, x, z, ax, az, pickets, stand, dmg);
          if (rank >= 5) {
            erupt(
              w,
              x + dx * FENCE.secondGap,
              z + dz * FENCE.secondGap,
              ax,
              az,
              pickets,
              stand,
              dmg,
            );
          }
          w.cast('fence-line', x, z, Math.atan2(ax, az));
        }
      }
      rt.cooldown01 = timer.frac(cd);

      for (let k = n - 1; k >= 0; k--) {
        ttl[k]! -= dt;
        if (ttl[k]! <= 0) {
          n--;
          if (k !== n) {
            id[k] = id[n]!;
            cx[k] = cx[n]!;
            cz[k] = cz[n]!;
            ux[k] = ux[n]!;
            uz[k] = uz[n]!;
            half[k] = half[n]!;
            count[k] = count[n]!;
            ttl[k] = ttl[n]!;
            life[k] = life[n]!;
            drive[k] = drive[n]!;
          }
          continue;
        }
        if (driven) {
          drive[k]! -= dt;
          if (drive[k]! <= 0) {
            // Driven Deep: the pickets drive up again (the burst's sound and dust once more).
            drive[k]! += FENCE.driveEvery;
            spear(w, k, dmg * FENCE.driven);
            w.cast('fence-line', cx[k]!, cz[k]!, Math.atan2(ux[k]!, uz[k]!));
          }
        }
        const x = cx[k]!;
        const z = cz[k]!;
        const ax = ux[k]!;
        const az = uz[k]!;
        const hl = half[k]!;
        // The common dead cannot cross a standing row: whoever walks into it is put back on
        // their own side.
        const c = w.grid.query(en, x, z, hl + FENCE.wall + 0.3, w.q0);
        for (let q = 0; q < c; q++) {
          const i = w.q0[q]!;
          if (en.flags[i]! & F_ELITE || en.pinT[i]! > 0) continue;
          const dx = v.x[i]! - x;
          const dz = v.z[i]! - z;
          const along = dx * ax + dz * az;
          if (Math.abs(along) > hl + 0.3) continue;
          const across = dx * az - dz * ax;
          if (Math.abs(across) >= FENCE.wall) continue;
          if (oath && en.pinRest[i]! <= 0) {
            // No Trespass: speared on the standing fence.
            if (w.hit(i, dmg * FENCE.contact, 'fence-line')) continue;
            w.pin(i, FENCE.pin, 'fence-line');
            if (en.pinT[i]! > 0) continue;
          }
          const side = across > 0 ? 1 : across < 0 ? -1 : (v.id[i]! & 1) === 0 ? 1 : -1;
          const push = side * FENCE.wall - across;
          v.x[i] = v.x[i]! + az * push;
          v.z[i] = v.z[i]! - ax * push;
        }
        w.actors.put(
          id[k]!,
          'fence-line',
          'row',
          x,
          // Driven Deep: a fraction on the count while the pickets drive up again.
          count[k]! + (driven ? 0.4 * Math.max(0, 1 - (FENCE.driveEvery - drive[k]!) / 0.15) : 0),
          z,
          Math.atan2(ax, az),
          1 - ttl[k]! / life[k]!,
          hl,
        );
      }
    },
    dispose() {
      n = 0;
    },
  };
  return rt;
}
