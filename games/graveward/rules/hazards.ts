/**
 * Harm that does not wait for the crowd to reach you (pacing round 4). A build that kills
 * everything before it arrives still has to move:
 *
 * - **Thrown headstones** (from 5:00): a Brute you can see, held fast or not (being Pinned does
 *   not stop its arms), wrenches up a headstone and hurls it at where you will be. The circle it
 *   lands in is drawn on the ground first (`stone` telegraph), the stone arcs into it, and whoever
 *   is still inside is hurt and knocked back.
 * - **The grasping earth** (from 6:00): the yard itself turns. A patch of ground near you shows a
 *   ring (`earth` telegraph), then hands of the buried dead come up through it: whoever stands in
 *   it is hurt and held fast for a moment.
 *
 * How often each comes is a number a minute in the night table (`NightStage.stones`, `.earth`),
 * whatever the build kills. Every windup leaves the room every telegraph does: a warden who
 * takes `REACTION` to see it and then walks straight out at the slowest speed is clear (held by
 * threat.test.ts). Pooled: no allocation per step.
 */
import { NIGHT_STAGES } from '../content/night';
import { K_BRUTE, K_SHAMBLER, KIND_STATS, PHASE_ACTIVE, PHASE_DYING } from './enemies';
import type { Telegraph } from './types';
import { HERO, type World } from './world';
import { ARENA_RADIUS, yardDepth } from './yard';

export const STONE = {
  /** Seconds from the warning to the stone landing (the warning shows all of it). */
  time: 1.0,
  /** Share of `time` the Brute winds up before the stone leaves its hand. */
  release: 0.3,
  /** Radius of the circle it lands in. */
  r: 1.4,
  /** It hits this many times as hard as a Brute's touch, and knocks you this hard. */
  damage: 2.4,
  knock: 5,
  /** It aims this many seconds ahead of your walk (where you will be when it lands). */
  lead: 0.85,
  /** The Brute must be at least this far off, and on screen (inside this share of its edge). */
  near: 4,
  screen: 0.92,
  /** A stone that lands keeps the next from hurting for this long. */
  mercy: 1.1,
  /** Seconds the stone lies where it fell before it sinks. */
  lie: 1.4,
  /**
   * Staggered (w13 critic): at most `air` in the air at once, and at least `gap` seconds between
   * one throw and the next, so two circles never close on the same step.
   */
  air: 2,
  gap: 1.2,
  /**
   * A stone is never thrown at a hero with no way out: some key must walk clear of the circle
   * without running into one of the dead (`clear`, metres of room beside the body).
   */
  clear: 0.15,
  /** Slots (in the air and lying), and how many of the dead are looked at each step. */
  slots: 10,
  look: 48,
} as const;

export const EARTH = {
  /** Seconds of warning before the hands come up. */
  windup: 1.0,
  r: 1.3,
  /** It hits this many times as hard as a shambler's touch. */
  damage: 4.8,
  /** Seconds it holds you fast, and how long the hands stay up. */
  hold: 0.55,
  up: 0.9,
  /** It opens about this many seconds ahead of your walk, give or take `scatter` metres. */
  lead: 1.0,
  scatter: 1.2,
  /** From this time a patch can open as a row of three across your way. */
  rowsFrom: 480,
  rowChance: 0.35,
  rowGap: 2.4,
  slots: 12,
} as const;

interface Throw {
  mode: number; // 0 free, 1 in the air, 2 lying
  enemyId: number;
  hint: number;
  speed: number;
  stopped: boolean;
  /** Its arms are still going up with the stone (the Brute's `wind01`). */
  winding: boolean;
  t: number;
  tel: Telegraph | null;
}

interface Patch {
  mode: number; // 0 free, 1 warning, 2 up
  t: number;
  tel: Telegraph | null;
}

/** The night's rate for one of the hazards, per second, at time `t` (a straight line between minutes). */
function perSecond(t: number, key: 'stones' | 'earth', tier: number): number {
  const last = NIGHT_STAGES.length - 1;
  const i = Math.min(last, Math.floor(t / 60));
  const into = Math.min(1, (t - i * 60) / 60);
  const a = NIGHT_STAGES[i]![key];
  // A minute that has none has none: the hazard opens with the first minute that sets a number.
  if (a <= 0) return 0;
  const b = i < last ? NIGHT_STAGES[i + 1]![key] : a;
  const n = a + (b - a) * into;
  return (n * (1 + 0.25 * tier)) / 60;
}

export class Hazards {
  private readonly throws: Throw[] = [];
  private readonly patches: Patch[] = [];
  private stoneDue = 0;
  private stoneAt = -1e9;
  private earthDue = 0;
  private mercy = 0;
  private scan = 0;
  private lastX = 0;
  private lastZ = 0;
  velX = 0;
  velZ = 0;

  constructor(private readonly w: World) {
    for (let k = 0; k < STONE.slots; k++) {
      this.throws.push({
        mode: 0,
        enemyId: 0,
        hint: -1,
        speed: 0,
        stopped: false,
        winding: false,
        t: 0,
        tel: null,
      });
    }
    for (let k = 0; k < EARTH.slots; k++) this.patches.push({ mode: 0, t: 0, tel: null });
  }

  /** `on`: false in the practice yard. `dmgScale`: the night's damage ramp (no soft start). */
  step(dt: number, on: boolean, dmgScale: number): void {
    const w = this.w;
    const h = w.hero;
    if (dt > 0) {
      // Smoothed: a stick tapped for one frame does not throw the aim across the yard.
      const k = 1 - Math.exp(-dt / 0.15);
      this.velX += ((h.x - this.lastX) / dt - this.velX) * k;
      this.velZ += ((h.z - this.lastZ) / dt - this.velZ) * k;
    }
    this.lastX = h.x;
    this.lastZ = h.z;
    if (this.mercy > 0) this.mercy -= dt;
    this.stepThrows(dt, dmgScale);
    this.stepPatches(dt, dmgScale);
    if (!on || h.hp <= 0) return;
    const t = w.time;
    // Each hazard keeps a clock that runs at the night's rate; at 1 it fires and starts again.
    this.stoneDue += perSecond(t, 'stones', w.tier) * dt;
    if (this.stoneDue >= 1 && this.startThrow()) this.stoneDue -= 1;
    // (No Brute in sight: the throw waits for one, but not for ever.)
    if (this.stoneDue > 2) this.stoneDue = 2;
    this.earthDue += perSecond(t, 'earth', w.tier) * dt;
    if (this.earthDue >= 1) {
      this.earthDue -= 1;
      this.startEarth();
    }
  }

  private stepThrows(dt: number, dmgScale: number): void {
    const w = this.w;
    const en = w.en;
    const h = w.hero;
    for (const s of this.throws) {
      if (s.mode === 0) continue;
      const tel = s.tel!;
      s.t += dt;
      if (s.mode === 2) {
        tel.grow = s.t - STONE.time;
        if (tel.grow >= STONE.lie) this.freeThrow(s);
        continue;
      }
      // The Brute stands while it winds up (unless it is already held, or gone: the stone flies).
      if (s.stopped) {
        const i = en.find(s.enemyId, s.hint);
        if (i >= 0) s.hint = i;
        if (s.t >= STONE.time * STONE.release || i < 0) {
          if (i >= 0) en.speed[i] = s.speed;
          s.stopped = false;
        } else if (en.speed[i]! > 0) {
          en.speed[i] = 0;
        }
      }
      // Its arms go up with the stone and come down as it leaves its hand (`wind01`, drawn).
      if (s.winding) {
        const i = en.find(s.enemyId, s.hint);
        const lift = s.t / (STONE.time * STONE.release);
        if (i >= 0) {
          s.hint = i;
          en.wind01[i] = lift < 1 ? lift : 0;
        }
        if (lift >= 1 || i < 0) s.winding = false;
      }
      tel.t = Math.min(1, s.t / STONE.time);
      if (s.t < STONE.time) continue;
      s.mode = 2;
      tel.t = 1;
      tel.grow = 0;
      const d = Math.hypot(h.x - tel.x, h.z - tel.z);
      if (d <= tel.r + HERO.r && this.mercy <= 0) {
        // Who threw it: the Brute if it still stands, else its kind all the same.
        const i = en.find(s.enemyId, s.hint);
        const dmg = KIND_STATS[K_BRUTE]!.dmg * STONE.damage * dmgScale;
        const got = w.hurt(dmg, tel.x, tel.z, STONE.knock, i, 'stone', K_BRUTE);
        if (got > 0) this.mercy = STONE.mercy;
      }
    }
  }

  private stepPatches(dt: number, dmgScale: number): void {
    const w = this.w;
    const h = w.hero;
    for (const p of this.patches) {
      if (p.mode === 0) continue;
      const tel = p.tel!;
      p.t += dt;
      if (p.mode === 2) {
        tel.grow = p.t - EARTH.windup;
        if (tel.grow >= EARTH.up) this.freePatch(p);
        continue;
      }
      tel.t = Math.min(1, p.t / EARTH.windup);
      if (p.t < EARTH.windup) continue;
      p.mode = 2;
      tel.t = 1;
      tel.grow = 0;
      const d = Math.hypot(h.x - tel.x, h.z - tel.z);
      if (d <= tel.r + HERO.r) {
        const dmg = KIND_STATS[K_SHAMBLER]!.dmg * EARTH.damage * dmgScale;
        const got = w.hurt(dmg, tel.x, tel.z, 0, -1, 'earth', K_SHAMBLER);
        if (got > 0) h.rootT = Math.max(h.rootT, EARTH.hold);
      }
    }
  }

  /** A Brute in sight throws. Returns false when none could. */
  private startThrow(): boolean {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    const h = w.hero;
    if (v.count === 0) return false;
    const s = this.freeThrowSlot();
    if (!s) return false;
    if (w.time - this.stoneAt < STONE.gap) return false;
    let air = 0;
    for (const o of this.throws) if (o.mode === 1) air++;
    if (air >= STONE.air) return false;
    for (let k = 0; k < Math.min(STONE.look, v.count); k++) {
      const i = this.scan++ % v.count;
      if (v.kind[i] !== K_BRUTE || v.phase[i] !== PHASE_ACTIVE) continue;
      // Stunned, it cannot; held fast, its arms are still free.
      if (en.stunT[i]! > 0) continue;
      const dx = v.x[i]! - h.x;
      const dz = v.z[i]! - h.z;
      if (dx * dx + dz * dz < STONE.near * STONE.near) continue;
      if (w.frame.reach(dx, dz) > STONE.screen) continue;
      // Where you will be when it lands, if you keep walking as you are; inside the fence.
      let lx = h.x + this.velX * STONE.lead;
      let lz = h.z + this.velZ * STONE.lead;
      const lr = Math.hypot(lx, lz);
      const max = w.yardRadius - 1.5;
      if (lr > max) {
        lx *= max / lr;
        lz *= max / lr;
      }
      // Boxed in: no stone (it waits for an opening, or a Brute with another aim).
      if (!this.wayOut(lx, lz)) {
        if (this.scan >= v.count) this.scan %= v.count;
        return false;
      }
      const fx = lx - v.x[i]!;
      const fz = lz - v.z[i]!;
      this.stoneAt = w.time;
      const tel = w.addTelegraph(v.id[i]!, 'stone', lx, lz, Math.atan2(fx, fz));
      tel.r = STONE.r;
      tel.len = Math.hypot(fx, fz);
      s.mode = 1;
      s.t = 0;
      s.tel = tel;
      s.enemyId = v.id[i]!;
      s.hint = i;
      s.speed = en.speed[i]!;
      s.stopped = s.speed > 0 && en.pinT[i]! <= 0;
      if (s.stopped) en.speed[i] = 0;
      s.winding = true;
      v.yaw[i] = Math.atan2(fx, fz);
      if (this.scan >= v.count) this.scan %= v.count;
      return true;
    }
    if (this.scan >= v.count) this.scan %= v.count;
    return false;
  }

  /**
   * Whether the hero has a way out of a stone circle at (cx, cz): one of the eight keys walks
   * them clear of it without meeting the body of one of the dead (wraiths drift through) or the
   * fence. A hero outside the circle can always stop.
   */
  private wayOut(cx: number, cz: number): boolean {
    const w = this.w;
    const h = w.hero;
    const R = STONE.r + HERO.r;
    const ox = h.x - cx;
    const oz = h.z - cz;
    const c = ox * ox + oz * oz - R * R;
    if (c >= 0) return true;
    const en = w.en;
    const v = en.view;
    const n = w.grid.query(en, h.x, h.z, 2 * R + 1, w.q1);
    for (let k = 0; k < 8; k++) {
      const ux = Math.cos((k * Math.PI) / 4);
      const uz = Math.sin((k * Math.PI) / 4);
      // How far along this key the circle's edge is (the far root: the hero is inside).
      const b = ox * ux + oz * uz;
      const exit = -b + Math.sqrt(b * b - c);
      const px = h.x + ux * exit;
      const pz = h.z + uz * exit;
      const room =
        w.yardRadius > ARENA_RADIUS ? w.yardRadius - Math.hypot(px, pz) : yardDepth(px, pz);
      if (room < HERO.r) continue;
      let open = true;
      for (let j = 0; j < n && open; j++) {
        const e = w.q1[j]!;
        if (v.phase[e] === PHASE_DYING || KIND_STATS[v.kind[e]!]!.ghost > 0.5) continue;
        const ex = v.x[e]! - h.x;
        const ez = v.z[e]! - h.z;
        const along = ex * ux + ez * uz;
        if (along <= 0 || along > exit + en.r[e]!) continue;
        const side = Math.abs(ex * uz - ez * ux);
        if (side < en.r[e]! + HERO.r + STONE.clear) open = false;
      }
      if (open) return true;
    }
    return false;
  }

  private startEarth(): void {
    const w = this.w;
    const h = w.hero;
    const rng = w.rng;
    const cx = h.x + this.velX * EARTH.lead;
    const cz = h.z + this.velZ * EARTH.lead;
    const a = rng.next() * Math.PI * 2;
    const r = Math.sqrt(rng.next()) * EARTH.scatter;
    const x = cx + Math.sin(a) * r;
    const z = cz + Math.cos(a) * r;
    if (w.time >= EARTH.rowsFrom && rng.next() < EARTH.rowChance) {
      // A row of three across your way: step back or round its end.
      const sp = Math.hypot(this.velX, this.velZ);
      const across = sp > 0.5 ? Math.atan2(this.velX, this.velZ) + Math.PI / 2 : a;
      const sx = Math.sin(across) * EARTH.rowGap;
      const sz = Math.cos(across) * EARTH.rowGap;
      for (let k = -1; k <= 1; k++) this.openPatch(x + sx * k, z + sz * k);
      return;
    }
    this.openPatch(x, z);
  }

  private openPatch(x: number, z: number): void {
    const w = this.w;
    const lr = Math.hypot(x, z);
    const max = w.yardRadius - 1;
    if (lr > max) {
      x *= max / lr;
      z *= max / lr;
    }
    const p = this.freePatchSlot();
    if (!p) return;
    const tel = w.addTelegraph(0, 'earth', x, z, 0);
    tel.r = EARTH.r;
    p.mode = 1;
    p.t = 0;
    p.tel = tel;
  }

  private freeThrowSlot(): Throw | null {
    for (const s of this.throws) if (s.mode === 0) return s;
    return null;
  }

  private freePatchSlot(): Patch | null {
    for (const p of this.patches) if (p.mode === 0) return p;
    return null;
  }

  private freeThrow(s: Throw): void {
    if (s.tel) this.w.removeTelegraph(s.tel);
    s.tel = null;
    s.mode = 0;
  }

  private freePatch(p: Patch): void {
    if (p.tel) this.w.removeTelegraph(p.tel);
    p.tel = null;
    p.mode = 0;
  }
}
