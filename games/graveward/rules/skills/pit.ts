/**
 * Unmarked Grave (Bone, ground). A vow, earned by sealing three open graves in one night.
 *
 * Every few seconds a pit opens under the thickest part of the horde near you. First its rim
 * shows (a warning), then it gapes: the dead near it are dragged toward its mouth and hurt, and
 * the common dead it holds under a third of their life are swallowed whole. Elites are only hurt.
 *
 * Ranks (content/skills.ts): 2 opens more often · 3 30% wider · 4 swallows under half their life,
 * up from a third · 5 two pits open at once.
 *
 * Actor 'pit': t runs 0..1 over the pit's life (the rim before `RIM`, the mouth after),
 * scale is its radius.
 */
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { endlessOf, harder, knock, rankOf, type SkillRuntime, Timer } from './common';

export const PIT = {
  cooldown: 6,
  cooldownFast: 4.5,
  /** Seconds the rim shows before it opens, then seconds it stays open. */
  rim: 0.8,
  open: 2.2,
  radius: 3.2,
  wide: 1.3,
  /** The pit opens under the thickest dead within this of you. */
  reach: 12,
  /** Damage per tick to all it holds, and seconds between ticks. */
  damage: 14,
  tick: 0.25,
  /** Pull (knock-back speed toward the mouth) per tick. */
  pull: 3.5,
  /** The common dead under this share of their life are swallowed. */
  swallowBelow: 1 / 3,
  swallowDeep: 0.5,
  /** Two pits at rank 5: the second this far from the first, at the next thickest crowd. */
  apart: 6,
} as const;

const RANK_DAMAGE = [
  [2, 1.15],
  [4, 1.15],
] as const;

const PITS = 2;
const LIFE = PIT.rim + PIT.open;

export function createPit(): SkillRuntime {
  const timer = new Timer(0.6);
  const id = new Uint32Array(PITS);
  const x = new Float32Array(PITS);
  const z = new Float32Array(PITS);
  const r = new Float32Array(PITS);
  /** Seconds since it showed (LIFE or more: closed), and seconds to its next tick. */
  const age = new Float32Array(PITS).fill(LIFE);
  const tick = new Float32Array(PITS);

  const open = (w: World, k: number, px: number, pz: number, radius: number) => {
    id[k] = w.uid();
    x[k] = px;
    z[k] = pz;
    r[k] = radius;
    age[k] = 0;
    tick[k] = 0;
  };

  const rt: SkillRuntime = {
    id: 'unmarked-grave',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const h = w.hero;
      const v = w.en.view;
      const rank = rankOf(s);
      const cd = (rank >= 2 ? PIT.cooldownFast : PIT.cooldown) * w.cdMul;
      const radius = PIT.radius * (rank >= 3 ? PIT.wide : 1) * w.mods.groundRadius;
      if (timer.tick(dt, cd)) {
        const i = w.densest(h.x, h.z, PIT.reach);
        if (i >= 0) {
          const px = v.x[i]!;
          const pz = v.z[i]!;
          open(w, 0, px, pz, radius);
          w.cast('unmarked-grave', px, pz, 0);
          if (rank >= 5) {
            // The second pit: the thickest crowd away from the first, around you.
            const ax = h.x + (h.x - px);
            const az = h.z + (h.z - pz);
            const j = w.densest(ax, az, PIT.apart * 1.5);
            if (j >= 0 && Math.hypot(v.x[j]! - px, v.z[j]! - pz) > PIT.apart) {
              open(w, 1, v.x[j]!, v.z[j]!, radius);
            }
          }
        } else timer.t = Math.min(timer.t, 0.4);
      }
      rt.cooldown01 = timer.frac(cd);

      const below = rank >= 4 ? PIT.swallowDeep : PIT.swallowBelow;
      const dmg =
        PIT.damage * harder(s, RANK_DAMAGE) * w.power(['ground'], endlessOf(s));
      for (let k = 0; k < PITS; k++) {
        if (age[k]! >= LIFE) continue;
        age[k]! += dt;
        if (age[k]! >= PIT.rim) {
          tick[k]! -= dt;
          if (tick[k]! <= 0) {
            tick[k] = PIT.tick;
            const n = w.grid.query(w.en, x[k]!, z[k]!, r[k]!, w.q1);
            for (let q = 0; q < n; q++) {
              const i = w.q1[q]!;
              if (!(w.en.flags[i]! & F_ELITE) && v.hp01[i]! < below) {
                w.execute(i, dmg, 'unmarked-grave');
                continue;
              }
              if (!w.hit(i, dmg, 'unmarked-grave')) knock(w, i, x[k]!, z[k]!, -PIT.pull);
            }
          }
        }
        const t = Math.min(age[k]! / LIFE, 0.999);
        w.actors.put(id[k]!, 'unmarked-grave', 'pit', x[k]!, 0.02, z[k]!, 0, t, r[k]!);
      }
    },
    dispose() {
      age.fill(LIFE);
    },
  };
  return rt;
}
