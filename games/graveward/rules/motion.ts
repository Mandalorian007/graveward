/**
 * Movement: the hero, the dead (seek, separation, obstacles, the fence), contact damage and
 * Guard. Runs every step over the struct-of-arrays store using the spatial grid.
 */
import { SKILLS } from '../content/skills';
import {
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
import { HERO, PIN, type World } from './world';
import { ARENA_RADIUS, clampToYard, fenceSlide, obstaclesNear, yardDepth } from './yard';

/** Seconds between one enemy's contact hits on the hero. */
export const CONTACT_COOLDOWN = 1.0;
/** Knockback a brute's blow gives the hero, m/s. */
export const BRUTE_KNOCK = 7;
/**
 * A Brute does not hurt by touch: it plants its feet and raises its fists for `wind` seconds
 * (drawn: `EnemyView.wind01`), then brings them down on whatever stands within `reach` metres of
 * its body's edge. Step away while it winds up and the blow falls on nothing.
 */
export const BRUTE_SWING = {
  wind: 0.55,
  reach: 0.7,
  dmg: 1,
} as const;

/**
 * The heavy dead take turns (w13 critic: packs of 7 to 10 Brutes boxed the hero in by minute 6).
 * Only the `most` nearest Brutes close in; any other inside `ring` metres stands where it is,
 * in plain sight, until one of those falls or the hero walks off. So there is always a way
 * between them for a hero who looks.
 */
export const BRUTE_CROWD = {
  most: 3,
  ring: 7,
} as const;

/** Scratch for the nearest Brutes' distances (no allocation per step). */
const bruteNear = new Float64Array(BRUTE_CROWD.most);

/** How near a Brute must be to keep closing in: the `most`-th nearest Brute's distance. */
function bruteHold(w: World): number {
  const v = w.en.view;
  const h = w.hero;
  const m = BRUTE_CROWD.most;
  let n = 0;
  for (let i = 0; i < v.count; i++) {
    if (v.kind[i] !== K_BRUTE || v.phase[i] === PHASE_DYING) continue;
    const d = Math.hypot(v.x[i]! - h.x, v.z[i]! - h.z);
    if (n < m) {
      // Insertion into the short sorted list.
      let k = n++;
      while (k > 0 && bruteNear[k - 1]! > d) {
        bruteNear[k] = bruteNear[k - 1]!;
        k--;
      }
      bruteNear[k] = d;
    } else if (d < bruteNear[m - 1]!) {
      let k = m - 1;
      while (k > 0 && bruteNear[k - 1]! > d) {
        bruteNear[k] = bruteNear[k - 1]!;
        k--;
      }
      bruteNear[k] = d;
    }
  }
  return n < m ? Number.POSITIVE_INFINITY : bruteNear[m - 1]!;
}

/**
 * Pushes a circle at (x, z) radius r out of every yard obstacle and inside the fence. The yard
 * is not a circle: `fence` is read as `ARENA_RADIUS` less how far inside the yard's edge to stay.
 * A fence moved out past the map (`World.yardRadius`, tests only) is a plain disc of that size.
 */
export function collide(p: { x: number; z: number }, r: number, fence: number): void {
  const near = obstaclesNear(p.x, p.z);
  for (let k = 0; k < near.length; k++) {
    const o = near[k]!;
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
  if (fence > ARENA_RADIUS) {
    const d = Math.hypot(p.x, p.z);
    if (d > fence - r) {
      p.x *= (fence - r) / d;
      p.z *= (fence - r) / d;
    }
    return;
  }
  clampToYard(p, r + (ARENA_RADIUS - fence));
}

const tmp = { x: 0, z: 0 };
const slide = { x: 0, z: 0 };
/** How fast the hero slides along a rail toward the way through, as a share of his speed. */
const SLIDE_SPEED = 0.85;
const vel = { x: 0, z: 0 };

/**
 * Turns a walker's velocity along the edge of any stone it is walking into, so the dead go round
 * the yard's obstacles instead of pressing their faces into them. `id` breaks the tie when one
 * walks dead-on at the centre (deterministic: odd ids go one way, even the other).
 */
export function steerRound(
  v: { x: number; z: number },
  x: number,
  z: number,
  r: number,
  id: number,
): void {
  const sp = Math.hypot(v.x, v.z);
  if (sp < 1e-6) return;
  const near = obstaclesNear(x, z);
  for (let k = 0; k < near.length; k++) {
    const o = near[k]!;
    const cx = o.x - x;
    const cz = o.z - z;
    const rr = o.r + r + 0.25;
    const d2 = cx * cx + cz * cz;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 0.0001;
    const inward = (v.x * cx + v.z * cz) / d;
    if (inward <= 0) continue;
    const cross = cx * v.z - cz * v.x;
    const side = Math.abs(cross) > 0.05 * d * sp ? Math.sign(cross) : id % 2 === 0 ? 1 : -1;
    v.x = (-cz / d) * side * sp;
    v.z = (cx / d) * side * sp;
    return;
  }
}

export function moveHero(w: World, input: RunInput, dt: number): void {
  const h = w.hero;
  let mx = input.moveX;
  let mz = input.moveZ;
  if (!Number.isFinite(mx)) mx = 0;
  if (!Number.isFinite(mz)) mz = 0;
  if (h.rootT > 0) {
    // Held by the grasping earth: the feet do not answer the stick until it lets go.
    h.rootT = Math.max(0, h.rootT - dt);
    mx = 0;
    mz = 0;
    h.vx = 0;
    h.vz = 0;
  }
  const len = Math.hypot(mx, mz);
  const pushing = len > 0.05;
  const speed = w.cls.speed * w.mods.moveSpeed;
  // Walking velocity eases toward the stick: a few frames to full speed, fewer to stop.
  const k = pushing ? speed / Math.max(1, len) : 0;
  // (Integrated exactly, so one long step and many short ones walk the same distance.)
  const tau = pushing ? HERO.accel : HERO.decel;
  const ease = 1 - Math.exp(-dt / tau);
  const tx = mx * k;
  const tz = mz * k;
  const x0 = h.x;
  const z0 = h.z;
  tmp.x = h.x + tx * dt + (h.vx - tx) * tau * ease;
  tmp.z = h.z + tz * dt + (h.vz - tz) * tau * ease;
  h.vx += (tx - h.vx) * ease;
  h.vz += (tz - h.vz) * ease;
  if (pushing) h.yaw = Math.atan2(mx, mz);
  const meant = Math.hypot(tmp.x - x0, tmp.z - z0);
  collide(tmp, HERO.r, w.yardRadius - 0.5);
  // Walked into the rail between two districts (it ate more than half the step): slide along it
  // to the nearer way through instead, so a held direction is never a dead stop a few strides
  // from an opening.
  if (pushing && dt > 0 && w.yardRadius <= ARENA_RADIUS) {
    const got = Math.hypot(tmp.x - x0, tmp.z - z0) / dt;
    if (got < speed * 0.5 && yardDepth(tmp.x, tmp.z) < HERO.r + 0.8) {
      fenceSlide(tmp.x, tmp.z, HERO.r + 0.5, slide);
      if (slide.x !== 0 || slide.z !== 0) {
        tmp.x = x0 + slide.x * speed * SLIDE_SPEED * dt;
        tmp.z = z0 + slide.z * speed * SLIDE_SPEED * dt;
        collide(tmp, HERO.r, w.yardRadius - 0.5);
      }
    }
  }
  // `moving` is what the feet did, not what the stick asked: pushing a wall is standing.
  const walked = dt > 0 ? Math.hypot(tmp.x - x0, tmp.z - z0) / dt : 0;
  h.moving = pushing && walked > speed * 0.2;
  if (dt > 0 && walked * dt < meant * 0.98) {
    // A wall took some of the step: keep only the speed that was really made.
    h.vx = (tmp.x - x0) / dt;
    h.vz = (tmp.z - z0) / dt;
  }
  tmp.x += h.kx * dt;
  tmp.z += h.kz * dt;
  const decay = Math.exp(-8 * dt);
  h.kx *= decay;
  h.kz *= decay;
  collide(tmp, HERO.r, w.yardRadius - 0.5);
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
  // The Lamplighter's lantern: the dead inside its light walk slower (their own pace only;
  // knocks and pushes are not slowed).
  const lantern = w.cls.lantern;
  const lampReach = lantern ? lantern.reach : 0;
  const lampPace = lantern ? 1 - lantern.slow : 1;
  const hold = bruteHold(w);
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
      en.pinAge[i]! += dt;
      if (en.pinT[i]! <= 0) {
        en.pinT[i] = 0;
        en.pinAge[i] = 0;
        en.pinRest[i] = PIN.rest;
        v.states[i]! &= ~STATE_BIT.pinned;
      }
    } else if (en.pinRest[i]! > 0) {
      en.pinRest[i]! -= dt;
    }
    en.atkCd[i]! -= dt;
    const x = v.x[i]!;
    const z = v.z[i]!;
    const dx = h.x - x;
    const dz = h.z - z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const pinned = en.pinT[i]! > 0;
    let stunned = false;
    if (en.stunT[i]! > 0) {
      en.stunT[i] = Math.max(0, en.stunT[i]! - dt);
      stunned = true;
    }
    let vx = 0;
    let vz = 0;
    if (!pinned && !stunned) {
      // A Brute winding up a swing stands its ground and turns to keep you in front of it.
      const planted = en.swingT[i]! > 0;
      // Waiting its turn: more Brutes than `BRUTE_CROWD.most` are nearer the hero.
      const waits = kind === K_BRUTE && dist > hold && dist < BRUTE_CROWD.ring;
      const base = planted || waits ? 0 : en.speed[i]!;
      const sp = dist <= lampReach ? base * lampPace : base;
      vel.x = (dx / dist) * sp;
      vel.z = (dz / dist) * sp;
      v.yaw[i] = Math.atan2(dx, dz);
      steerRound(vel, x, z, en.r[i]!, v.id[i]!);
      vx = vel.x;
      vz = vel.z;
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
    collide(tmp, ri, w.yardRadius);
    v.x[i] = tmp.x;
    v.z[i] = tmp.z;

    // Contact: the common dead hurt by touch; elites and the boss use their own attacks.
    if (kind === K_KNIGHT || kind === K_BELL_EATER) continue;
    if (kind === K_BRUTE) {
      swingBrute(w, i, dist, ri, x, z, pinned || stunned, dt);
      continue;
    }
    if (en.atkCd[i]! > 0 || pinned || stunned) continue;
    if (dist > ri + HERO.r + 0.25) continue;
    if (h.hurtT < HERO.mercy) continue;
    en.atkCd[i] = CONTACT_COOLDOWN;
    w.hurt(en.dmg[i]!, x, z, kind === K_BRUTE ? BRUTE_KNOCK : 0, i, 'touch');
  }
}

/**
 * A Brute's blow: it starts a swing when you are at its body and it is ready, winds up planted,
 * and strikes at the end if you are still within reach. Held fast or stunned, the swing is lost.
 */
function swingBrute(
  w: World,
  i: number,
  dist: number,
  ri: number,
  x: number,
  z: number,
  held: boolean,
  dt: number,
): void {
  const en = w.en;
  const h = w.hero;
  if (en.swingT[i]! > 0) {
    if (held) {
      en.swingT[i] = 0;
      en.wind01[i] = 0;
      return;
    }
    en.swingT[i]! += dt;
    const k = en.swingT[i]! / BRUTE_SWING.wind;
    if (k < 1) {
      en.wind01[i] = k;
      return;
    }
    en.swingT[i] = 0;
    en.wind01[i] = 0;
    en.atkCd[i] = CONTACT_COOLDOWN;
    if (dist > ri + HERO.r + BRUTE_SWING.reach || h.hurtT < HERO.mercy) return;
    w.hurt(en.dmg[i]! * BRUTE_SWING.dmg, x, z, BRUTE_KNOCK, i, 'touch');
    return;
  }
  if (en.atkCd[i]! > 0 || held) return;
  if (dist > ri + HERO.r + 0.25) return;
  en.swingT[i] = 1e-4;
  en.wind01[i] = 0;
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
