/**
 * Vigil Candles (Candle, ground). You leave lit candles behind you; their light scorches the dead
 * and marks them with Candlelight. Uses Fresh graves: a candle set on a grave burns wider and
 * longer (chain "A light for the dead").
 *
 * Ranks (pitch, verbatim): 2 candles burn longer · 3 +50% scorch damage · 4 two candles at a
 * time · 5 a wider pool of light.
 * Oath, Wake: standing in candlelight heals you.
 * Awakened (Tallow), Thousand Lights: flame arcs between candles, building walls of fire.
 *
 * Scorch ticks, lighting the dead, and walls burning live in ground.ts; this file places
 * candles and builds the walls.
 */
import { type Ground, USED_BY_CANDLE } from '../pools';
import type { OwnedSkill } from '../types';
import type { World } from '../world';
import { endlessOf, harder, oathOf, rankOf, type SkillRuntime, Timer } from './common';

export const CANDLES = {
  cooldown: 2.4,
  radius: 2.6,
  radiusWide: 1.3,
  ttl: 6,
  ttlLong: 1.5,
  /** Scorch damage per second (ticks twice a second). */
  dps: 7,
  /** Candles alive at once (rank 4 doubles it). */
  max: 4,
  /** A grave within this range of you takes the candle. */
  graveReach: 7,
  graveRadius: 1.35,
  graveTtl: 1.5,
  /** Wake: life per second while you stand in candlelight. */
  wakeHeal: 3,
  /** Thousand Lights: candles this close join with a wall of fire. */
  wallReach: 8,
  wallDps: 12,
  maxWalls: 6,
  /** Seconds between wall rebuilds. */
  wallEvery: 0.5,
  /** Rank 4: the second candle is set this far behind the first. */
  pairGap: 2.6,
} as const;

export function createCandles(): SkillRuntime {
  const timer = new Timer(0.6);
  let wallT = 0;
  const rt: SkillRuntime = {
    id: 'vigil-candles',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const cd = CANDLES.cooldown * w.mods.cooldown;
      const h = w.hero;
      if (timer.tick(dt, cd)) {
        placeCandle(w, s, h.x, h.z);
        if (rank >= 4) {
          placeCandle(
            w,
            s,
            h.x - Math.sin(h.yaw) * CANDLES.pairGap,
            h.z - Math.cos(h.yaw) * CANDLES.pairGap,
          );
        }
        w.emit({ type: 'cast', skill: 'vigil-candles', x: h.x, z: h.z, yaw: h.yaw });
        w.candleCasts.push({ skill: 'vigil-candles', x: h.x, z: h.z, yaw: h.yaw });
      }
      rt.cooldown01 = timer.frac(cd);
      // Wake: standing in candlelight heals (heroLit is from the last ground pass).
      if (oath === 'oath' && w.heroLit) w.heal(CANDLES.wakeHeal * dt);
      if (oath === 'awakened') {
        wallT -= dt;
        if (wallT <= 0) {
          wallT = CANDLES.wallEvery;
          buildWalls(w, s);
        }
      }
    },
    echo(w: World, s: OwnedSkill, x: number, z: number) {
      placeCandle(w, s, x, z);
    },
    dispose(w: World) {
      const live = w.ground.live;
      for (let i = live.length - 1; i >= 0; i--) {
        const g = live[i]!;
        if (g.skill === 'vigil-candles') w.ground.removeAt(i);
      }
    },
  };
  return rt;
}

/**
 * Sets a candle at (x, z), or on the nearest fresh grave within reach (A light for the dead).
 * Too many candles: the oldest goes out.
 */
export function placeCandle(w: World, s: OwnedSkill, x: number, z: number): Ground {
  const rank = rankOf(s);
  const max = (rank >= 4 ? CANDLES.max * 2 : CANDLES.max) + (oathOf(s) === 'awakened' ? 2 : 0);
  while (w.ground.count('candle') >= max) w.ground.removeOldest('candle', 'vigil-candles');
  let r = CANDLES.radius * (rank >= 5 ? CANDLES.radiusWide : 1);
  let ttl = CANDLES.ttl * (rank >= 2 ? CANDLES.ttlLong : 1);
  let dmg = CANDLES.dps * 0.5 * harder(s, [[3, 1.5]]) * w.power(['ground'], endlessOf(s));
  let px = x;
  let pz = z;
  let grave = -1;
  let bd = CANDLES.graveReach * CANDLES.graveReach;
  const live = w.ground.live;
  for (let gi = 0; gi < live.length; gi++) {
    const g = live[gi]!;
    if (g.kind !== 'grave' || g.used & USED_BY_CANDLE) continue;
    const d = (g.x - x) ** 2 + (g.z - z) ** 2;
    if (d < bd) {
      bd = d;
      grave = gi;
    }
  }
  if (grave >= 0) {
    const g = live[grave]!;
    g.used |= USED_BY_CANDLE;
    px = g.x;
    pz = g.z;
    r *= CANDLES.graveRadius;
    dmg *= CANDLES.graveRadius;
    ttl *= CANDLES.graveTtl;
    w.chain('a-light-for-the-dead', 'gravediggers-arc', 'vigil-candles', px, pz);
  }
  const c = w.ground.add(
    'candle',
    px,
    pz,
    r * w.mods.groundRadius,
    ttl * w.mods.groundDuration,
    'candlelight',
    'vigil-candles',
  );
  c.dmg = dmg;
  c.tick = 0.1;
  w.emit({ type: 'state', state: 'candlelight', enemyId: null, x: px, z: pz });
  return c;
}

/**
 * Thousand Lights: a wall of fire between each pair of candles close enough to join. Walls keep
 * their id while both candles stand (keyed by the pair in `aux`), so fx can follow them.
 */
function buildWalls(w: World, s: OwnedSkill): void {
  const live = w.ground.live;
  for (const g of live) if (g.kind === 'fire-wall' && g.skill === 'vigil-candles') g.used = 0;
  const n = live.length;
  let walls = 0;
  const dps = CANDLES.wallDps * 0.5 * w.power(['ground'], endlessOf(s));
  for (let a = 0; a < n && walls < CANDLES.maxWalls; a++) {
    const ga = live[a]!;
    if (ga.kind !== 'candle') continue;
    for (let b = a + 1; b < n && walls < CANDLES.maxWalls; b++) {
      const gb = live[b]!;
      if (gb.kind !== 'candle') continue;
      const d = Math.hypot(ga.x - gb.x, ga.z - gb.z);
      if (d > CANDLES.wallReach || d < 0.5) continue;
      const key = Math.min(ga.id, gb.id) * 1e6 + Math.max(ga.id, gb.id);
      const ttl = Math.min(ga.ttl, gb.ttl);
      let wall: Ground | null = null;
      for (const g of live) {
        if (g.kind === 'fire-wall' && g.aux === key) {
          wall = g;
          break;
        }
      }
      if (!wall) {
        wall = w.ground.add('fire-wall', ga.x, ga.z, d / 2, ttl, 'candlelight', 'vigil-candles');
        wall.x2 = gb.x;
        wall.z2 = gb.z;
        wall.aux = key;
        wall.tick = 0.1;
      }
      wall.ttl = ttl;
      wall.dmg = dps;
      wall.used = 1;
      walls++;
    }
  }
  for (let i = live.length - 1; i >= 0; i--) {
    const g = live[i]!;
    if (g.kind === 'fire-wall' && g.skill === 'vigil-candles' && g.used === 0) w.ground.removeAt(i);
  }
}
