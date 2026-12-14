/**
 * Ground effects over time: graves fade, candles scorch and light the dead (Candlelight), walls
 * of fire burn, plots hold (Pinned), trenches swallow. Open graves belong to the director.
 */
import { F_ELITE } from './enemies';
import { segDist } from './skills/common';
import { STATE_BIT } from './types';
import { HERO, type World } from './world';

/** Seconds between damage ticks on candles and plots. */
export const GROUND_TICK = 0.5;
/** How long a plot's grip holds after the dead leave it. */
export const PLOT_GRIP = 0.4;
/** Half-thickness of a wall of fire. */
export const WALL_HALF_WIDTH = 0.8;

/** Is (x, z) inside candlelight (a candle's pool or a wall of fire)? */
export function litAt(w: World, x: number, z: number, pad = 0): boolean {
  for (const g of w.ground.live) {
    if (g.kind === 'candle') {
      const r = g.r + pad;
      if ((g.x - x) ** 2 + (g.z - z) ** 2 <= r * r) return true;
    } else if (g.kind === 'fire-wall') {
      if (segDist(x, z, g.x, g.z, g.x2 ?? g.x, g.z2 ?? g.z) <= WALL_HALF_WIDTH + pad) return true;
    }
  }
  return false;
}

export function stepGround(w: World, dt: number): void {
  const en = w.en;
  const v = en.view;
  const cl = STATE_BIT.candlelight;
  for (let i = 0; i < v.count; i++) v.states[i]! &= ~cl;
  const h = w.hero;
  w.heroLit = false;
  const live = w.ground.live;
  for (let gi = live.length - 1; gi >= 0; gi--) {
    const g = live[gi]!;
    if (g.kind === 'open-grave') continue;
    g.ttl -= dt;
    if (g.ttl <= 0) {
      if (g.kind === 'plot' && g.aux > 0) closePlot(w, g.x, g.z, g.r, g.aux);
      w.ground.removeAt(gi);
      continue;
    }
    switch (g.kind) {
      case 'candle': {
        g.tick -= dt;
        const tick = g.tick <= 0;
        if (tick) g.tick += GROUND_TICK;
        const n = w.grid.query(en, g.x, g.z, g.r, w.q0);
        for (let k = 0; k < n; k++) {
          const i = w.q0[k]!;
          v.states[i]! |= cl;
          en.litT[i]! += dt;
          if (tick) w.hit(i, g.dmg, 'vigil-candles');
        }
        if ((h.x - g.x) ** 2 + (h.z - g.z) ** 2 <= g.r * g.r) w.heroLit = true;
        break;
      }
      case 'fire-wall': {
        g.tick -= dt;
        const tick = g.tick <= 0;
        if (tick) g.tick += GROUND_TICK;
        const x2 = g.x2 ?? g.x;
        const z2 = g.z2 ?? g.z;
        const mx = (g.x + x2) / 2;
        const mz = (g.z + z2) / 2;
        const n = w.grid.query(en, mx, mz, g.r + WALL_HALF_WIDTH, w.q0);
        for (let k = 0; k < n; k++) {
          const i = w.q0[k]!;
          if (segDist(v.x[i]!, v.z[i]!, g.x, g.z, x2, z2) > WALL_HALF_WIDTH + en.r[i]!) continue;
          v.states[i]! |= cl;
          en.litT[i]! += dt;
          if (tick) w.hit(i, g.dmg, 'vigil-candles');
        }
        if (segDist(h.x, h.z, g.x, g.z, x2, z2) <= WALL_HALF_WIDTH + HERO.r) w.heroLit = true;
        break;
      }
      case 'plot': {
        g.tick -= dt;
        const tick = g.tick <= 0;
        if (tick) g.tick += GROUND_TICK;
        const n = w.grid.query(en, g.x, g.z, g.r, w.q0);
        for (let k = 0; k < n; k++) {
          const i = w.q0[k]!;
          w.pin(i, PLOT_GRIP, 'grasping-plot');
          if (tick) w.hit(i, g.dmg, 'grasping-plot');
        }
        break;
      }
      case 'trench': {
        const n = w.grid.query(en, g.x, g.z, g.r, w.q0);
        for (let k = 0; k < n; k++) {
          const i = w.q0[k]!;
          if (en.flags[i]! & F_ELITE) continue;
          if (v.hp01[i]! < g.aux) w.hit(i, en.hp[i]! + 1, 'gravediggers-arc');
        }
        break;
      }
      default:
        break;
    }
  }
  if (w.heroLit) w.candleTime += dt;
}

/** Potter's Field: a closing plot drags everything in it under. */
function closePlot(w: World, x: number, z: number, r: number, dmg: number): void {
  const n = w.grid.query(w.en, x, z, r, w.q0);
  for (let k = 0; k < n; k++) w.hit(w.q0[k]!, dmg, 'grasping-plot');
  w.emit({ type: 'cast', skill: 'grasping-plot', x, z, yaw: 0 });
}
