/**
 * Grasping Plot (Bone, ground). Hands break out of a patch of ground and hold whatever walks over
 * it (Pinned). Uses Fresh graves: the plot rises from a grave instead, wider and stronger, and
 * the grave is spent ("The graves hold").
 *
 * Ranks (rules-core's reading until content lands): 2 +40% damage · 3 a wider plot · 4 +40%
 * damage, the plot holds longer · 5 two plots at a time.
 * Oath, Potter's Field: when a plot closes it drags everything in it under for heavy damage.
 *
 * Holding and ticking live in ground.ts; this file picks the spot.
 */
import { type Ground, USED_BY_PLOT } from '../pools';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const PLOT = {
  cooldown: 4.2,
  radius: 2.2,
  radiusWide: 1.3,
  ttl: 3.5,
  ttlLong: 1.4,
  /** Damage per second while held (ticks twice a second). */
  dps: 6,
  /** Pick the thickest dead within this range of you. */
  reach: 9,
  /** A fresh grave within this range of the spot takes the plot. */
  graveReach: 9,
  graveRadius: 1.35,
  graveDamage: 2,
  graveTtl: 1.3,
  /** Potter's Field: damage when a plot closes. */
  closeDamage: 45,
} as const;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

export function createPlot(): SkillRuntime {
  const timer = new Timer(0.9);
  const rt: SkillRuntime = {
    id: 'grasping-plot',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const cd = PLOT.cooldown * w.mods.cooldown;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        const count = rank >= 5 ? 2 : 1;
        for (let c = 0; c < count; c++) {
          const i = w.densest(h.x, h.z, PLOT.reach);
          let x: number;
          let z: number;
          if (i >= 0) {
            x = w.en.view.x[i]!;
            z = w.en.view.z[i]!;
          } else {
            x = h.x + Math.sin(h.yaw) * 3;
            z = h.z + Math.cos(h.yaw) * 3;
          }
          if (c === 1) {
            // The second plot opens on the other side of you.
            x = h.x - (x - h.x);
            z = h.z - (z - h.z);
          }
          openPlot(w, s, x, z);
        }
        w.emit({ type: 'cast', skill: 'grasping-plot', x: h.x, z: h.z, yaw: h.yaw });
      }
      rt.cooldown01 = timer.frac(cd);
    },
  };
  return rt;
}

export function openPlot(w: World, s: OwnedSkill, x: number, z: number): Ground {
  const rank = rankOf(s);
  let grave = -1;
  let bd = PLOT.graveReach * PLOT.graveReach;
  const live = w.ground.live;
  for (let gi = 0; gi < live.length; gi++) {
    const g = live[gi]!;
    if (g.kind !== 'grave' || g.used & USED_BY_PLOT) continue;
    const d = (g.x - x) ** 2 + (g.z - z) ** 2;
    if (d < bd) {
      bd = d;
      grave = gi;
    }
  }
  let r = PLOT.radius * (rank >= 3 ? PLOT.radiusWide : 1);
  let ttl = PLOT.ttl * (rank >= 4 ? PLOT.ttlLong : 1);
  let dmg = PLOT.dps * 0.5 * harder(s, RANK_DAMAGE) * w.power(['ground'], endlessOf(s));
  let px = x;
  let pz = z;
  if (grave >= 0) {
    const g = live[grave]!;
    px = g.x;
    pz = g.z;
    r *= PLOT.graveRadius;
    ttl *= PLOT.graveTtl;
    dmg *= PLOT.graveDamage;
    w.chain('the-graves-hold', 'gravediggers-arc', 'grasping-plot', px, pz);
    w.ground.removeAt(grave);
  }
  const g = w.ground.add(
    'plot',
    px,
    pz,
    r * w.mods.groundRadius,
    ttl * w.mods.groundDuration,
    'pinned',
    'grasping-plot',
  );
  g.dmg = dmg;
  g.tick = 0.1;
  g.aux = oathOf(s) ? PLOT.closeDamage * w.power(['ground'], endlessOf(s)) : 0;
  return g;
}
