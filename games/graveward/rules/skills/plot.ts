/**
 * Grasping Plot (Bone, ground). Hands break out of a patch of ground and hold whatever walks over
 * it (Pinned). Uses Fresh graves: the plot rises from a grave instead, twice as wide, and the
 * grave is spent ("The graves hold").
 *
 * Ranks (content/skills.ts): 2 +40% damage · 3 two plots at a time · 4 +40% damage and plots
 * stay open two seconds longer · 5 plots are 50% wider.
 * Oath, Potter's Field: anything that dies on a plot leaves a fresh grave.
 * Awakened Oath, Hungry Earth (Tallow): plots crawl after the thickest crowd until they close.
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
  radiusWide: 1.5,
  ttl: 3.5,
  ttlMore: 2,
  /** Damage per second while held (ticks twice a second). */
  dps: 4,
  /** Pick the thickest dead within this range of you. */
  reach: 9,
  /** A fresh grave within this range of the spot takes the plot. */
  graveReach: 9,
  graveRadius: 2,
  /**
   * Potter's Field: one new grave at most every this many seconds (the rest of the dead just
   * die). Each grave is a wider plot later, so an open tap here fed itself: the field covered the
   * screen and did half of all the harm in the night.
   */
  fieldEvery: 0.7,
  /** Hungry Earth: metres a second a plot crawls, how far it looks, and how often. */
  crawl: 2.6,
  crawlReach: 7,
  crawlLook: 0.3,
} as const;

/** Hungry Earth: where each crawling plot is headed (by ground id), fixed size. */
const CRAWL_CAP = 8;

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

export function createPlot(): SkillRuntime {
  const timer = new Timer(0.9);
  const crawlId = new Uint32Array(CRAWL_CAP);
  const crawlX = new Float32Array(CRAWL_CAP);
  const crawlZ = new Float32Array(CRAWL_CAP);
  let look = 0;
  let fieldT = 0;
  const rt: SkillRuntime = {
    id: 'grasping-plot',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const cd = PLOT.cooldown * w.cdMul;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        const count = rank >= 3 ? 2 : 1;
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
        w.cast('grasping-plot', h.x, h.z, h.yaw);
      }
      rt.cooldown01 = timer.frac(cd);
      if (oathOf(s) === 'awakened') crawl(w, dt);
      // Potter's Field: anything that died on a plot since the last step leaves a fresh grave.
      if (oathOf(s) === 'oath') {
        const live = w.ground.live;
        fieldT -= dt;
        for (let d = 0; d < w.deathCount && fieldT <= 0; d++) {
          const x = w.deaths[d * 2]!;
          const z = w.deaths[d * 2 + 1]!;
          for (let gi = 0; gi < live.length; gi++) {
            const g = live[gi]!;
            if (g.kind !== 'plot' || (g.x - x) ** 2 + (g.z - z) ** 2 > g.r * g.r) continue;
            w.addGrave(x, z, 'grasping-plot');
            fieldT = PLOT.fieldEvery;
            break;
          }
        }
      }
      w.deathCount = 0;
    },
  };

  /** Hungry Earth: every plot crawls toward the thickest dead near it. */
  const crawl = (w: World, dt: number) => {
    const live = w.ground.live;
    look -= dt;
    const relook = look <= 0;
    if (relook) look = PLOT.crawlLook;
    let k = 0;
    for (let gi = 0; gi < live.length && k < CRAWL_CAP; gi++) {
      const g = live[gi]!;
      if (g.kind !== 'plot' || g.skill !== 'grasping-plot') continue;
      if (relook || crawlId[k] !== g.id) {
        crawlId[k] = g.id;
        const i = w.densest(g.x, g.z, PLOT.crawlReach);
        crawlX[k] = i >= 0 ? w.en.view.x[i]! : g.x;
        crawlZ[k] = i >= 0 ? w.en.view.z[i]! : g.z;
      }
      const dx = crawlX[k]! - g.x;
      const dz = crawlZ[k]! - g.z;
      const d = Math.hypot(dx, dz);
      const st = PLOT.crawl * dt;
      if (d > st) {
        g.x += (dx / d) * st;
        g.z += (dz / d) * st;
      }
      k++;
    }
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
  let r = PLOT.radius * (rank >= 5 ? PLOT.radiusWide : 1);
  const ttl = PLOT.ttl + (rank >= 4 ? PLOT.ttlMore : 0);
  const dmg = PLOT.dps * 0.5 * harder(s, RANK_DAMAGE) * w.power(['ground'], endlessOf(s));
  let px = x;
  let pz = z;
  if (grave >= 0) {
    const g = live[grave]!;
    px = g.x;
    pz = g.z;
    r *= PLOT.graveRadius;
    w.chain(
      'the-graves-hold',
      'gravediggers-arc',
      'grasping-plot',
      px,
      pz,
      w.hero.x,
      w.hero.z,
      g.skill,
      g.keeper,
    );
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
  return g;
}
