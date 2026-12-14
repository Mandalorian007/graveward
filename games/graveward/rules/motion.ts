/**
 * Movement: the hero, the dead (seek, separation, obstacles, the fence), contact damage and
 * Guard. Runs every step over the struct-of-arrays store using the spatial grid.
 */
import { SKILLS } from '../content/skills';
import {
  F_ELITE,
  K_BELL_EATER,
  K_BRUTE,
  K_KNIGHT,
  KIND_STATS,
  PHASE_ACTIVE,
  PHASE_DYING,
  PHASE_RISING,
} from './enemies';
import type { RunInput } from './types';
import { STATE_BIT } from './types';
import { HERO, type World } from './world';
import { ARENA_RADIUS, YARD_OBSTACLES } from './yard';

/** Seconds between one enemy's contact hits on the hero. */
export const CONTACT_COOLDOWN = 1.0;
/** Knockback a brute's blow gives the hero, m/s. */
export const BRUTE_KNOCK = 7;

/** Pushes a circle at (x, z) radius r out of every yard obstacle and inside the fence. */
export function collide(p: { x: number; z: number }, r: number, fence: number): void {
  for (const o of YARD_OBSTACLES) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const rr = o.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) {
      const d = Math.sqrt(d2) || 0.0001;
      p.x = o.x + (dx / d) * rr;
      p.z = o.z + (dz / d) * rr;
    }
  }
  const d = Math.hypot(p.x, p.z);
  const max = fence - r;
  if (d > max) {
    p.x *= max / d;
    p.z *= max / d;
  }
}

const tmp = { x: 0, z: 0 };

export function moveHero(w: World, input: RunInput, dt: number): void {
  const h = w.hero;
  let mx = input.moveX;
  let mz = input.moveZ;
  if (!Number.isFinite(mx)) mx = 0;
  if (!Number.isFinite(mz)) mz = 0;
  const len = Math.hypot(mx, mz);
  h.moving = len > 0.05;
  const speed = HERO.speed * w.mods.moveSpeed;
  if (h.moving) {
    const k = (speed * dt) / Math.max(1, len);
    h.x += mx * k;
    h.z += mz * k;
    h.yaw = Math.atan2(mx, mz);
  }
  h.x += h.kx * dt;
  h.z += h.kz * dt;
  const decay = Math.exp(-8 * dt);
  h.kx *= decay;
  h.kz *= decay;
  tmp.x = h.x;
  tmp.z = h.z;
  collide(tmp, HERO.r, ARENA_RADIUS - 0.5);
  h.x = tmp.x;
  h.z = tmp.z;
  h.hurtT += dt;
}

/** Guard: Iron skills turn a crowd at arm's length into damage reduction (D-005). */
export function updateGuard(w: World): void {
  let iron = 0;
  for (const s of w.build.skills) if (SKILLS[s.id].school === 'iron') iron++;
  const h = w.hero;
  if (iron === 0) {
    h.guard = 0;
    return;
  }
  const n = w.grid.query(w.en, h.x, h.z, HERO.guardReach, w.q0);
  const cap = Math.min(HERO.guardCapMax, HERO.guardCapPerIron * iron);
  h.guard = Math.min(cap, n * HERO.guardPerEnemy * iron);
}

/**
 * Steps every enemy: phase timers, pins, seeking the hero, knockback and pulls, separation,
 * obstacles, the fence, and contact hits on the hero. Elites' own attacks live in elites.ts and
 * set their speed to zero while winding up.
 */
export function moveEnemies(w: World, dt: number): void {
  const en = w.en;
  const v = en.view;
  const h = w.hero;
  const decay = Math.exp(-6 * dt);
  const q = w.q0;
  for (let i = 0; i < v.count; i++) {
    const kind = v.kind[i]!;
    const stats = KIND_STATS[kind]!;
    v.phaseT[i]! += dt;
    v.hitT[i]! += dt;
    const phase = v.phase[i]!;
    if (phase === PHASE_DYING) continue;
    if (phase === PHASE_RISING) {
      if (v.phaseT[i]! >= stats.rise) {
        v.phase[i] = PHASE_ACTIVE;
        v.phaseT[i] = 0;
      }
      continue;
    }
    if (en.pinT[i]! > 0) {
      en.pinT[i]! -= dt;
      if (en.pinT[i]! <= 0) {
        en.pinT[i] = 0;
        v.states[i]! &= ~STATE_BIT.pinned;
      }
    }
    en.atkCd[i]! -= dt;
    const x = v.x[i]!;
    const z = v.z[i]!;
    const dx = h.x - x;
    const dz = h.z - z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const pinned = en.pinT[i]! > 0;
    let vx = 0;
    let vz = 0;
    if (!pinned) {
      const sp = en.speed[i]!;
      vx = (dx / dist) * sp;
      vz = (dz / dist) * sp;
      v.yaw[i] = Math.atan2(dx, dz);
    }
    vx += en.kx[i]! + en.px[i]!;
    vz += en.kz[i]! + en.pz[i]!;
    en.kx[i]! *= decay;
    en.kz[i]! *= decay;
    en.px[i] = 0;
    en.pz[i] = 0;
    let nx = x + vx * dt;
    let nz = z + vz * dt;

    // Separation: heavy bodies shove light ones; wraiths mostly drift through.
    const ri = en.r[i]!;
    if (!pinned) {
      const n = w.grid.query(w.en, nx, nz, ri + 0.4, q);
      let pushX = 0;
      let pushZ = 0;
      const mi = stats.mass;
      let seen = 0;
      for (let k = 0; k < n && seen < 10; k++) {
        const j = q[k]!;
        if (j === i) continue;
        seen++;
        const ox = nx - v.x[j]!;
        const oz = nz - v.z[j]!;
        const rr = ri + en.r[j]!;
        const d2 = ox * ox + oz * oz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2);
        const mj = en.pinT[j]! > 0 ? mi * 4 + 50 : KIND_STATS[v.kind[j]!]!.mass;
        const share = mj / (mi + mj);
        const over = (rr - d) * share;
        if (d < 0.0001) {
          // Exactly stacked: split them along an id-based direction (deterministic).
          const a = (v.id[i]! * 2.399) % (Math.PI * 2);
          pushX += Math.cos(a) * over;
          pushZ += Math.sin(a) * over;
        } else {
          pushX += (ox / d) * over;
          pushZ += (oz / d) * over;
        }
      }
      const soft = (1 - stats.ghost) * 0.6;
      nx += pushX * soft;
      nz += pushZ * soft;
    }

    // Keep out of the hero's body.
    {
      const hx = nx - h.x;
      const hz = nz - h.z;
      const rr = ri + HERO.r;
      const d2 = hx * hx + hz * hz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.0001;
        nx = h.x + (hx / d) * rr;
        nz = h.z + (hz / d) * rr;
      }
    }
    tmp.x = nx;
    tmp.z = nz;
    collide(tmp, ri, ARENA_RADIUS);
    v.x[i] = tmp.x;
    v.z[i] = tmp.z;

    // Contact: the common dead hurt by touch; elites and the boss use their own attacks.
    if (kind === K_KNIGHT || kind === K_BELL_EATER) continue;
    if (en.atkCd[i]! > 0 || pinned) continue;
    if (dist > ri + HERO.r + 0.25) continue;
    if (h.hurtT < HERO.mercy) continue;
    en.atkCd[i] = CONTACT_COOLDOWN;
    const isElite = (en.flags[i]! & F_ELITE) !== 0;
    w.hurt(en.dmg[i]!, x, z, kind === K_BRUTE ? BRUTE_KNOCK : 0, v.id[i]!, isElite);
  }
}

/** Removes the dead whose death animation has finished (swap-remove; ids stay stable). */
export function compactDead(w: World): void {
  const en = w.en;
  const v = en.view;
  for (let i = v.count - 1; i >= 0; i--) {
    if (v.phase[i] !== PHASE_DYING) continue;
    if (v.phaseT[i]! >= KIND_STATS[v.kind[i]!]!.die) en.remove(i);
  }
}
