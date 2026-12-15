/**
 * A fake `RunView` for the art dev scene and the art tests: a crowd of the dead walking to the
 * Warden, rising out of the ground, getting hit and dissolving, with no rules behind it.
 * Dev and test only; the game draws the real view from `rules/run.ts`.
 */
import { KIND_STATS } from '../rules/enemies';
import { createRandom } from '../rules/rng';
import type { EnemyView, RunView } from '../rules/types';
import { ARENA_RADIUS, YARD_HOME_RADIUS, YARD_OBSTACLES } from '../rules/yard';
import { KIND_RADIUS } from './bodies';
import { DIE_TIME, RISE_TIME } from './dead';

/** Walk speed (m/s) per kind, in `ENEMY_KINDS` order. */
const SPEED = [1.1, 1.7, 1.0, 1.3, 0.8];
/** How close each kind stops from the Warden. */
const STOP = [1.1, 1.2, 1.6, 1.6, 2.6];

export interface Horde {
  readonly view: RunView;
  /** Live dead wanted (the rest of the capacity stays unused). */
  target: number;
  /** Which kinds spawn: a bit per `ENEMY_KINDS` index. */
  kinds: number;
  /** Whether the Warden walks a slow circle. */
  heroWalks: boolean;
  step(dt: number): void;
}

export function emptyEnemies(cap: number): EnemyView {
  return {
    count: 0,
    id: new Uint32Array(cap),
    kind: new Uint8Array(cap),
    x: new Float32Array(cap),
    z: new Float32Array(cap),
    yaw: new Float32Array(cap),
    hp01: new Float32Array(cap),
    states: new Uint8Array(cap),
    phase: new Uint8Array(cap),
    phaseT: new Float32Array(cap),
    hitT: new Float32Array(cap),
    wind01: new Float32Array(cap),
  };
}

/** An empty night: the Warden at the centre, nothing else. The title backdrop draws this. */
export function emptyRunView(): RunView {
  return {
    hero: {
      x: 0,
      z: 0,
      yaw: Math.PI * 0.75,
      moving: false,
      hp: 100,
      hpMax: 100,
      guard01: 0,
      hurtT: 99,
      untouchableT: 0,
    },
    enemies: emptyEnemies(0),
    ground: [],
    actors: [],
    shards: {
      count: 0,
      x: new Float32Array(0),
      z: new Float32Array(0),
      homing: new Uint8Array(0),
      xp: new Float32Array(0),
    },
    shrines: [],
    arenaRadius: ARENA_RADIUS,
    telegraphs: [],
    shrineFx: [],
    bossPhase: 0,
    stormT: 0,
    pyreT: 0,
    tier: 0,
  };
}

export function createHorde(cap = 400, seed = 7): Horde {
  const rng = createRandom(seed);
  const e = emptyEnemies(cap);
  const view = emptyRunView();
  view.enemies = e;
  const hero = view.hero;
  let nextId = 1;
  let heroT = 0;
  let hurtTimer = 3;

  const spawn = (i: number, kind: number, rising: boolean): void => {
    const a = rng.range(0, Math.PI * 2);
    const r = rising ? rng.range(5, 22) : rng.range(6, 26);
    e.id[i] = nextId++;
    e.kind[i] = kind;
    e.x[i] = hero.x + Math.cos(a) * r;
    e.z[i] = hero.z + Math.sin(a) * r;
    e.yaw[i] = Math.atan2(hero.x - e.x[i], hero.z - e.z[i]);
    e.hp01[i] = 1;
    // A third of them carry a state, so the dev crowd shows the marks the real one will.
    e.states[i] = kind < 4 && rng.chance(0.3) ? 1 << Math.floor(rng.next() * 3.999) : 0;
    e.phase[i] = rising ? 0 : 1;
    e.phaseT[i] = rising ? 0 : rng.range(0, 5);
    e.hitT[i] = 99;
  };
  const pickKind = (h: Horde): number => {
    for (let n = 0; n < 16; n++) {
      const roll = rng.next();
      const k = roll < 0.66 ? 0 : roll < 0.87 ? 1 : roll < 0.975 ? 2 : 3;
      if (h.kinds & (1 << k)) return k;
    }
    for (let k = 0; k < 5; k++) if (h.kinds & (1 << k)) return k;
    return 0;
  };
  const blocked = (x: number, z: number): boolean => {
    for (const o of YARD_OBSTACLES)
      if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 0.4) ** 2) return true;
    // The stand-in crowd keeps to the chapel court.
    return x * x + z * z > (YARD_HOME_RADIUS - 7) ** 2;
  };

  // Dev only: `&lineup=all|0..4` stands the dead in rows for a model sheet (front, side, back,
  // then one in each state); `&walk=1` walks them across at their real speeds instead.
  const query = import.meta.env?.DEV ? (globalThis.location?.search ?? '') : '';
  const lineup = /[?&]lineup=(\w+)/.exec(query)?.[1];
  const walking = /[?&]walk=1/.test(query);
  // `&act=rise|hit|die` plays that moment on every body in the line-up, slowed, when
  // `globalThis.__actGo` is set true.
  const act = /[?&]act=(\w+)/.exec(query)?.[1];
  const orbit = /[?&]cam=orbit/.test(query);
  const solo = /[?&]solo=(\d)/.exec(query)?.[1];
  let placed = false;
  const lineUp = (step: number): void => {
    let dt = step;
    // Under the orbit camera the Warden stands off the sheet; under the game camera it stands
    // in it, for scale.
    hero.x = orbit ? 200 : 0;
    hero.z = orbit ? 200 : walking ? 0 : 0.6;
    hero.moving = false;
    hero.hurtT = 99;
    if (!placed) {
      placed = true;
      e.count = 0;
      const put = (kind: number, x: number, z: number, yaw: number, states: number): void => {
        const i = e.count++;
        e.id[i] = 11 + i * 7;
        e.kind[i] = kind;
        e.x[i] = x;
        e.z[i] = z;
        e.yaw[i] = yaw;
        e.hp01[i] = 1;
        e.states[i] = states;
        e.phase[i] = 1;
        e.phaseT[i] = 0;
        e.hitT[i] = 99;
      };
      if (solo !== undefined) {
        // One body at the origin, close up: `&solo=<kind>&state=<bits>&face=<degrees>`.
        const st = Number(/[?&]state=(\d+)/.exec(query)?.[1] ?? 0);
        const face = Number(/[?&]face=(-?\d+)/.exec(query)?.[1] ?? 0);
        put(Number(solo) % 5, 0, 0, (face * Math.PI) / 180, st);
      } else if (walking) {
        for (let k = 0; k < 5; k++) put(k, -5.5 + k * 2.2, 3.5 - k * 2.4, Math.PI / 2, 0);
      } else if (lineup === 'all') {
        let x = -6.2;
        for (let k = 0; k < 5; k++) {
          x += KIND_RADIUS[k] * 1.6 + 0.5;
          put(k, x, 0, 0, 0);
          x += KIND_RADIUS[k] * 1.6 + 0.5;
        }
      } else {
        const k = Math.min(4, Math.max(0, Number(lineup) || 0));
        const gap = KIND_RADIUS[k] * 2.6 + 0.9;
        // Front, three-quarter, side, back; then grave, pinned, candlelight, named.
        for (let n = 0; n < 4; n++)
          put(k, (n - 1.5) * gap, -gap * 0.9, [0, 0.8, Math.PI / 2, Math.PI][n], 0);
        for (let n = 0; n < 4; n++) put(k, (n - 1.5) * gap, gap * 0.9, 0.35, 1 << n);
      }
    }
    let fire = false;
    if (act !== undefined && act !== 'wind') {
      // Slowed, so a slow screenshot loop still sees a frame every tenth of a second.
      dt *= 0.12;
      const g = globalThis as { __actGo?: boolean };
      fire = g.__actGo === true;
      g.__actGo = false;
    }
    for (let i = 0; i < e.count; i++) {
      e.phaseT[i] += dt;
      e.hitT[i] += dt;
      // `act=wind`: a Brute winds up a blow every 2.2 s, for looking at the wind-up.
      if (act === 'wind' && e.wind01) {
        const c = e.phaseT[i] % 2.2;
        e.wind01[i] = c < 0.55 ? c / 0.55 : 0;
      }
      if (fire) {
        if (act === 'hit') e.hitT[i] = 0;
        else {
          e.phase[i] = act === 'rise' ? 0 : 2;
          e.phaseT[i] = 0;
        }
      }
      if (walking) {
        e.x[i] += KIND_STATS[e.kind[i]].speed * dt;
        if (e.x[i] > 7) e.x[i] -= 14;
      }
    }
  };

  const horde: Horde = {
    view,
    target: Math.min(cap, 300),
    kinds: 0b11111,
    heroWalks: true,
    step(dt) {
      if (lineup !== undefined || walking || solo !== undefined) {
        lineUp(dt);
        return;
      }
      heroT += dt;
      if (horde.heroWalks) {
        const px = hero.x;
        const pz = hero.z;
        hero.x = Math.cos(heroT * 0.12) * 4;
        hero.z = Math.sin(heroT * 0.12) * 4;
        hero.yaw = Math.atan2(hero.x - px, hero.z - pz);
        hero.moving = true;
      } else hero.moving = false;
      hurtTimer -= dt;
      hero.hurtT += dt;
      if (hurtTimer < 0) {
        hero.hurtT = 0;
        hurtTimer = 2.5;
      }
      // Keep exactly one Bell-Eater when bosses are on.
      let bells = 0;
      for (let i = 0; i < e.count; i++) if (e.kind[i] === 4 && e.phase[i] !== 2) bells++;
      // Fill toward the target, a few a frame so they rise in waves.
      for (let n = 0; n < 6 && e.count < horde.target; n++) {
        const k = bells === 0 && horde.kinds & 16 ? 4 : pickKind(horde);
        if (k === 4) bells++;
        spawn(e.count++, k, e.count > 40);
      }
      for (let i = 0; i < e.count; i++) {
        e.phaseT[i] += dt;
        e.hitT[i] += dt;
        const k = e.kind[i];
        if (e.phase[i] === 0) {
          if (e.phaseT[i] >= RISE_TIME[k]) {
            e.phase[i] = 1;
            e.phaseT[i] = 0;
          }
          continue;
        }
        if (e.phase[i] === 2) {
          if (e.phaseT[i] >= DIE_TIME[k] + 0.05) {
            // Recycle: a new one rises somewhere else.
            spawn(i, k === 4 ? 4 : pickKind(horde), true);
          }
          continue;
        }
        const dx = hero.x - e.x[i];
        const dz = hero.z - e.z[i];
        const d = Math.hypot(dx, dz) || 1;
        e.yaw[i] = Math.atan2(dx, dz);
        if (d > STOP[k]) {
          const s = Math.min(d - STOP[k], SPEED[k] * dt);
          const nx = e.x[i] + (dx / d) * s;
          const nz = e.z[i] + (dz / d) * s;
          if (!blocked(nx, nz)) {
            e.x[i] = nx;
            e.z[i] = nz;
          } else {
            // Slide round the obstacle.
            e.x[i] += (-dz / d) * s;
            e.z[i] += (dx / d) * s;
          }
        }
        // The Warden's blade: those close get hit, and some die.
        if (d < 3 && rng.chance(dt * 1.2)) {
          e.hitT[i] = 0;
          e.hp01[i] = Math.max(0, e.hp01[i] - rng.range(0.2, 0.5));
          if (e.hp01[i] <= 0 && k !== 4) {
            e.phase[i] = 2;
            e.phaseT[i] = 0;
          }
        }
      }
      // Keep them off each other, as the real crowd will be: no body stands inside another.
      for (let i = 0; i < e.count; i++) {
        if (e.phase[i] === 2) continue;
        const ri = KIND_RADIUS[e.kind[i]];
        for (let j = i + 1; j < e.count; j++) {
          if (e.phase[j] === 2) continue;
          const dx = e.x[j] - e.x[i];
          const dz = e.z[j] - e.z[i];
          const min = ri + KIND_RADIUS[e.kind[j]];
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          const push = ((min - d) * 0.5) / d;
          e.x[i] -= dx * push;
          e.z[i] -= dz * push;
          e.x[j] += dx * push;
          e.z[j] += dz * push;
        }
      }
      // Trim down to a lowered target.
      while (e.count > horde.target) e.count--;
    },
  };
  return horde;
}
