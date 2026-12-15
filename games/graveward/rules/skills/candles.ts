/**
 * Vigil Candles (Candle, ground). You leave lit candles behind you; their light scorches the dead
 * and marks them with Candlelight. Uses Fresh graves: a candle lights itself on every fresh
 * grave you pass (chain "A light for the dead"). Those candles are free: they do not count
 * against the candles you may have at once.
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
import type { OwnedSkill, SkillId } from '../types';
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
  /** A fresh grave this close to you lights itself, and how many such candles burn at once. */
  graveReach: 3.5,
  graveMax: 8,
  graveEvery: 0.2,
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
  let graveT = 0;
  const rt: SkillRuntime = {
    id: 'vigil-candles',
    cooldown01: 0,
    step(w: World, s: OwnedSkill, dt: number) {
      const rank = rankOf(s);
      const oath = oathOf(s);
      const cd = CANDLES.cooldown * w.cdMul;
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
        w.cast('vigil-candles', h.x, h.z, h.yaw);
        w.noteCandleCast('vigil-candles', h.x, h.z, h.yaw);
      }
      rt.cooldown01 = timer.frac(cd);
      graveT -= dt;
      if (graveT <= 0) {
        graveT = CANDLES.graveEvery;
        lightGraves(w, s);
      }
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
    echo(w: World, s: OwnedSkill, x: number, z: number, _yaw: number, strength: number) {
      placeCandle(w, s, x, z, FROM_CHOIR, strength);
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
 * `Ground.aux` on a candle: 0 one you set, 1 one that lit itself on a grave, 2 one the Ossuary
 * Choir repeated. Each sort is counted apart, so none puts out another's.
 */
const ON_GRAVE = 1;
const FROM_CHOIR = 2;

/** Too many candles of one sort (yours, or the graves'): the oldest goes out. */
function makeRoom(w: World, onGrave: number, max: number): void {
  const live = w.ground.live;
  for (;;) {
    let n = 0;
    let oldest = -1;
    let ttl = Number.POSITIVE_INFINITY;
    for (let i = 0; i < live.length; i++) {
      const g = live[i]!;
      if (g.kind !== 'candle' || g.aux !== onGrave) continue;
      n++;
      if (g.ttl < ttl) {
        ttl = g.ttl;
        oldest = i;
      }
    }
    if (n < max || oldest < 0) return;
    w.ground.removeAt(oldest);
  }
}

const RANK_SCORCH = [[3, 1.5]] as const;

/** Sets a candle at (x, z). Too many candles: the oldest goes out. */
export function placeCandle(
  w: World,
  s: OwnedSkill,
  x: number,
  z: number,
  onGrave = 0,
  strength = 1,
  owner: SkillId = 'vigil-candles',
): Ground {
  const rank = rankOf(s);
  const max =
    onGrave === ON_GRAVE
      ? CANDLES.graveMax
      : (rank >= 4 ? CANDLES.max * 2 : CANDLES.max) + (oathOf(s) === 'awakened' ? 2 : 0);
  makeRoom(w, onGrave, max);
  const r = CANDLES.radius * (rank >= 5 ? CANDLES.radiusWide : 1);
  const ttl = CANDLES.ttl * (rank >= 2 ? CANDLES.ttlLong : 1);
  const dmg =
    CANDLES.dps * 0.5 * strength * harder(s, RANK_SCORCH) * w.power(['ground'], endlessOf(s));
  const c = w.ground.add(
    'candle',
    x,
    z,
    r * w.mods.groundRadius,
    ttl * w.mods.groundDuration,
    'candlelight',
    owner,
  );
  c.dmg = dmg;
  c.tick = 0.1;
  c.aux = onGrave;
  w.state('candlelight', null, x, z);
  return c;
}

/** A light for the dead: a candle lights itself on every fresh grave you pass. */
function lightGraves(w: World, s: OwnedSkill): void {
  const h = w.hero;
  const live = w.ground.live;
  const reach2 = CANDLES.graveReach * CANDLES.graveReach;
  // Candles are pushed on the end of `live` as we go: only look at what was there to begin with.
  for (let gi = live.length - 1; gi >= 0; gi--) {
    const g = live[gi];
    if (g?.kind !== 'grave' || g.used & USED_BY_CANDLE) continue;
    if ((g.x - h.x) ** 2 + (g.z - h.z) ** 2 > reach2) continue;
    g.used |= USED_BY_CANDLE;
    // Credited to whoever dug the grave (`g.skill`); the chain itself is the Arc's.
    w.chain(
      'a-light-for-the-dead',
      'gravediggers-arc',
      'vigil-candles',
      g.x,
      g.z,
      h.x,
      h.z,
      g.skill,
      g.keeper,
    );
    placeCandle(w, s, g.x, g.z, ON_GRAVE);
  }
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
