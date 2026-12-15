/**
 * The director: who rises, where and when. The night climbs in steps, a minute at a time
 * (`content/night.ts`): each minute holds a number of the dead on the field, lets it fall for a
 * breath, then opens the next with a set piece (a pack from one side, a ring from every side).
 * The dead rise just past the edge of the screen (`rules/view.ts`), so they arrive from all
 * sides and the screen fills. The Grave Knight comes at 2:30 and then about every 90 s, open
 * graves keep the dead coming until you stand on them, and the Bell-Eater rises at 10:00.
 */

import { GEAR } from '../content/gear';
import { LATE_EVENTS, LATE_EVERY, LULL_SCREEN, NIGHT_EVENTS, NIGHT_STAGES } from '../content/night';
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
  PHASE_ACTIVE,
  PHASE_DYING,
  PHASE_RISING,
} from './enemies';
import { Hazards } from './hazards';
import { Lunges } from './lunge';
import { collide } from './motion';
import type { Random } from './rng';
import type { Telegraph } from './types';
import { ENEMY_KINDS } from './types';
import { VIEW } from './view';
import { BOSS_HIDE, type World } from './world';
import { ARENA_RADIUS, clampToYard, YARD_OBSTACLES, yardClearWalk } from './yard';

/** Open Gate: this many times the dead. Veiled Helm: seconds of warning before an elite rises. */
const OPEN_GATE_SPAWN = RITES['open-gate'].params.spawn ?? 2;
/** Rite of Salt: more of the dead, so the wider ground does not empty the screen. */
const SALT_CROWD = RITES.salt.params.crowd ?? 1;
const HELM_WARN = GEAR['veiled-helm'].params.warn ?? 3;

/** The practice yard. Mutable so the step-cost test can fill it to a crowd. */
export const PRACTICE = { crowd: 60 };

/** How tough the dead that rise `t` seconds into the night are, as a multiple of dusk. */
export function lifeAt(t: number): number {
  const last = NIGHT_STAGES.length - 1;
  const f = Math.max(0, Math.min(NIGHT_STAGES.length, t / 60));
  const i = Math.min(last, Math.floor(f));
  const from = NIGHT_STAGES[i]!.life;
  const to = i < last ? NIGHT_STAGES[i + 1]!.life : NIGHT.dawnLife;
  return from + (to - from) * (f - i);
}

export const NIGHT = {
  /** Dawn: the Bell-Eater rises. */
  dawn: 600,
  /**
   * The most of the dead the night will keep alive at once, whatever the minute, the rite or the
   * tier. The one number to turn if frames run short. A night without the Open Gate peaks at
   * about 400 (340 in the last minute, plus that minute's set piece); the Open Gate reaches it.
   */
  aliveCap: 480,
  /** A minute's length, the count the first minute climbs from, and the seconds each climb takes. */
  stage: 60,
  duskAlive: 14,
  stepIn: 8,
  /** In a lull (the end of a minute, and before an elite) the night wants this share. */
  lullShare: 0.45,
  eliteLull: 8,
  /** While the Bell-Eater stands the rest thin out. */
  bossShare: 0.4,
  /** The practice yard's dead are as tough as at this fraction of the night. */
  practiceAt: 0.6,
  /** Rises per second: at least, at most. */
  rateMin: 2,
  rateMax: 40,
  /** The on-screen floor is not held in the first seconds, while the first few climb out. */
  floorFrom: 12,
  /** A shortfall in sight is made up this many times as fast as one in the yard's count. */
  floorHaste: 4,
  /** A walking hero meets this share of the rises ahead, within this angle of the way they go. */
  aheadShare: 0.6,
  aheadArc: 1.5,
  /** Life climbs by the table in `content/night.ts` (`life`) to this at dawn, and per tier past it. */
  dawnLife: 17,
  /**
   * A pack (and a ring) is this much tougher again than the table by dawn, on a cube curve:
   * the harm of the late night comes in pieces you saw rise, with room to mend between.
   */
  heavy: 10,
  heavyRing: 3,
  /** Knights and the Bell-Eater: life ramps on this curve, gently to the middle, steeply to dawn. */
  eliteRamp: 13,
  eliteCurve: 3.6,
  hpTier: 0.6,
  /**
   * Damage climbs on a curve too: little by the middle of the night, most of it after 6:00.
   * 3.5 (was 1): the burst cap (`HERO.burstShare`) stops a late crowd killing in one breath, so
   * the late dead must press harder for the plain player's night to stay a fight (w12).
   */
  dmgRamp: 3.5,
  dmgCurve: 3,
  dmgTier: 0.25,
  /**
   * The first of the dead are frail: those that rise at dusk hit for this share, and the share
   * climbs to full by `softUntil` seconds (6:00). A new player who only stands and looks lives
   * past 0:30.
   */
  softStart: 0.3,
  softUntil: 360,
  /**
   * The clumsy floor: from `easeFrom` to `easeTo` seconds (1:30 to 6:00, after a stander has
   * already fallen) every blow of the dead is this much lighter at most, eased in and out over
   * `easeEdge` seconds, so a player still finding the keys reaches the seventh minute.
   */
  ease: 0.4,
  easeFrom: 90,
  easeTo: 360,
  easeEdge: 45,
  /** The common dead walk faster as the night goes: this much more by dawn. */
  speedRamp: 0.3,
  /** The dead rise this far past the edge of the screen (metres): out of sight, a step away. */
  edgeMin: 0.8,
  edgeMax: 3.2,
  /** When the floor of those in sight is short they rise this far nearer: just inside the rim. */
  rimDepth: 4.4,
  /**
   * The common dead left this far past the edge of the screen are not coming back on their own:
   * they sink and rise again at the edge. This many are looked at each step.
   */
  strayPast: 5,
  strayLook: 12,
  /** A pack rises in a wedge this wide (radians either side) and this deep (metres). */
  packSpread: 0.38,
  packDepth: 5,
  /** A ring rises in sight: this far inside the edge of the screen, and no farther than this. */
  ringInset: 1.0,
  ringMost: 9.5,
  /** Rings of more than this many stand two deep, the back row this far behind. */
  ringRow: 34,
  ringGap: 1.2,
  /** Grave Knights. */
  firstElite: 150,
  /** A night started part-way (practice yard): seconds before its first knight or open grave. */
  lateStart: 20,
  eliteEvery: 90,
  eliteJitter: 10,
  /** Seconds from a late knight's fall to the next one that was waiting on it. */
  eliteAfter: 14,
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
  private nextEvent = 0;
  private lateAt: number = NIGHT.dawn + LATE_EVERY;
  private lateIndex = 0;
  /** The camera's lead on the hero (it looks ahead of a walk), tracked so the edge is true. */
  private leadX = 0;
  private leadZ = 0;
  private lastX = 0;
  private lastZ = 0;
  private strayAt = 0;
  private nextElite: number = NIGHT.firstElite;
  /** Life of what a set piece raises, against the trickle: set while one rises. */
  private pieceLife = 1;
  /** A knight was due while the last still stood. */
  private held = false;
  private nextOpen: number = NIGHT.openFirst;
  private bossRisen = false;
  /** Seconds the hero has stood on each open grave (by ground id). */
  readonly lunges: Lunges;
  /** Thrown headstones and the grasping earth: harm that does not wait for the crowd. */
  readonly hazards: Hazards;
  private readonly seal = new Map<number, number>();
  private readonly rise = new Map<number, number>();

  constructor(
    private readonly w: World,
    private readonly rng: Random,
    private readonly practice: boolean,
  ) {
    this.elites = new Elites(w);
    this.lunges = new Lunges(w);
    this.hazards = new Hazards(w);
  }

  /**
   * Open the night part-way through (the practice yard) or with the first knight early (a daily
   * rule): the set pieces before `at` are passed over, the next knight comes `NIGHT.lateStart`
   * seconds after the start at the soonest, and the open graves keep their own clock from there.
   */
  startAt(at: number, firstKnight: number = NIGHT.firstElite): void {
    while (this.nextEvent < NIGHT_EVENTS.length && NIGHT_EVENTS[this.nextEvent]!.at < at) {
      this.nextEvent++;
    }
    this.nextElite = at > 0 ? Math.max(firstKnight, at + NIGHT.lateStart) : firstKnight;
    this.nextOpen = Math.max(NIGHT.openFirst, at + NIGHT.lateStart);
  }

  get bossHasRisen(): boolean {
    return this.bossRisen;
  }

  /**
   * How tough one of the dead that rises now is. The crowd follows the table; knights and the
   * Bell-Eater keep their own curve.
   */
  hpScale(kind = K_SHAMBLER): number {
    // The practice yard holds the dead at their 6:00 toughness, so states and chains show.
    const t = this.practice ? NIGHT.practiceAt * NIGHT.dawn : Math.min(NIGHT.dawn, this.w.time);
    const tier = 1 + NIGHT.hpTier * this.w.tier;
    if (kind > K_BRUTE) return (1 + NIGHT.eliteRamp * (t / NIGHT.dawn) ** NIGHT.eliteCurve) * tier;
    return lifeAt(t) * tier;
  }

  /** The night's damage ramp without the soft start: what a lunge hits with. */
  rampScale(): number {
    const t = Math.min(1, this.w.time / NIGHT.dawn);
    return (
      (1 + NIGHT.dmgRamp * t ** NIGHT.dmgCurve) * (1 + NIGHT.dmgTier * this.w.tier) * this.ease()
    );
  }

  /** 1 outside minutes 2 to 4; `1 - NIGHT.ease` inside, eased at both ends (`NIGHT.easeFrom`). */
  ease(): number {
    if (this.practice) return 1;
    const t = this.w.time;
    const e = NIGHT.easeEdge;
    const k = Math.min(
      1,
      Math.max(0, (t - NIGHT.easeFrom) / e),
      Math.max(0, (NIGHT.easeTo - t) / e),
    );
    return 1 - NIGHT.ease * k * k * (3 - 2 * k);
  }

  dmgScale(): number {
    // The practice yard holds the dead at their 6:00 toughness, so states and chains show.
    const t = this.practice ? NIGHT.practiceAt : Math.min(1, this.w.time / NIGHT.dawn);
    const soft = this.practice
      ? 1
      : NIGHT.softStart + (1 - NIGHT.softStart) * Math.min(1, this.w.time / NIGHT.softUntil) ** 2;
    return (
      (1 + NIGHT.dmgRamp * t ** NIGHT.dmgCurve) *
      (1 + NIGHT.dmgTier * this.w.tier) *
      soft *
      this.ease()
    );
  }

  /** True in the breath at the end of a minute and before an elite climbs out. */
  private inLull(): boolean {
    const t = this.w.time;
    const i = Math.min(NIGHT_STAGES.length - 1, Math.floor(t / NIGHT.stage));
    const toElite = this.nextElite - t;
    return (
      (t < NIGHT.dawn && NIGHT.stage - (t - i * NIGHT.stage) <= NIGHT_STAGES[i]!.lull) ||
      (toElite > 0 && toElite <= NIGHT.eliteLull)
    );
  }

  /** The floor: how many of the dead the night keeps where the player can see them. */
  screenFloor(): number {
    const w = this.w;
    const t = w.time;
    if (t < NIGHT.floorFrom) return 0;
    const last = NIGHT_STAGES.length - 1;
    const i = Math.min(last, Math.floor(t / NIGHT.stage));
    const into = t - i * NIGHT.stage;
    const to = NIGHT_STAGES[i]!.screen;
    const from = i > 0 ? NIGHT_STAGES[i - 1]!.screen : to;
    let n = from + (to - from) * Math.min(1, into / NIGHT.stepIn);
    if (this.inLull()) n *= LULL_SCREEN;
    if (w.flags.openGate) n *= OPEN_GATE_SPAWN;
    if (w.flags.salt) n *= SALT_CROWD;
    if (w.bossId !== 0) n *= NIGHT.bossShare;
    return n * w.rule.crowd;
  }

  /** How many wraiths may be lunging at once right now. */
  lungeAllowed(): number {
    if (this.practice) return 0;
    const i = Math.min(NIGHT_STAGES.length - 1, Math.floor(this.w.time / NIGHT.stage));
    return NIGHT_STAGES[i]!.lunge + (this.w.time > NIGHT.dawn ? this.w.tier : 0);
  }

  /** How many of the dead the night wants on the field right now. */
  target(): number {
    const w = this.w;
    const t = w.time;
    const last = NIGHT_STAGES.length - 1;
    const i = Math.min(last, Math.floor(t / NIGHT.stage));
    const stage = NIGHT_STAGES[i]!;
    const into = t - i * NIGHT.stage;
    const from = i > 0 ? NIGHT_STAGES[i - 1]!.alive : NIGHT.duskAlive;
    let n = from + (stage.alive - from) * Math.min(1, into / NIGHT.stepIn);
    if (t > NIGHT.dawn) n *= 1 + 0.15 * w.tier;
    // The breath: at the end of each minute, and before an elite climbs out.
    if (this.inLull()) n *= NIGHT.lullShare;
    // Open Gate: twice the dead, each with its one shard (so twice the shards).
    if (w.flags.openGate) n *= OPEN_GATE_SPAWN;
    if (w.flags.salt) n *= SALT_CROWD;
    if (w.bossId !== 0) n *= NIGHT.bossShare;
    n *= w.rule.crowd;
    return Math.min(NIGHT.aliveCap, ENEMY_CAP - 40, n);
  }

  step(dt: number): void {
    const w = this.w;
    this.trackLead(dt);
    if (this.practice) {
      // The practice yard: a steady crowd, no elites, no boss.
      this.fill(dt, PRACTICE.crowd);
      return;
    }
    this.stepEvents();
    this.fill(dt, this.target());
    this.gatherStrays();
    this.stepWarning(dt);
    // With the Veiled Helm the warning starts three seconds early, so the elite still rises on
    // time (the Bell-Eater at dawn exactly).
    const at = w.time + (w.flags.veiledHelm ? HELM_WARN : 0);
    // One knight at a time before dawn: a build that has not put the last one down is not sent a
    // second. The next waits until it falls, then comes after its usual breath.
    if (at >= this.nextElite && at < NIGHT.dawn && this.eliteAlive()) {
      this.held = true;
    } else if (this.held) {
      this.held = false;
      this.nextElite = at + NIGHT.eliteAfter;
    } else if (at >= this.nextElite && !(at >= NIGHT.dawn - 20 && !this.bossRisen)) {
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

  /** The camera looks ahead of a walking hero; the edge of the screen moves with it. */
  private trackLead(dt: number): void {
    const h = this.w.hero;
    if (dt > 0) {
      const k = 1 - Math.exp(-VIEW.leadEase * dt);
      this.leadX += (((h.x - this.lastX) / dt) * VIEW.lead - this.leadX) * k;
      this.leadZ += (((h.z - this.lastZ) / dt) * VIEW.lead - this.leadZ) * k;
    }
    this.lastX = h.x;
    this.lastZ = h.z;
  }

  /** The dead in sight, counted by the last `aliveNow`. */
  private seen = 0;

  private aliveNow(): number {
    const v = this.w.en.view;
    const cx = this.w.hero.x + this.leadX;
    const cz = this.w.hero.z + this.leadZ;
    const dist = this.w.bossId !== 0 ? VIEW.distBoss : VIEW.dist;
    let alive = 0;
    let seen = 0;
    for (let i = 0; i < v.count; i++) {
      if (v.phase[i] === PHASE_DYING) continue;
      alive++;
      if (this.w.frame.reach(v.x[i]! - cx, v.z[i]! - cz, dist) <= 1) seen++;
    }
    this.seen = seen;
    return alive;
  }

  /** The night's set pieces, on the clock; past dawn they come round again. */
  private stepEvents(): void {
    const w = this.w;
    while (this.nextEvent < NIGHT_EVENTS.length && w.time >= NIGHT_EVENTS[this.nextEvent]!.at) {
      const e = NIGHT_EVENTS[this.nextEvent++]!;
      this.setPiece(e.kind, ENEMY_KINDS.indexOf(e.who), e.count);
    }
    if (w.time < this.lateAt) return;
    this.lateAt = w.time + LATE_EVERY;
    // The Bell-Eater calls its own; nothing else is staged while it stands.
    if (w.bossId !== 0 || !this.bossRisen) return;
    const e = LATE_EVENTS[this.lateIndex++ % LATE_EVENTS.length]!;
    this.setPiece(e.kind, ENEMY_KINDS.indexOf(e.who), Math.round(e.count * (1 + 0.15 * w.tier)));
  }

  private setPiece(kind: 'ring' | 'pack', who: number, count: number): void {
    const w = this.w;
    let n = w.flags.openGate ? count * OPEN_GATE_SPAWN : count;
    n = Math.min(n, NIGHT.aliveCap - this.aliveNow());
    if (n <= 0) return;
    // A set piece is tougher than the trickle between: it is the thing you saw coming.
    const u = Math.min(1, w.time / NIGHT.dawn);
    this.pieceLife = 1 + (kind === 'ring' ? NIGHT.heavyRing : NIGHT.heavy) * u * u * u;
    if (kind === 'ring') this.raiseRing(who, n);
    else this.raisePack(who, n);
    this.pieceLife = 1;
  }

  /** A closed ring around the hero, in sight: they climb out together and walk in. */
  private raiseRing(who: number, count: number): void {
    const h = this.w.hero;
    const p = this.pt;
    const scale = this.viewScale();
    const a0 = this.rng.range(0, Math.PI * 2);
    const deep = count > NIGHT.ringRow;
    for (let k = 0; k < count; k++) {
      const a = a0 + (k / count) * Math.PI * 2;
      let d = Math.min(NIGHT.ringMost, this.w.frame.edgeDistance(a) * scale - NIGHT.ringInset);
      if (deep && k % 2 === 1) d += NIGHT.ringGap;
      d += this.rng.range(-0.25, 0.25);
      p.x = h.x + Math.sin(a) * d;
      p.z = h.z + Math.cos(a) * d;
      collide(p, KIND_STATS[who]!.r + 0.3, this.w.yardRadius - 0.5);
      this.spawnAt(who, p.x, p.z);
    }
  }

  /** A pack from one side: a wedge of them just past the edge of the screen. */
  private raisePack(who: number, count: number): void {
    const p = this.pt;
    const scale = this.viewScale();
    const cx = this.w.hero.x + this.leadX;
    const cz = this.w.hero.z + this.leadZ;
    // A side with ground to stand on: the first of a few that falls inside the fence.
    let a = this.rng.range(0, Math.PI * 2);
    for (let tries = 0; tries < 8; tries++) {
      const d = this.w.frame.edgeDistance(a) * scale + NIGHT.edgeMin;
      if (this.inYard(cx + Math.sin(a) * d, cz + Math.cos(a) * d, cx, cz)) break;
      a = this.rng.range(0, Math.PI * 2);
    }
    for (let k = 0; k < count; k++) {
      const ak = a + this.rng.range(-NIGHT.packSpread, NIGHT.packSpread);
      const d =
        this.w.frame.edgeDistance(ak) * scale +
        this.rng.range(NIGHT.edgeMin, NIGHT.edgeMin + NIGHT.packDepth);
      p.x = cx + Math.sin(ak) * d;
      p.z = cz + Math.cos(ak) * d;
      collide(p, KIND_STATS[who]!.r + 0.3, this.w.yardRadius - 0.5);
      this.spawnAt(who, p.x, p.z);
    }
  }

  /**
   * The common dead a walking hero has left far behind sink and rise again just past the edge
   * of the screen, so the yard's count stays where the player can see it. The marked (Pinned,
   * Named, in candlelight), the hurt, elites and the Bell-Eater are left where they stand.
   */
  private gatherStrays(): void {
    const w = this.w;
    const en = w.en;
    const v = en.view;
    const n = v.count;
    if (n === 0) return;
    const scale = this.viewScale();
    const cx = w.hero.x + this.leadX;
    const cz = w.hero.z + this.leadZ;
    for (let k = 0; k < NIGHT.strayLook; k++) {
      const i = this.strayAt++ % n;
      if (v.kind[i]! > K_BRUTE || v.phase[i] !== PHASE_ACTIVE) continue;
      if (v.states[i] !== 0 || v.hp01[i]! < 1) continue;
      const dx = v.x[i]! - cx;
      const dz = v.z[i]! - cz;
      const far = this.w.frame.edgeDistance(Math.atan2(dx, dz)) * scale + NIGHT.strayPast;
      if (dx * dx + dz * dz <= far * far) continue;
      const p = this.edgePoint();
      v.x[i] = p.x;
      v.z[i] = p.z;
      v.yaw[i] = Math.atan2(w.hero.x - p.x, w.hero.z - p.z);
      v.phase[i] = PHASE_RISING;
      v.phaseT[i] = 0;
    }
    if (this.strayAt >= n) this.strayAt %= n;
  }

  /** The screen's footprint grows when the camera pulls back for the Bell-Eater. */
  private viewScale(): number {
    return this.w.bossId !== 0 ? VIEW.distBoss / VIEW.dist : 1;
  }

  private fill(dt: number, target: number): void {
    const alive = this.aliveNow();
    // Two wants: the yard's count, and the floor of those in sight. The larger shortfall rules,
    // so a player who outruns or outkills the yard's count still has the dead around them.
    const floor = this.practice ? 0 : this.screenFloor();
    const missing = Math.min(
      NIGHT.aliveCap - alive,
      Math.max(target - alive, (floor - this.seen) * NIGHT.floorHaste),
    );
    if (missing <= 0) {
      this.budget = 0;
      return;
    }
    const rate = Math.min(NIGHT.rateMax, Math.max(NIGHT.rateMin, missing * 0.5));
    this.budget += rate * dt;
    // When it is the floor that is short they climb out in sight, at the rim of the screen,
    // as a ring does: the player sees them come up and they count at once.
    const inSight = floor - this.seen > target - alive;
    while (this.budget >= 1) {
      this.budget -= 1;
      const p = this.edgePoint(inSight ? -NIGHT.rimDepth : 0);
      this.spawnAt(this.pickKind(), p.x, p.z);
    }
  }

  private pickKind(): number {
    const t = this.practice ? NIGHT.practiceAt * NIGHT.dawn : this.w.time;
    const stage = NIGHT_STAGES[Math.min(NIGHT_STAGES.length - 1, Math.floor(t / NIGHT.stage))]!;
    const r = this.rng.next();
    if (r < stage.brute) return K_BRUTE;
    if (r < stage.brute + stage.wraith) return K_WRAITH;
    return K_SHAMBLER;
  }

  private readonly pt = { x: 0, z: 0 };

  /**
   * A point just past the edge of the screen, in any direction, inside the fence and clear of
   * the stones: the dead come from all sides, a step out of sight.
   */
  private edgePoint(shift = 0): { x: number; z: number } {
    const h = this.w.hero;
    const p = this.pt;
    const scale = this.viewScale();
    // The camera's lead says which way the hero walks: most rise ahead, where they will be met,
    // and not behind, where a running hero would never see them.
    const walking = this.leadX * this.leadX + this.leadZ * this.leadZ > 0.6;
    const heading = Math.atan2(this.leadX, this.leadZ);
    for (let tries = 0; tries < 8; tries++) {
      const a =
        walking && this.rng.next() < NIGHT.aheadShare
          ? heading + this.rng.range(-NIGHT.aheadArc, NIGHT.aheadArc)
          : this.rng.range(0, Math.PI * 2);
      const d =
        this.w.frame.edgeDistance(a) * scale + shift + this.rng.range(NIGHT.edgeMin, NIGHT.edgeMax);
      p.x = h.x + this.leadX + Math.sin(a) * d;
      p.z = h.z + this.leadZ + Math.cos(a) * d;
      // Ground with a straight walk to the hero: never behind the yard's edge.
      if (!this.inYard(p.x, p.z, h.x, h.z)) {
        if (tries < 7) continue;
        this.pullIn(p);
      }
      if (!this.blocked(p.x, p.z)) return p;
    }
    return p;
  }

  /** A point between `min` and `max` from the hero, inside the fence and clear of the stones. */
  private ringPoint(min: number, max: number): { x: number; z: number } {
    const h = this.w.hero;
    const p = this.pt;
    for (let tries = 0; tries < 8; tries++) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(min, max);
      p.x = h.x + Math.sin(a) * d;
      p.z = h.z + Math.cos(a) * d;
      if (!this.inYard(p.x, p.z, h.x, h.z)) {
        if (tries < 7) continue;
        this.pullIn(p);
      }
      if (!this.blocked(p.x, p.z)) return p;
    }
    return p;
  }

  /**
   * Ground the dead may rise on: inside the yard with a straight walk to (hx, hz). A world whose
   * fence was moved out past the map (`yardRadius`, tests only) is a plain disc of that size.
   */
  private inYard(x: number, z: number, hx: number, hz: number): boolean {
    const fence = this.w.yardRadius;
    if (fence > ARENA_RADIUS) return Math.hypot(x, z) < fence - 1;
    return yardClearWalk(x, z, hx, hz);
  }

  private pullIn(p: { x: number; z: number }): void {
    const fence = this.w.yardRadius;
    if (fence > ARENA_RADIUS) {
      const d = Math.hypot(p.x, p.z);
      if (d > fence - 1) {
        p.x *= (fence - 1) / d;
        p.z *= (fence - 1) / d;
      }
      return;
    }
    clampToYard(p, 1);
  }

  private blocked(x: number, z: number): boolean {
    for (const o of YARD_OBSTACLES) {
      if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + 0.8) ** 2) return true;
    }
    return false;
  }

  spawnAt(kind: number, x: number, z: number): number {
    const w = this.w;
    const h = w.hero;
    const i = w.en.spawn(
      kind,
      x,
      z,
      this.hpScale(kind) * this.pieceLife,
      this.dmgScale(),
      Math.atan2(h.x - x, h.z - z),
    );
    if (i >= 0 && kind <= K_BRUTE) w.en.speed[i]! *= this.speedScale();
    return i;
  }

  /** The common dead quicken through the night (not past dawn's pace, and not in practice). */
  speedScale(): number {
    if (this.practice) return 1;
    return (1 + NIGHT.speedRamp * Math.min(1, this.w.time / NIGHT.dawn)) * this.w.rule.deadSpeed;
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
        w.gravesSealed++;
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
