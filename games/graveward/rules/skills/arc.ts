/**
 * Gravedigger's Arc (Iron, swing). A wide spade swing; everything it kills is buried and leaves a
 * fresh grave (World.kill does the burying when the Arc dealt the last hit).
 *
 * Ranks (pitch, verbatim): 2 +40% damage · 3 a full half-circle · 4 +40% damage and graves last
 * longer · 5 a second swing behind you.
 * Oath, Sexton: fresh graves pull nearby dead toward them.
 * Awakened (Whetstone), Six Feet Under: the swing opens a trench that swallows weakened enemies.
 * Gear, The Long Spade: twice the reach, slower swings.
 */
import { GEAR } from '../../content/gear';
import { F_ELITE } from '../enemies';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import {
  aimFromHero,
  angleDiff,
  endlessOf,
  harder,
  knock,
  oathOf,
  rankOf,
  type SkillRuntime,
  Timer,
} from './common';

export const ARC = {
  damage: 25,
  cooldown: 1.3,
  reach: 3.2,
  /** Half-angle of the swing: 60 degrees (a 120-degree sweep), 90 from rank 3. */
  half: Math.PI / 3,
  halfWide: Math.PI / 2,
  /** Seconds the swing takes on screen. */
  swingTime: 0.22,
  /** Delay before the rank-5 back swing. */
  backDelay: 0.14,
  graveTtl: 9,
  graveTtlLong: 15,
  knock: 3,
  /** Sexton: graves pull the dead within this radius at this speed. */
  sextonRadius: 3.8,
  sextonPull: 2.4,
  /** Six Feet Under: trench radius, life, and the life fraction below which it swallows. */
  trenchRadius: 1.7,
  trenchTtl: 2.6,
  trenchBelow: 0.35,
  /** The Long Spade (content/gear.ts): twice the reach, 35% slower. */
  longReach: GEAR['long-spade'].params.reach ?? 2,
  longCooldown: GEAR['long-spade'].params.cooldown ?? 1.35,
} as const;

export function createArc(): SkillRuntime {
  const timer = new Timer(0.3);
  const swings = [
    { id: 0, live: false, t: 0, yaw: 0, delay: 0, done: false, wide: false, reach: 0 },
    { id: 0, live: false, t: 0, yaw: 0, delay: 0, done: false, wide: false, reach: 0 },
  ];
  const rt: SkillRuntime = {
    id: 'gravediggers-arc',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const long = w.flags.longSpade;
      const cd = ARC.cooldown * w.cdMul * (long ? ARC.longCooldown : 1);
      const reach = ARC.reach * (long ? ARC.longReach : 1);
      w.graveTtl = rank >= 4 ? ARC.graveTtlLong : ARC.graveTtl;
      if (timer.tick(dt, cd)) {
        const yaw = aimFromHero(w, reach + 3);
        const wide = rank >= 3;
        arm(w, swings[0]!, yaw, 0, wide, reach);
        if (rank >= 5) arm(w, swings[1]!, yaw + Math.PI, ARC.backDelay, wide, reach);
        w.cast('gravediggers-arc', w.hero.x, w.hero.z, yaw);
      }
      rt.cooldown01 = timer.frac(cd);
      const dmg = ARC.damage * harder(s, RANK_DAMAGE) * w.power(['swing'], endlessOf(s));
      for (const sw of swings) {
        if (!sw.live) continue;
        if (sw.delay > 0) {
          sw.delay -= dt;
          continue;
        }
        if (!sw.done) {
          sw.done = true;
          strike(w, sw.yaw, sw.wide ? ARC.halfWide : ARC.half, sw.reach, dmg);
          if (oath === 'awakened') openTrench(w, sw.yaw, sw.reach);
        }
        sw.t += dt / ARC.swingTime;
        if (sw.t >= 1) {
          sw.live = false;
          continue;
        }
        const h = w.hero;
        w.actors.put(
          sw.id,
          'gravediggers-arc',
          sw.wide ? 'swing-half' : 'swing',
          h.x,
          1,
          h.z,
          sw.yaw,
          sw.t,
          sw.reach / ARC.reach,
        );
      }
      if (oath === 'oath') sexton(w);
    },
  };
  return rt;
}

const RANK_DAMAGE = [
  [2, 1.4],
  [4, 1.4],
] as const;

function arm(
  w: World,
  sw: {
    id: number;
    live: boolean;
    t: number;
    yaw: number;
    delay: number;
    done: boolean;
    wide: boolean;
    reach: number;
  },
  yaw: number,
  delay: number,
  wide: boolean,
  reach: number,
): void {
  sw.id = w.uid();
  sw.live = true;
  sw.t = 0;
  sw.yaw = yaw;
  sw.delay = delay;
  sw.done = false;
  sw.wide = wide;
  sw.reach = reach;
}

/** Hits everything in the swing's sector. Kills by the Arc become graves (World.kill). */
export function strike(w: World, yaw: number, half: number, reach: number, dmg: number): number {
  const h = w.hero;
  const v = w.en.view;
  const n = w.grid.query(w.en, h.x, h.z, reach, w.q0);
  let hits = 0;
  for (let k = 0; k < n; k++) {
    const i = w.q0[k]!;
    const dx = v.x[i]! - h.x;
    const dz = v.z[i]! - h.z;
    const d = Math.hypot(dx, dz);
    // A body that overlaps the hero is always in the swing; otherwise check the sector, with
    // slack for the body's radius.
    if (d > w.en.r[i]! + 0.5) {
      const slack = Math.asin(Math.min(1, w.en.r[i]! / d));
      if (Math.abs(angleDiff(Math.atan2(dx, dz), yaw)) > half + slack) continue;
    }
    hits++;
    if (!w.hit(i, dmg, 'gravediggers-arc')) knock(w, i, h.x, h.z, ARC.knock);
  }
  return hits;
}

function openTrench(w: World, yaw: number, reach: number): void {
  const h = w.hero;
  const d = reach * 0.6;
  const g = w.ground.add(
    'trench',
    h.x + Math.sin(yaw) * d,
    h.z + Math.cos(yaw) * d,
    ARC.trenchRadius * w.mods.groundRadius,
    ARC.trenchTtl * w.mods.groundDuration,
    null,
    'gravediggers-arc',
  );
  g.aux = ARC.trenchBelow;
}

/** Sexton: every fresh grave pulls the dead near it toward it. */
function sexton(w: World): void {
  const v = w.en.view;
  for (const g of w.ground.live) {
    if (g.kind !== 'grave') continue;
    const n = w.grid.query(w.en, g.x, g.z, ARC.sextonRadius, w.q1);
    for (let k = 0; k < n; k++) {
      const i = w.q1[k]!;
      if (w.en.flags[i]! & F_ELITE) continue;
      const dx = g.x - v.x[i]!;
      const dz = g.z - v.z[i]!;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) continue;
      w.en.px[i]! += (dx / d) * ARC.sextonPull;
      w.en.pz[i]! += (dz / d) * ARC.sextonPull;
    }
  }
}
