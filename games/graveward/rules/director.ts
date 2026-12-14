/**
 * The director: who rises, where and when. A spawn budget that ramps over the night with waves
 * and lulls, the Grave Knight at 2:30 and then about every 90 s, open graves that keep the dead
 * coming until you stand on them, and the Bell-Eater at 10:00.
 */

import { GEAR } from '../content/gear';
import { RITES } from '../content/rites';
import { Elites } from './elites';
import {
  ENEMY_CAP,
  F_ELITE,
  K_BELL_EATER,
  K_BRUTE,
  K_KNIGHT,
  K_SHAMBLER,
  K_WRAITH,
  KIND_STATS,
  PHASE_DYING,
} from './enemies';
import type { Random } from './rng';
import type { Telegraph } from './types';
import { BOSS_HIDE, type World } from './world';
import { ARENA_RADIUS, YARD_OBSTACLES } from './yard';

/** Open Gate: this many times the dead. Veiled Helm: seconds of warning before an elite rises. */
const OPEN_GATE_SPAWN = RITES['open-gate'].params.spawn ?? 2;
const HELM_WARN = GEAR['veiled-helm'].params.warn ?? 3;

/** The practice yard. Mutable so the step-cost test can fill it to a crowd. */
export const PRACTICE = { crowd: 60 };

export const NIGHT = {
  /** Dawn: the Bell-Eater rises. */
  dawn: 600,
  /** Dead on the field: base + ramp × (t / dawn) ^ curve. */
  aliveBase: 18,
  aliveRamp: 260,
  aliveCurve: 1.15,
  /** Waves: the target swells and ebbs on this period, by this share. */
  wavePeriod: 50,
  waveDepth: 0.3,
  /** While the Bell-Eater stands the rest thin out. */
  bossShare: 0.4,
  /** The practice yard's dead are as tough as at this fraction of the night. */
  practiceAt: 0.5,
  /** Rises per second: at least, at most. */
  rateMin: 2,
  rateMax: 30,
  /** Wraiths from this time, brutes from this. */
  wraithsFrom: 45,
  brutesFrom: 150,
  /** Life and damage ramp over the night, and per tier past dawn. */
  hpRamp: 7,
  /** Life ramps on this curve: gently to the middle of the night, steeply to dawn. */
  hpCurve: 1.3,
  hpTier: 0.6,
  dmgRamp: 0.6,
  dmgTier: 0.25,
  /**
   * The first of the dead are frail: those that rise at dusk hit for this share, and the share
   * climbs to full by `softUntil` seconds. A new player who only stands and looks lives past 0:30.
   */
  softStart: 0.25,
  softUntil: 50,
  /** Rises happen this far from you. */
  ringMin: 14,
  ringMax: 18,
  /** Grave Knights. */
  firstElite: 150,
  eliteEvery: 90,
  eliteJitter: 10,
  /** Open graves: first, every, at most, rise every, seal by standing this long this close. */
  openFirst: 75,
  openEvery: 70,
  openMax: 3,
  openRise: 2.5,
  openSeal: 1.5,
  openSealRadius: 1.4,
  openRadius: 1.2,
  /** Exits past dawn: the next one after each stay. */
  exits: [900, 1200, 1500] as readonly number[],
  /** Past dawn, elites come this often. */
  lateEliteEvery: 60,
} as const;

export class Director {
  readonly elites: Elites;
  private budget = 0;
  private nextElite: number = NIGHT.firstElite;
  private nextOpen: number = NIGHT.openFirst;
  private bossRisen = false;
  /** Seconds the hero has stood on each open grave (by ground id). */
  private readonly seal = new Map<number, number>();
  private readonly rise = new Map<number, number>();

  constructor(
    private readonly w: World,
    private readonly rng: Random,
    private readonly practice: boolean,
  ) {
    this.elites = new Elites(w);
  }

  get bossHasRisen(): boolean {
    return this.bossRisen;
  }

  hpScale(): number {
    // The practice yard holds the dead at their 5:00 toughness, so states and chains show.
    const t = this.practice ? NIGHT.practiceAt : Math.min(1, this.w.time / NIGHT.dawn);
    return (1 + NIGHT.hpRamp * t ** NIGHT.hpCurve) * (1 + NIGHT.hpTier * this.w.tier);
  }

  dmgScale(): number {
    // The practice yard holds the dead at their 5:00 toughness, so states and chains show.
    const t = this.practice ? NIGHT.practiceAt : Math.min(1, this.w.time / NIGHT.dawn);
    const soft = this.practice
      ? 1
      : NIGHT.softStart + (1 - NIGHT.softStart) * Math.min(1, this.w.time / NIGHT.softUntil);
    return (1 + NIGHT.dmgRamp * t) * (1 + NIGHT.dmgTier * this.w.tier) * soft;
  }

  /** How many of the dead the night wants on the field right now. */
  target(): number {
    const w = this.w;
    const t = Math.min(1, w.time / NIGHT.dawn);
    let n = NIGHT.aliveBase + NIGHT.aliveRamp * t ** NIGHT.aliveCurve;
    if (w.time > NIGHT.dawn) n *= 1 + 0.15 * w.tier;
    n *= 1 + NIGHT.waveDepth * Math.sin((w.time / NIGHT.wavePeriod) * Math.PI * 2);
    // Open Gate: twice the dead, each with its one shard (so twice the shards).
    if (w.flags.openGate) n *= OPEN_GATE_SPAWN;
    if (w.bossId !== 0) n *= NIGHT.bossShare;
    return Math.min(ENEMY_CAP - 40, n);
  }

  step(dt: number): void {
    const w = this.w;
    if (this.practice) {
      // The practice yard: a steady crowd, no elites, no boss.
      this.fill(dt, PRACTICE.crowd);
      return;
    }
    this.fill(dt, this.target());
    this.stepWarning(dt);
    // With the Veiled Helm the warning starts three seconds early, so the elite still rises on
    // time (the Bell-Eater at dawn exactly).
    const at = w.time + (w.flags.veiledHelm ? HELM_WARN : 0);
    if (at >= this.nextElite && !(at >= NIGHT.dawn - 20 && !this.bossRisen)) {
      this.raiseElite(K_KNIGHT);
      const every = at > NIGHT.dawn ? NIGHT.lateEliteEvery : NIGHT.eliteEvery;
      this.nextElite = at + every + this.rng.range(-NIGHT.eliteJitter, NIGHT.eliteJitter);
    }
    if (!this.bossRisen && at >= NIGHT.dawn) {
      this.bossRisen = true;
      this.raiseElite(K_BELL_EATER);
    }
    this.stepOpenGraves(dt);
  }

  private fill(dt: number, target: number): void {
    const w = this.w;
    let alive = 0;
    const v = w.en.view;
    for (let i = 0; i < v.count; i++) if (v.phase[i] !== PHASE_DYING) alive++;
    const missing = target - alive;
    if (missing <= 0) {
      this.budget = 0;
      return;
    }
    const rate = Math.min(NIGHT.rateMax, Math.max(NIGHT.rateMin, missing * 0.5));
    this.budget += rate * dt;
    while (this.budget >= 1) {
      this.budget -= 1;
      const p = this.ringPoint(NIGHT.ringMin, NIGHT.ringMax);
      this.spawnAt(this.pickKind(), p.x, p.z);
    }
  }

  private pickKind(): number {
    const t = this.w.time;
    const r = this.rng.next();
    const brute = t >= NIGHT.brutesFrom ? Math.min(0.12, 0.04 + (t - NIGHT.brutesFrom) / 4000) : 0;
    const wraith = t >= NIGHT.wraithsFrom ? Math.min(0.3, 0.1 + (t - NIGHT.wraithsFrom) / 2000) : 0;
    if (r < brute) return K_BRUTE;
    if (r < brute + wraith) return K_WRAITH;
    return K_SHAMBLER;
  }

  private readonly pt = { x: 0, z: 0 };

  /** A point between `min` and `max` from the hero, inside the fence and clear of the stones. */
  private ringPoint(min: number, max: number): { x: number; z: number } {
    const h = this.w.hero;
    const p = this.pt;
    for (let tries = 0; tries < 8; tries++) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(min, max);
      p.x = h.x + Math.sin(a) * d;
      p.z = h.z + Math.cos(a) * d;
      const fence = ARENA_RADIUS - 1;
      const pd = Math.hypot(p.x, p.z);
      if (pd > fence) {
        if (tries < 7) continue;
        p.x *= fence / pd;
        p.z *= fence / pd;
      }
      if (!this.blocked(p.x, p.z)) return p;
    }
    return p;
  }

  private blocked(x: number, z: number): boolean {
    for (const o of YARD_OBSTACLES) {
      if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + 0.8) ** 2) return true;
    }
    return false;
  }

  spawnAt(kind: number, x: number, z: number): number {
    const h = this.w.hero;
    return this.w.en.spawn(
      kind,
      x,
      z,
      this.hpScale(),
      this.dmgScale(),
      Math.atan2(h.x - x, h.z - z),
    );
  }

  /** Veiled Helm: the elite about to rise, where, and the warning shape on the ground. */
  private warnKind = -1;
  private warnT = 0;
  private warnTel: Telegraph | null = null;

  /**
   * An elite rises near the hero. With the Veiled Helm you see where three seconds before it
   * does (a `rise` telegraph); without it, it rises at once.
   */
  private raiseElite(kind: number): void {
    const w = this.w;
    const p = this.ringPoint(9, 12);
    if (!w.flags.veiledHelm || this.warnKind >= 0) {
      this.spawnElite(kind, p.x, p.z);
      return;
    }
    this.warnKind = kind;
    this.warnT = 0;
    const tel = w.addTelegraph(0, 'rise', p.x, p.z, 0);
    tel.r = KIND_STATS[kind]!.r + 0.6;
    this.warnTel = tel;
  }

  private stepWarning(dt: number): void {
    const tel = this.warnTel;
    if (!tel) return;
    this.warnT += dt;
    tel.t = Math.min(1, this.warnT / HELM_WARN);
    if (this.warnT < HELM_WARN) return;
    const kind = this.warnKind;
    const x = tel.x;
    const z = tel.z;
    this.w.removeTelegraph(tel);
    this.warnTel = null;
    this.warnKind = -1;
    this.spawnElite(kind, x, z);
  }

  private spawnElite(kind: number, x: number, z: number): number {
    const w = this.w;
    const p = this.pt;
    p.x = x;
    p.z = z;
    const i = this.spawnAt(kind, p.x, p.z);
    if (i < 0) return -1;
    if (kind === K_BELL_EATER) {
      // The Bell-Eater grows with each tier you stay; its life does not ramp like the crowd's.
      const hp = KIND_STATS[K_BELL_EATER]!.hp * (1 + NIGHT.hpTier * w.tier);
      w.en.hpMax[i] = hp;
      w.en.hp[i] = hp;
      w.bossHide = hp * BOSS_HIDE.perSecond * BOSS_HIDE.burst;
    }
    const id = w.en.view.id[i]!;
    this.elites.track(id);
    w.emit({
      type: 'elite-rise',
      enemyId: id,
      kind: kind === K_BELL_EATER ? 'bell-eater' : 'grave-knight',
      x: p.x,
      z: p.z,
    });
    if (kind === K_BELL_EATER) {
      w.bossId = id;
      w.bossPhase = 1;
      w.emit({ type: 'boss', phase: 'rise' });
    }
    return i;
  }

  /** Open graves: the dead keep rising from them until you stand on them long enough. */
  private stepOpenGraves(dt: number): void {
    const w = this.w;
    if (w.time >= this.nextOpen) {
      this.nextOpen = w.time + NIGHT.openEvery;
      if (w.ground.count('open-grave') < NIGHT.openMax) {
        const p = this.ringPoint(7, 12);
        const g = w.ground.add('open-grave', p.x, p.z, NIGHT.openRadius, 1, null, null);
        g.life = 1;
        this.seal.set(g.id, 0);
        this.rise.set(g.id, 1);
      }
    }
    const live = w.ground.live;
    const h = w.hero;
    for (let gi = live.length - 1; gi >= 0; gi--) {
      const g = live[gi]!;
      if (g.kind !== 'open-grave') continue;
      const on = Math.hypot(h.x - g.x, h.z - g.z) <= NIGHT.openSealRadius;
      let s = this.seal.get(g.id) ?? 0;
      s = on ? s + dt : Math.max(0, s - dt * 0.5);
      this.seal.set(g.id, s);
      // ttl / life shows how much of the grave is still open (1 open .. 0 sealed).
      g.ttl = Math.max(0, 1 - s / NIGHT.openSeal);
      if (s >= NIGHT.openSeal) {
        w.emit({ type: 'grave-sealed', x: g.x, z: g.z });
        this.seal.delete(g.id);
        this.rise.delete(g.id);
        w.ground.removeAt(gi);
        // Sealing pays: a handful of shards.
        for (let k = 0; k < 4; k++) w.shards.add(g.x + (k - 1.5) * 0.4, g.z + 0.3, 2);
        continue;
      }
      let r = (this.rise.get(g.id) ?? 0) - dt;
      if (r <= 0) {
        r += NIGHT.openRise;
        const a = this.rng.range(0, Math.PI * 2);
        this.spawnAt(this.pickKind(), g.x + Math.sin(a) * 0.6, g.z + Math.cos(a) * 0.6);
      }
      this.rise.set(g.id, r);
    }
  }

  /** Elites alive right now (for the HUD plate and the bot). */
  eliteAlive(): boolean {
    const w = this.w;
    const v = w.en.view;
    for (let i = 0; i < v.count; i++) {
      if (w.en.flags[i]! & F_ELITE && v.phase[i] !== PHASE_DYING) return true;
    }
    return false;
  }
}
