/**
 * The Grave Knight and the Bell-Eater: attacks you can see coming. Every attack winds up with a
 * telegraph that shows exactly where it lands (`Telegraph` in types.ts), stands still while it
 * winds up, then lands on whatever is still inside the shape.
 *
 * Fairness: every windup is long enough that a player who takes half a second to react and then
 * runs straight out at the slowest hero speed (Pallbearer's Tread) is clear before it lands
 * (`REACTION`, checked by elites.test.ts). Change a radius and the windup must follow.
 */
import { F_BOSS, F_ELITE, K_BELL_EATER, K_SHAMBLER, KIND_STATS, PHASE_ACTIVE } from './enemies';
import { angleDiff, segDist } from './skills/common';
import type { Telegraph } from './types';
import { HERO, type World } from './world';

/** The reaction time every telegraph must leave room for, seconds. */
export const REACTION = 0.5;

export const KNIGHT = {
  /** Cleave: windup, reach, half-angle, damage, cooldown, and when it starts. */
  windup: 1.2,
  reach: 3.8,
  half: Math.PI / 3,
  damage: 22,
  cooldown: 2.4,
  startRange: 3.4,
  knock: 6,
  /**
   * The lunge: when you keep out of its reach it marks a lane to where you stand, braces, then
   * drives down it. An elite alive near you is always a real threat, however well you kite.
   */
  lungeFrom: 4.5,
  lungeTo: 11,
  lungeWindup: 1.0,
  lungeHalfWidth: 1.2,
  lungeOver: 1.5,
  lungeSpeed: 13,
  lungeDamage: 18,
  lungeCooldown: 3.2,
} as const;

export const BOSS = {
  /** Seconds after rising before the first attack. */
  firstAttack: 4,
  cooldown: 2.6,
  cooldownRage: 1.7,
  slamWindup: 1.5,
  slamRadius: 3.0,
  slamDamage: 22,
  chargeWindup: 1.1,
  chargeLen: 14,
  chargeHalfWidth: 1.6,
  chargeSpeed: 16,
  chargeDamage: 20,
  /** The toll is slow and stops: you dodge it by walking out of its circle. */
  tollWindup: 1.0,
  tollRadius: 9,
  tollSpeed: 6,
  tollDamage: 14,
  /** The ring is this thick: you are hit if its front passes you. */
  tollBand: 0.9,
  /** Phase two below half life: a rise of the dead around it, and slams come in threes. */
  rageAt: 0.5,
  rageSummon: 12,
  rageSlams: 3,
  /** The second and third slams of a volley: smaller, and a little quicker. */
  followWindup: 1.2,
  followRadius: 2.4,
} as const;

type Mode = 'idle' | 'cleave' | 'slam' | 'charge' | 'charging' | 'toll' | 'tolling';

interface Attack {
  enemyId: number;
  mode: Mode;
  t: number;
  cd: number;
  tel: Telegraph | null;
  /** Slams left in a rage volley, and this slam's windup and radius. */
  left: number;
  windup: number;
  radius: number;
  hitHero: boolean;
  /** How many times running the Bell-Eater has picked the same attack. */
  same: number;
  last: string;
  dirX: number;
  dirZ: number;
  travelled: number;
  next: number;
}

export class Elites {
  private readonly list: Attack[] = [];

  constructor(private readonly w: World) {}

  /** A new elite rose: track it. */
  track(enemyId: number): void {
    const i = this.w.en.find(enemyId);
    const boss = i >= 0 && (this.w.en.flags[i]! & F_BOSS) !== 0;
    this.list.push({
      enemyId,
      mode: 'idle',
      t: 0,
      // The Bell-Eater takes a breath after it rises before its first attack.
      cd: boss ? BOSS.firstAttack : 1.5,
      tel: null,
      left: 0,
      windup: 0,
      radius: 0,
      hitHero: false,
      same: 0,
      last: '',
      dirX: 0,
      dirZ: 0,
      travelled: 0,
      next: 0,
    });
  }

  step(dt: number): void {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    for (let a = this.list.length - 1; a >= 0; a--) {
      const at = this.list[a]!;
      const i = en.find(at.enemyId);
      if (i < 0 || !en.alive(i)) {
        this.drop(a);
        continue;
      }
      if (v.phase[i] !== PHASE_ACTIVE) continue;
      const boss = (en.flags[i]! & F_BOSS) !== 0;
      if (boss) this.stepBoss(at, i, dt);
      else this.stepKnight(at, i, dt);
    }
  }

  /** Clears telegraphs whose elite is gone. */
  private drop(a: number): void {
    const at = this.list[a]!;
    this.clearTel(at);
    const last = this.list.pop()!;
    if (last !== at) this.list[a] = last;
  }

  private clearTel(at: Attack): void {
    if (!at.tel) return;
    this.w.removeTelegraph(at.tel);
    at.tel = null;
  }

  private tel(at: Attack, kind: Telegraph['kind'], x: number, z: number, yaw: number): Telegraph {
    this.clearTel(at);
    const t = this.w.addTelegraph(at.enemyId, kind, x, z, yaw);
    at.tel = t;
    return t;
  }

  private stepKnight(at: Attack, i: number, dt: number): void {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    const h = w.hero;
    const base = KIND_STATS[v.kind[i]!]!.speed;
    const pinned = en.pinT[i]! > 0;
    if (at.mode === 'idle') {
      en.speed[i] = base;
      at.cd -= dt;
      const d = Math.hypot(h.x - v.x[i]!, h.z - v.z[i]!);
      if (at.cd <= 0 && d <= KNIGHT.startRange && !pinned) {
        at.mode = 'cleave';
        at.t = 0;
        const yaw = Math.atan2(h.x - v.x[i]!, h.z - v.z[i]!);
        const t = this.tel(at, 'cleave', v.x[i]!, v.z[i]!, yaw);
        t.r = KNIGHT.reach;
        t.arc = KNIGHT.half;
      } else if (at.cd <= 0 && d >= KNIGHT.lungeFrom && d <= KNIGHT.lungeTo && !pinned) {
        at.mode = 'charge';
        at.t = 0;
        at.hitHero = false;
        at.dirX = (h.x - v.x[i]!) / d;
        at.dirZ = (h.z - v.z[i]!) / d;
        at.radius = d + KNIGHT.lungeOver;
        const t = this.tel(at, 'charge', v.x[i]!, v.z[i]!, Math.atan2(at.dirX, at.dirZ));
        t.r = KNIGHT.lungeHalfWidth;
        t.len = at.radius;
      }
      return;
    }
    if (at.mode === 'charge' || at.mode === 'charging') {
      this.stepKnightLunge(at, i, dt, base);
      return;
    }
    // Winding up: it stands and turns no more.
    en.speed[i] = 0;
    const t = at.tel!;
    v.yaw[i] = t.yaw;
    t.x = v.x[i]!;
    t.z = v.z[i]!;
    at.t += dt;
    t.t = Math.min(1, at.t / KNIGHT.windup);
    if (at.t < KNIGHT.windup) return;
    const dx = h.x - t.x;
    const dz = h.z - t.z;
    const d = Math.hypot(dx, dz);
    if (d <= KNIGHT.reach + HERO.r && Math.abs(angleDiff(Math.atan2(dx, dz), t.yaw)) <= t.arc) {
      w.hurt(KNIGHT.damage * this.scale(i), t.x, t.z, KNIGHT.knock, i, 'cleave');
    }
    this.clearTel(at);
    at.mode = 'idle';
    at.cd = KNIGHT.cooldown;
    en.speed[i] = base;
  }

  /** The lunge: brace while the lane fills, then drive down it once; a pin stops it braced. */
  private stepKnightLunge(at: Attack, i: number, dt: number, base: number): void {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    const h = w.hero;
    const tel = at.tel!;
    en.speed[i] = 0;
    v.yaw[i] = tel.yaw;
    if (at.mode === 'charge') {
      if (en.pinT[i]! > 0) {
        this.endKnight(at, i, base);
        return;
      }
      tel.x = v.x[i]!;
      tel.z = v.z[i]!;
      at.t += dt;
      tel.t = Math.min(1, at.t / KNIGHT.lungeWindup);
      if (at.t >= KNIGHT.lungeWindup) {
        at.mode = 'charging';
        at.travelled = 0;
      }
      return;
    }
    const st = KNIGHT.lungeSpeed;
    en.px[i]! += at.dirX * st;
    en.pz[i]! += at.dirZ * st;
    at.travelled += st * dt;
    tel.t = 1;
    if (!at.hitHero) {
      const ex = tel.x + at.dirX * at.radius;
      const ez = tel.z + at.dirZ * at.radius;
      const dl = segDist(h.x, h.z, tel.x, tel.z, ex, ez);
      const near = Math.hypot(h.x - v.x[i]!, h.z - v.z[i]!);
      if (dl <= KNIGHT.lungeHalfWidth + HERO.r && near <= KIND_STATS[v.kind[i]!]!.r + 1) {
        at.hitHero = true;
        w.hurt(KNIGHT.lungeDamage * this.scale(i), v.x[i]!, v.z[i]!, KNIGHT.knock, i, 'charge');
      }
    }
    if (at.travelled >= at.radius) this.endKnight(at, i, base);
  }

  private endKnight(at: Attack, i: number, base: number): void {
    this.clearTel(at);
    at.mode = 'idle';
    at.cd = KNIGHT.lungeCooldown;
    this.w.en.speed[i] = base;
  }

  private scale(i: number): number {
    const en = this.w.en;
    return en.dmg[i]! / KIND_STATS[en.view.kind[i]!]!.dmg;
  }

  private stepBoss(at: Attack, i: number, dt: number): void {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    const h = w.hero;
    const base = KIND_STATS[K_BELL_EATER]!.speed;
    const rage = v.hp01[i]! < BOSS.rageAt;
    if (rage && w.bossPhase < 2) {
      w.bossPhase = 2;
      w.emit({ type: 'boss', phase: 'rage' });
      // The dead answer the bell: a ring of them rises around it.
      for (let k = 0; k < BOSS.rageSummon; k++) {
        const a = (k / BOSS.rageSummon) * Math.PI * 2;
        const x = v.x[i]! + Math.sin(a) * 4.5;
        const z = v.z[i]! + Math.cos(a) * 4.5;
        const hpS = en.hpMax[i]! / KIND_STATS[K_BELL_EATER]!.hp;
        w.en.spawn(K_SHAMBLER, x, z, Math.max(1, hpS), this.scale(i), a);
      }
    }
    const dmgS = this.scale(i);
    switch (at.mode) {
      case 'idle': {
        en.speed[i] = base * (rage ? 1.25 : 1);
        at.cd -= dt;
        if (at.cd > 0) return;
        const d = Math.hypot(h.x - v.x[i]!, h.z - v.z[i]!);
        // Close: slam. Middle: charge. Far: toll. A little variety from the night's rng.
        const roll = w.rng.next();
        let pick: 'slam' | 'charge' | 'toll';
        if (d < 4.5) pick = roll < 0.75 ? 'slam' : 'toll';
        else if (d < BOSS.tollRadius) pick = roll < 0.6 ? 'charge' : 'toll';
        else pick = 'charge';
        // Never the same thing three times running when it has another in reach: the toll
        // breaks a run of slams or charges, and a slam or charge breaks a run of tolls.
        if (pick === at.last && at.same >= 2 && d < BOSS.tollRadius) {
          pick = pick === 'toll' ? (d < 4.5 ? 'slam' : 'charge') : 'toll';
        }
        at.same = pick === at.last ? at.same + 1 : 1;
        at.last = pick;
        at.t = 0;
        at.hitHero = false;
        en.speed[i] = 0;
        if (pick === 'slam') {
          at.mode = 'slam';
          at.left = rage ? BOSS.rageSlams : 1;
          at.windup = BOSS.slamWindup;
          at.radius = BOSS.slamRadius;
          const tel = this.tel(at, 'slam', h.x, h.z, 0);
          tel.r = at.radius;
        } else if (pick === 'charge') {
          at.mode = 'charge';
          const yaw = Math.atan2(h.x - v.x[i]!, h.z - v.z[i]!);
          at.dirX = Math.sin(yaw);
          at.dirZ = Math.cos(yaw);
          const tel = this.tel(at, 'charge', v.x[i]!, v.z[i]!, yaw);
          tel.r = BOSS.chargeHalfWidth;
          tel.len = BOSS.chargeLen;
          v.yaw[i] = yaw;
        } else {
          at.mode = 'toll';
          const tel = this.tel(at, 'toll', v.x[i]!, v.z[i]!, 0);
          tel.r = BOSS.tollRadius;
        }
        return;
      }
      case 'slam': {
        en.speed[i] = 0;
        const tel = at.tel!;
        at.t += dt;
        tel.t = Math.min(1, at.t / at.windup);
        if (at.t < at.windup) return;
        if (Math.hypot(h.x - tel.x, h.z - tel.z) <= at.radius + HERO.r) {
          w.hurt(BOSS.slamDamage * dmgS, tel.x, tel.z, 8, i, 'slam');
        }
        at.left--;
        if (at.left > 0) {
          // The next slam of the volley, where you are now: smaller and a little quicker.
          at.t = 0;
          at.windup = BOSS.followWindup;
          at.radius = BOSS.followRadius;
          const t2 = this.tel(at, 'slam', h.x, h.z, 0);
          t2.r = at.radius;
          return;
        }
        this.endBoss(at, i, rage);
        return;
      }
      case 'charge': {
        en.speed[i] = 0;
        const tel = at.tel!;
        tel.x = v.x[i]!;
        tel.z = v.z[i]!;
        at.t += dt;
        tel.t = Math.min(1, at.t / BOSS.chargeWindup);
        if (at.t >= BOSS.chargeWindup) {
          at.mode = 'charging';
          at.travelled = 0;
        }
        return;
      }
      case 'charging': {
        en.speed[i] = 0;
        const st = BOSS.chargeSpeed;
        en.px[i]! += at.dirX * st;
        en.pz[i]! += at.dirZ * st;
        at.travelled += st * dt;
        const tel = at.tel!;
        tel.t = 1;
        if (!at.hitHero) {
          const ex = tel.x + at.dirX * BOSS.chargeLen;
          const ez = tel.z + at.dirZ * BOSS.chargeLen;
          const dl = segDist(h.x, h.z, tel.x, tel.z, ex, ez);
          const near = Math.hypot(h.x - v.x[i]!, h.z - v.z[i]!);
          if (dl <= BOSS.chargeHalfWidth + HERO.r && near <= KIND_STATS[K_BELL_EATER]!.r + 1) {
            at.hitHero = true;
            w.hurt(BOSS.chargeDamage * dmgS, v.x[i]!, v.z[i]!, 10, i, 'charge');
          }
        }
        if (at.travelled >= BOSS.chargeLen) this.endBoss(at, i, rage);
        return;
      }
      case 'toll': {
        en.speed[i] = 0;
        const tel = at.tel!;
        at.t += dt;
        tel.t = Math.min(1, at.t / BOSS.tollWindup);
        if (at.t >= BOSS.tollWindup) {
          at.mode = 'tolling';
          tel.grow = 0;
        }
        return;
      }
      case 'tolling': {
        en.speed[i] = 0;
        const tel = at.tel!;
        const prev = tel.grow;
        tel.grow = Math.min(BOSS.tollRadius, prev + BOSS.tollSpeed * dt);
        if (!at.hitHero) {
          const d = Math.hypot(h.x - tel.x, h.z - tel.z);
          if (d >= prev - BOSS.tollBand && d <= tel.grow + HERO.r) {
            at.hitHero = true;
            w.hurt(BOSS.tollDamage * dmgS, tel.x, tel.z, 4, i, 'toll');
          }
        }
        if (tel.grow >= BOSS.tollRadius) this.endBoss(at, i, rage);
        return;
      }
      default:
        return;
    }
  }

  private endBoss(at: Attack, i: number, rage: boolean): void {
    this.clearTel(at);
    at.mode = 'idle';
    at.cd = rage ? BOSS.cooldownRage : BOSS.cooldown;
    this.w.en.speed[i] = KIND_STATS[K_BELL_EATER]!.speed;
  }

  /** How many elites are alive and tracked (bosses included). */
  get count(): number {
    return this.list.length;
  }

  clear(): void {
    for (const at of this.list) this.clearTel(at);
    this.list.length = 0;
  }
}

/** True if enemy i is an elite or the boss. */
export function isElite(w: World, i: number): boolean {
  return (w.en.flags[i]! & F_ELITE) !== 0;
}
