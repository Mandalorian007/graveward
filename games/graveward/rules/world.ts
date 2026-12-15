/**
 * The world every system steps: the dead, the hero, the ground, actors, shards, events and the
 * few shared operations (hit, kill, pin, chain, hurt). Systems are plain functions over a World.
 */
import { CLASSES, type ClassData } from '../content/classes';
import { GEAR } from '../content/gear';
import { RITES } from '../content/rites';
import { CHAINS, type ChainId } from '../content/skills';
import { ENEMY_CAP, Enemies, F_BOSS, F_ELITE, Grid, KIND_STATS, PHASE_DYING } from './enemies';
import { ActorPool, type Ground, GroundPool } from './pools';
import type { Random } from './rng';
import { Tally } from './tally';
import type {
  BuildState,
  EnemyKind,
  HeroView,
  HurtAttack,
  Modifiers,
  RunEvent,
  ShardView,
  Shrine,
  ShrineFx,
  SkillId,
  StateId,
  Telegraph,
  Trait,
} from './types';
import { ENEMY_KINDS, STATE_BIT } from './types';
import { type Footprint, REFERENCE_FOOTPRINT } from './view';
import { ARENA_RADIUS } from './yard';

/** The marks the Rite of the Bound Dead reads: Pinned, Named or in candlelight. */
const MARKED = STATE_BIT.pinned | STATE_BIT.named | STATE_BIT.candlelight;

type EventOf<T extends RunEvent['type']> = Extract<RunEvent, { type: T }>;

/**
 * Pools for the events the sim emits by the hundred (hits, kills, states, shards, casts). Two
 * generations: events handed out by one `drainEvents` stay untouched until the next one.
 */
class EventPool<E> {
  private readonly gen: [E[], E[]] = [[], []];
  private n = 0;
  private g = 0;
  constructor(private readonly make: () => E) {}
  take(): E {
    const list = this.gen[this.g]!;
    let e = list[this.n];
    if (!e) {
      e = this.make();
      list.push(e);
    }
    this.n++;
    return e;
  }
  flip(): void {
    this.g = 1 - this.g;
    this.n = 0;
  }
}

/** Fresh graves open at once. Past this the oldest closes, so the floor stays readable. */
export const GRAVE_CAP = 14;

/**
 * Pinned is a hold, not a wall: the longest anything stays pinned at a stretch, and how long it
 * then walks free before it can be pinned again. Without this a ring of the pinned dead shuts
 * the rest of the night out and the middle of the yard is safe for good.
 */
export const PIN = { most: 3.5, rest: 2 } as const;

/** A hit meant to kill outright lands on an elite or the Bell-Eater as at most this much. */
export const HEAVY_BLOW = 250;

/**
 * The Bell-Eater's hide. However hard the build hits, the bell can lose only this share of its
 * full life each second, with a little saved up (`burst` seconds' worth) so one great blow still
 * lands whole. It sets the shortest fight there can be: about (1 - burst × perSecond) / perSecond
 * seconds.
 */
export const BOSS_HIDE = {
  perSecond: 0.035,
  burst: 1.5,
} as const;

/** Skill index order for compact per-enemy bookkeeping (`pinBy`, `lastBy`). */
export const SKILL_ORDER: readonly SkillId[] = [
  'gravediggers-arc',
  'coffin-nails',
  'hearse-wheel',
  'vigil-candles',
  'passing-bell',
  'last-words',
  'pallbearers',
  'grasping-plot',
  'murder-of-ravens',
  'funeral-march',
  'ossuary-choir',
  'fence-line',
  'censer',
  'restless-hound',
  'carrion-verdict',
  'breaking-wheel',
  'unmarked-grave',
  'deathwatch',
];

export function skillIndex(id: SkillId): number {
  return SKILL_ORDER.indexOf(id);
}

// ------------------------------------------------------------------ hero ----

export const HERO = {
  /** Metres per second. */
  speed: 5,
  /** Time constants (seconds) to pick up speed and to stop: short, so the hero still turns on a coin. */
  accel: 0.05,
  decel: 0.04,
  life: 100,
  /** Body radius. */
  r: 0.5,
  /** Seconds of mercy after a hit (no more contact damage). */
  mercy: 0.9,
  /** Guard: reach, per-enemy reduction per Iron skill, and the cap per Iron skill and overall. */
  guardReach: 3.4,
  guardPerEnemy: 0.06,
  guardCapPerIron: 0.25,
  guardCapMax: 0.75,
  /**
   * Mending: life per second at the edge of death, falling in a straight line to nothing at full
   * life. A flat trickle paid back every scratch of the middle of the night, so a walking warden
   * sat at full life for eight minutes; this way hits add up and the last of your life comes
   * back fast. Steady harm settles you at a level you can read; a burst still kills.
   */
  mend: 8,
  /** The bend in mending: 1 is a straight line; above 1 it is slow near full life, quick near death. */
  mendCurve: 1.5,
  /** Mending waits this long after any hurt: a warden who stands in the crowd does not mend. */
  mendWait: 0.8,
  /**
   * No burst kills unseen: in any `burstWindow` seconds the hero loses at most `burstShare` of
   * their life, whatever lands. A blow past it takes only what is left of the share (none when it
   * is spent). So a fall from full life takes at least two windows, and from half at least one:
   * long enough to see it coming and step out. Measured (w12, plain player, seeds 1-30): before
   * it the worst 3 s took 65-90% of life, and a Lamplighter fell from half life in a median 3.4 s.
   */
  burstWindow: 3,
  burstShare: 0.5,
};

/** The burst ledger's bins: life lost per tenth of a second, enough of them to cover the window. */
const BURST_BIN = 0.1;
const BURST_BINS = Math.ceil(HERO.burstWindow / BURST_BIN) + 1;

export interface HeroState {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  hp: number;
  hpMax: number;
  /** Seconds since last hurt. */
  hurtT: number;
  /** Walking velocity (eases toward the stick; see `moveHero`). */
  vx: number;
  vz: number;
  /** Knockback velocity. */
  kx: number;
  kz: number;
  /** 0..cap damage reduction right now. */
  guard: number;
  /** Elites whose first hit the Veiled Helm already turned (ids). */
  veiled: Set<number>;
  /** Grave Shroud: seconds left under the earth (nothing can touch you), and until it is ready. */
  shroudT: number;
  shroudCd: number;
  /** Seconds left held fast by the grasping earth (the stick does nothing until it ends). */
  rootT: number;
  /** Warding Nail: seconds until it is ready again (0 ready). */
  nailCd: number;
}

// ---------------------------------------------------------------- shards ----

/** Room in the shard arrays (what fx sizes its batch to). The floor never holds this many. */
export const SHARD_CAP = 1200;

/**
 * Shards gather so the floor stays readable. Up to `loose` lie where they fell. Past that a new
 * shard joins the nearest one within a reach that grows by `reachPer` metres for every shard over
 * `loose`, and at `most` it joins the nearest one wherever it lies. A gathered shard is worth the
 * sum: no xp is ever lost.
 */
export const SHARD_GATHER = {
  loose: 16,
  most: 28,
  reach: 1.2,
  reachPer: 0.05,
} as const;

export class Shards {
  readonly xp = new Float32Array(SHARD_CAP);
  /** `xp` is each shard's worth (1 for a plain one; more once shards have gathered into it). */
  readonly view: ShardView = {
    count: 0,
    x: new Float32Array(SHARD_CAP),
    z: new Float32Array(SHARD_CAP),
    homing: new Uint8Array(SHARD_CAP),
    xp: this.xp,
    fade: new Float32Array(SHARD_CAP),
  };
  readonly vel = new Float32Array(SHARD_CAP);
  /** Seconds this shard has lain on the ground. */
  readonly age = new Float32Array(SHARD_CAP);

  add(x: number, z: number, xp: number): void {
    const v = this.view;
    const n = v.count;
    if (n >= SHARD_GATHER.loose) {
      // Crowded: fold the value into the nearest shard still lying on the ground.
      const full = n >= SHARD_GATHER.most || n >= SHARD_CAP;
      const reach = SHARD_GATHER.reach + (n - SHARD_GATHER.loose) * SHARD_GATHER.reachPer;
      let best = -1;
      let bd = full ? Number.POSITIVE_INFINITY : reach * reach;
      for (let i = 0; i < n; i++) {
        if (v.homing[i]) continue;
        const d = (v.x[i]! - x) ** 2 + (v.z[i]! - z) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      // (Every shard flying home at once: join any of them; it is about to be taken anyway.)
      if (best < 0 && full) best = n - 1;
      if (best >= 0) {
        this.xp[best]! += xp;
        return;
      }
    }
    const i = v.count++;
    v.x[i] = x;
    v.z[i] = z;
    v.homing[i] = 0;
    this.xp[i] = xp;
    this.vel[i] = 0;
    this.age[i] = 0;
    v.fade![i] = 0;
  }

  remove(i: number): void {
    const v = this.view;
    const last = --v.count;
    if (i === last) return;
    v.x[i] = v.x[last]!;
    v.z[i] = v.z[last]!;
    v.homing[i] = v.homing[last]!;
    this.xp[i] = this.xp[last]!;
    this.vel[i] = this.vel[last]!;
    this.age[i] = this.age[last]!;
    v.fade![i] = v.fade![last]!;
  }
}

// --------------------------------------------------------------- flags ----

/** Rule-breaking gear and rite flags, read from `Modifiers.flags` and the build's rites. */
export interface Flags {
  longSpade: boolean;
  nailersHammer: boolean;
  veiledHelm: boolean;
  epitaphMask: boolean;
  mourningPlate: boolean;
  graveShroud: boolean;
  pallbearersTread: boolean;
  restlessBoots: boolean;
  bellRingersRope: boolean;
  rosaryOfTeeth: boolean;
  sextonsFlail: boolean;
  headsmansAxe: boolean;
  deathwatchHelm: boolean;
  crownOfTapers: boolean;
  coffinLidPlate: boolean;
  tallowMail: boolean;
  lamplightersBoots: boolean;
  sextonsBoots: boolean;
  wardingNail: boolean;
  sextonsLedger: boolean;
  openGate: boolean;
  salt: boolean;
  mourning: boolean;
  quietHour: boolean;
  boundDead: boolean;
}

export function emptyFlags(): Flags {
  return {
    longSpade: false,
    nailersHammer: false,
    veiledHelm: false,
    epitaphMask: false,
    mourningPlate: false,
    graveShroud: false,
    pallbearersTread: false,
    restlessBoots: false,
    bellRingersRope: false,
    rosaryOfTeeth: false,
    sextonsFlail: false,
    headsmansAxe: false,
    deathwatchHelm: false,
    crownOfTapers: false,
    coffinLidPlate: false,
    tallowMail: false,
    lamplightersBoots: false,
    sextonsBoots: false,
    wardingNail: false,
    sextonsLedger: false,
    openGate: false,
    salt: false,
    mourning: false,
    quietHour: false,
    boundDead: false,
  };
}

/**
 * Reads the build's flags (C13 `Modifiers.flags`: a gear id, or `rite:<id>`) into `out` without
 * allocating. Called when the build changes, never per step. Salt's numbers are applied by
 * `computeModifiers`; its flag here is read only by the director (it raises more of the dead).
 */
export function readFlags(mods: Modifiers, out: Flags): Flags {
  const f = mods.flags;
  out.longSpade = f.includes(GEAR['long-spade'].flag);
  out.nailersHammer = f.includes(GEAR['nailers-hammer'].flag);
  out.veiledHelm = f.includes(GEAR['veiled-helm'].flag);
  out.epitaphMask = f.includes(GEAR['epitaph-mask'].flag);
  out.mourningPlate = f.includes(GEAR['mourning-plate'].flag);
  out.graveShroud = f.includes(GEAR['grave-shroud'].flag);
  out.pallbearersTread = f.includes(GEAR['pallbearers-tread'].flag);
  out.restlessBoots = f.includes(GEAR['restless-boots'].flag);
  out.bellRingersRope = f.includes(GEAR['bell-ringers-rope'].flag);
  out.rosaryOfTeeth = f.includes(GEAR['rosary-of-teeth'].flag);
  out.sextonsFlail = f.includes(GEAR['sextons-flail'].flag);
  out.headsmansAxe = f.includes(GEAR['headsmans-axe'].flag);
  out.deathwatchHelm = f.includes(GEAR['deathwatch-helm'].flag);
  out.crownOfTapers = f.includes(GEAR['crown-of-tapers'].flag);
  out.coffinLidPlate = f.includes(GEAR['coffin-lid-plate'].flag);
  out.tallowMail = f.includes(GEAR['tallow-mail'].flag);
  out.lamplightersBoots = f.includes(GEAR['lamplighters-boots'].flag);
  out.sextonsBoots = f.includes(GEAR['sextons-boots'].flag);
  out.wardingNail = f.includes(GEAR['warding-nail'].flag);
  out.sextonsLedger = f.includes(GEAR['sextons-ledger'].flag);
  out.openGate = f.includes(RITES['open-gate'].flag);
  out.salt = f.includes(RITES.salt.flag);
  out.mourning = f.includes(RITES.mourning.flag);
  out.quietHour = f.includes(RITES['quiet-hour'].flag);
  out.boundDead = f.includes(RITES['bound-dead'].flag);
  return out;
}

/** Numbers the gear and rite flags read, straight from content (the card text's numbers). */
const P = {
  shroudBelow: GEAR['grave-shroud'].params.below ?? 0.3,
  shroudDuration: GEAR['grave-shroud'].params.duration ?? 2,
  shroudEvery: GEAR['grave-shroud'].params.every ?? 60,
  rosaryHeal: GEAR['rosary-of-teeth'].params.heal ?? 1,
  rosaryPerSecond: GEAR['rosary-of-teeth'].params.perSecond ?? 5,
  maskShards: GEAR['epitaph-mask'].params.shards ?? 3,
  mourningDamage: RITES.mourning.params.damagePerElite ?? 0.1,
  mourningLife: RITES.mourning.params.lifePerElite ?? 0.1,
  boundMarked: RITES['bound-dead'].params.marked ?? 1.4,
  boundUnmarked: RITES['bound-dead'].params.unmarked ?? 0.85,
  boots: GEAR['restless-boots'].params,
  axeUnder: GEAR['headsmans-axe'].params.under ?? 0.34,
  crownLit: GEAR['crown-of-tapers'].params.lit ?? 0.7,
  lidMost: GEAR['coffin-lid-plate'].params.most ?? 12,
  tallowShare: GEAR['tallow-mail'].params.share ?? 0.5,
  tallowDark: GEAR['tallow-mail'].params.dark ?? 1.25,
  watchHarder: GEAR['deathwatch-helm'].params.harder ?? 1.25,
  nailSeconds: GEAR['warding-nail'].params.seconds ?? 3,
  nailReady: GEAR['warding-nail'].params.ready ?? 15,
} as const;

const CHAIN_INDEX: Record<ChainId, number> = Object.fromEntries(
  CHAINS.map((c, i) => [c.id, i]),
) as Record<ChainId, number>;

// ----------------------------------------------------------------- world ----

export interface NamedDeath {
  x: number;
  z: number;
  hpMax: number;
}

/** Where one of the Pinned died this step (Nailed Shut bursts from there). */
export interface PinnedDeath {
  x: number;
  z: number;
  id: number;
}

export class World {
  time = 0;
  dt = 1 / 60;
  readonly en = new Enemies();
  readonly grid = new Grid();
  /**
   * How far the fence stands from the middle of the yard. The rules read the yard's size from
   * here and nowhere else, so a test (or a larger map) can change it.
   */
  yardRadius: number = ARENA_RADIUS;
  /**
   * What the player's window shows (`rules/view.ts`): the reference 16:9 screen until the scene
   * says otherwise (`Run.setView`). The director raises the dead just past its edge.
   */
  frame: Footprint = REFERENCE_FOOTPRINT;
  readonly ground = new GroundPool();
  readonly actors = new ActorPool();
  readonly shards = new Shards();
  readonly shrines: Shrine[] = [];
  readonly telegraphs: Telegraph[] = [];
  readonly shrineFx: ShrineFx[] = [];
  readonly events: RunEvent[] = [];
  /** The night's numbers for the end-of-night report (counters only; see `tally.ts`). */
  readonly tally = new Tally();
  /** Scratch index buffers for grid queries (one per nesting level). */
  readonly q0 = new Int32Array(ENEMY_CAP);
  readonly q1 = new Int32Array(ENEMY_CAP);
  readonly q2 = new Int32Array(ENEMY_CAP);
  readonly hero: HeroState;
  readonly heroView: HeroView;
  mods: Modifiers;
  flags: Flags;
  kills = 0;
  xp = 0;
  /** Mourning Plate: you were hit this step (run.ts lights a candle at your feet). */
  plateHit = false;
  /** Elites killed under the Rite of Mourning: each one makes you stronger. */
  mourningStacks = 0;
  /** Elites killed tonight, the Bell-Eater not counted (`RunResult.elitesSlain`). */
  elitesSlain = 0;
  /** Set when something changed the hero's full life (run.ts applies it once per step). */
  lifeDirty = false;
  /** Multiplier on every cooldown this step: the build's, and Restless Boots' as you move. */
  cdMul = 1;
  /** Sexton's Ledger: where the Named died this step (x, z pairs; build/gear-effects.ts reads). */
  readonly ledgerAt = new Float32Array(8 * 2);
  ledgerCount = 0;
  /** Rosary of Teeth: heals left this second (refills at `perSecond`). */
  rosaryBudget = P.rosaryPerSecond;
  /** What last hurt the hero, for the plain line on the end screen. */
  lastHurtBy: EnemyKind = 'shambler';
  /** Life lost per tenth of a second over the last `HERO.burstWindow` (a ring), and its head. */
  private readonly burstLost = new Float32Array(BURST_BINS);
  private burstAt = -1;
  /** When a blow last landed that the burst cap took all of: mending waits on it too. */
  burstHeldAt = -1e9;
  lastHurtAttack: HurtAttack = 'touch';
  /** Reliquaries owed (elite kills) not yet turned into a pending choice. */
  reliquariesOwed = 0;
  /**
   * The daily night's rule (content/daily.ts), as numbers; 1 everywhere on a plain night.
   * Font heal multiplier (0: the fonts are dry), common dead's pace, reliquaries per knight, crowd.
   */
  readonly rule = { fontHeal: 1, deadSpeed: 1, reliquaries: 1, crowd: 1 };
  /** The boss: alive id or 0, and whether it has been beaten. */
  bossId = 0;
  /** Damage the Bell-Eater's hide will still let through right now (`BOSS_HIDE`). */
  bossHide = 0;
  /** Seconds since the hide last turned damage away (view `bossAbsorbT`). */
  bossAbsorbT = 99;
  /** The most the hide can have saved up (0 until the Bell-Eater has stood one step). */
  bossHideMax = 0;
  bossBeaten = false;
  bossPhase = 0;
  /** 0 the night; +1 at each exit stayed past. */
  tier = 0;
  /** Hero's storm and pyre gifts. */
  stormT = 0;
  pyreT = 0;
  /** Seconds the hero has stood in candlelight with the dead close this night; in light now. */
  candleTime = 0;
  heroLit = false;
  /** Open graves the hero has sealed this night (Unmarked Grave is earned at three). */
  gravesSealed = 0;
  /** The Ossuarist's Gravekeeper: whether he stands on a fresh grave now, and the dead counted toward the next grave. */
  heroOnGrave = false;
  buried = 0;
  /** Named deaths this step, for Last Words' Oath. */
  readonly namedDeaths: NamedDeath[] = [];
  namedDeathCount = 0;
  /** The Pinned that died this step, for Nailed Shut. */
  readonly pinnedDeaths: PinnedDeath[] = [];
  pinnedDeathCount = 0;
  /** Where the dead died on a plot this step, for Potter's Field (x, z pairs). */
  readonly deaths = new Float32Array(64 * 2);
  deathCount = 0;
  /** Chain ids in the order first seen. */
  readonly chainsSeen: string[] = [];
  private readonly chainFired = new Uint8Array(CHAINS.length);
  /** Last time each chain fired (to keep the flash honest but not a strobe). */
  private readonly chainLast = new Float64Array(CHAINS.length).fill(-1);
  /** When the Headsman's Axe was last heard (its `gear` events are folded, as chains are). */
  private axeLast = -1;
  /** How many times each chain fired this night (every firing, flashes or not). */
  readonly chainCount = new Uint32Array(CHAINS.length);
  /** Candle-school casts this step, for the Ossuary Choir to echo (pooled). */
  readonly candleCasts: { skill: SkillId; x: number; z: number; yaw: number }[] = [];
  candleCastCount = 0;
  private nextUid = 1;
  private readonly hitEvents = new EventPool<EventOf<'hit'>>(() => ({
    type: 'hit',
    enemyId: 0,
    x: 0,
    z: 0,
    amount: 0,
    crit: false,
    skill: null,
  }));
  private readonly killEvents = new EventPool<EventOf<'kill'>>(() => ({
    type: 'kill',
    enemyId: 0,
    kind: 'shambler',
    x: 0,
    z: 0,
  }));
  private readonly stateEvents = new EventPool<EventOf<'state'>>(() => ({
    type: 'state',
    state: 'grave',
    enemyId: null,
    x: 0,
    z: 0,
  }));
  private readonly shardEvents = new EventPool<EventOf<'shard'>>(() => ({
    type: 'shard',
    xp: 0,
    mend: 0,
  }));
  private readonly castEvents = new EventPool<EventOf<'cast'>>(() => ({
    type: 'cast',
    skill: 'gravediggers-arc',
    x: 0,
    z: 0,
    yaw: 0,
  }));

  /** The class walking this night: its life, pace and lantern (content/classes.ts). */
  readonly cls: ClassData;

  constructor(
    readonly build: BuildState,
    mods: Modifiers,
    readonly rng: Random,
  ) {
    this.cls = CLASSES[build.classId] ?? CLASSES.warden;
    this.mods = mods;
    this.flags = readFlags(mods, emptyFlags());
    this.hero = {
      x: 0,
      z: 0,
      yaw: 0,
      moving: false,
      hp: this.cls.life * mods.maxLife,
      hpMax: this.cls.life * mods.maxLife,
      hurtT: 99,
      vx: 0,
      vz: 0,
      kx: 0,
      kz: 0,
      guard: 0,
      veiled: new Set(),
      shroudT: 0,
      shroudCd: 0,
      rootT: 0,
      nailCd: 0,
    };
    this.heroView = {
      x: 0,
      z: 0,
      yaw: 0,
      moving: false,
      hp: this.hero.hp,
      hpMax: this.hero.hpMax,
      guard01: 0,
      hurtT: 99,
      untouchableT: 0,
      gear: build.gear,
    };
    for (let i = 0; i < 8; i++) this.namedDeaths.push({ x: 0, z: 0, hpMax: 0 });
    for (let i = 0; i < 16; i++) this.pinnedDeaths.push({ x: 0, z: 0, id: 0 });
    for (let i = 0; i < 16; i++) {
      this.candleCasts.push({ skill: 'vigil-candles', x: 0, z: 0, yaw: 0 });
    }
  }

  /** A Candle skill cast at (x, z): the Ossuary Choir will repeat it. */
  noteCandleCast(skill: SkillId, x: number, z: number, yaw: number): void {
    if (this.candleCastCount >= this.candleCasts.length) return;
    const c = this.candleCasts[this.candleCastCount++]!;
    c.skill = skill;
    c.x = x;
    c.z = z;
    c.yaw = yaw;
  }

  /** The hero's full life right now: the build's, and the Rite of Mourning's share per elite. */
  fullLife(): number {
    // Whole numbers, so the HUD never shows more life than there is.
    return Math.round(
      this.cls.life * this.mods.maxLife * (1 + P.mourningLife * this.mourningStacks),
    );
  }

  /** Hands the events of the last steps to the scene; pooled ones are reused after the next call. */
  flipEvents(): void {
    this.hitEvents.flip();
    this.killEvents.flip();
    this.stateEvents.flip();
    this.shardEvents.flip();
    this.castEvents.flip();
  }

  cast(skill: SkillId, x: number, z: number, yaw: number): void {
    const e = this.castEvents.take();
    e.skill = skill;
    e.x = x;
    e.z = z;
    e.yaw = yaw;
    this.events.push(e);
  }

  state(state: StateId, enemyId: number | null, x: number, z: number): void {
    const e = this.stateEvents.take();
    e.state = state;
    e.enemyId = enemyId;
    e.x = x;
    e.z = z;
    this.events.push(e);
  }

  /** A shard was taken, worth `xp`, and gave back `mend` life (0 for none). */
  shard(xp: number, mend = 0): void {
    const e = this.shardEvents.take();
    e.xp = xp;
    e.mend = mend;
    this.events.push(e);
  }

  private readonly telFree: Telegraph[] = [];

  /** A warning shape for an attack being wound up (pooled; `removeTelegraph` returns it). */
  addTelegraph(
    enemyId: number,
    kind: Telegraph['kind'],
    x: number,
    z: number,
    yaw: number,
  ): Telegraph {
    const t: Telegraph = this.telFree.pop() ?? {
      id: 0,
      enemyId: 0,
      kind,
      x: 0,
      z: 0,
      yaw: 0,
      r: 0,
      arc: 0,
      len: 0,
      t: 0,
      grow: 0,
    };
    t.id = this.uid();
    t.enemyId = enemyId;
    t.kind = kind;
    t.x = x;
    t.z = z;
    t.yaw = yaw;
    t.r = 0;
    t.arc = 0;
    t.len = 0;
    t.t = 0;
    t.grow = 0;
    this.telegraphs.push(t);
    return t;
  }

  removeTelegraph(t: Telegraph): void {
    const list = this.telegraphs;
    const k = list.indexOf(t);
    if (k < 0) return;
    const last = list.pop()!;
    if (last !== t) list[k] = last;
    this.telFree.push(t);
  }

  /** A fresh id for actors and telegraphs (stable across steps while the thing lives). */
  uid(): number {
    return this.nextUid++;
  }

  emit(e: RunEvent): void {
    this.tally.event(e, this.time);
    this.events.push(e);
  }

  /**
   * Damage multiplier the build and the night give a skill with these traits: the keepsakes'
   * lift (the best one, for a skill with two traits), the Rite of Mourning's share per elite,
   * and the skill's endless ranks (`endlessMultiplier`, passed in).
   */
  power(traits: readonly Trait[], endless = 1): number {
    let m = 0;
    for (let k = 0; k < traits.length; k++) m = Math.max(m, this.mods.damage[traits[k]!]);
    if (m === 0) m = 1;
    return m * (1 + P.mourningDamage * this.mourningStacks) * endless;
  }

  /** The Ossuary Choir repeats a cast through this (run.ts wires it to the skill runtimes). */
  echoCast: ((skill: SkillId, x: number, z: number, yaw: number, strength: number) => void) | null =
    null;

  /** Honor Guard: the bearers will catch the next blow meant for the hero. */
  honorBlock = false;

  /** Multiplier on extra damage the Named take (Last Words sets it). */
  namedBonus = 0.25;

  /**
   * Deals damage to enemy i. Returns true if this hit killed it. Dying dead ignore hits.
   * `skill` is null for shrines.
   */
  hit(i: number, amount: number, skill: SkillId | null, crit = false): boolean {
    const v = this.en.view;
    if (v.phase[i] === PHASE_DYING) return false;
    let dmg = amount;
    if (v.states[i]! & STATE_BIT.named) dmg *= 1 + this.namedBonus;
    // Rite of the Bound Dead: the marked (Pinned, Named, in candlelight) break easily.
    if (this.flags.boundDead) dmg *= v.states[i]! & MARKED ? P.boundMarked : P.boundUnmarked;
    if (!(dmg > 0)) return false;
    if (this.en.flags[i]! & F_BOSS) {
      // The Bell-Eater's hide: only so much gets through each second (`BOSS_HIDE`).
      if (dmg > this.bossHide) {
        dmg = this.bossHide;
        this.bossAbsorbT = 0;
      }
      if (!(dmg > 0)) return false;
      this.bossHide -= dmg;
    }
    const hp = this.en.hp[i]! - dmg;
    this.en.hp[i] = hp;
    v.hp01[i] = Math.max(0, hp / this.en.hpMax[i]!);
    v.hitT[i] = 0;
    if (skill) this.en.lastBy[i] = skillIndex(skill) + 1;
    this.tally.dealt(skill ? this.en.lastBy[i]! : 0, dmg + Math.min(0, hp));
    const e = this.hitEvents.take();
    e.enemyId = v.id[i]!;
    e.x = v.x[i]!;
    e.z = v.z[i]!;
    e.amount = Math.round(dmg);
    e.crit = crit;
    e.skill = skill;
    this.events.push(e);
    if (hp <= 0) {
      this.kill(i);
      return true;
    }
    // Headsman's Axe: a blow that leaves one of the Pinned low enough finishes it (not elites).
    if (
      this.flags.headsmansAxe &&
      this.en.pinT[i]! > 0 &&
      !(this.en.flags[i]! & F_ELITE) &&
      v.hp01[i]! < P.axeUnder
    ) {
      // Heard once for a swing that takes several: repeats closer than 0.1 s are one event.
      if (this.time - this.axeLast >= 0.1) {
        this.axeLast = this.time;
        this.emit({ type: 'gear', gear: 'headsmans-axe', x: v.x[i]!, z: v.z[i]! });
      }
      this.kill(i);
      return true;
    }
    return false;
  }

  /**
   * A blow meant to kill outright (Death Knell, Six Feet Under, Here Lies' burst): the common
   * dead die; an elite or the Bell-Eater takes `amount`, at most `HEAVY_BLOW`, instead.
   * Returns true if it died.
   */
  execute(i: number, amount: number, skill: SkillId): boolean {
    if (this.en.flags[i]! & F_ELITE) return this.hit(i, Math.min(amount, HEAVY_BLOW), skill, true);
    return this.hit(i, Math.max(amount, this.en.hp[i]! + 1), skill, true);
  }

  /** Kills enemy i: dying phase, a shard, a grave if the Arc did it, rewards for elites. */
  kill(i: number): void {
    const en = this.en;
    const v = en.view;
    if (v.phase[i] === PHASE_DYING) return;
    const kindIdx = v.kind[i]!;
    const kind: EnemyKind = ENEMY_KINDS[kindIdx]!;
    const x = v.x[i]!;
    const z = v.z[i]!;
    const named = (v.states[i]! & STATE_BIT.named) !== 0;
    if (named && this.namedDeathCount < this.namedDeaths.length) {
      const d = this.namedDeaths[this.namedDeathCount++]!;
      d.x = x;
      d.z = z;
      d.hpMax = en.hpMax[i]!;
    }
    if (en.pinT[i]! > 0 && this.pinnedDeathCount < this.pinnedDeaths.length) {
      const d = this.pinnedDeaths[this.pinnedDeathCount++]!;
      d.x = x;
      d.z = z;
      d.id = v.id[i]!;
    }
    if (this.deathCount < 64) {
      this.deaths[this.deathCount * 2] = x;
      this.deaths[this.deathCount * 2 + 1] = z;
      this.deathCount++;
    }
    v.phase[i] = PHASE_DYING;
    v.phaseT[i] = 0;
    v.hp01[i] = 0;
    v.states[i] = 0;
    en.pinT[i] = 0;
    this.kills++;
    this.tally.kill(kindIdx, en.lastBy[i]!, (en.flags[i]! & F_ELITE) !== 0, this.time);
    const ke = this.killEvents.take();
    ke.enemyId = v.id[i]!;
    ke.kind = kind;
    ke.x = x;
    ke.z = z;
    this.events.push(ke);
    const stats = KIND_STATS[kindIdx]!;
    // Open Gate's "twice the shards" comes from twice the dead (director.ts).
    const xp = stats.xp;
    // Sexton's Ledger: the Named drop no shard of their own.
    if (xp > 0 && !(named && this.flags.sextonsLedger)) this.shards.add(x, z, xp);
    // Epitaph Mask: every Named enemy drops three extra shards.
    if (named && this.flags.epitaphMask) {
      for (let k = 0; k < P.maskShards; k++) this.shards.add(x + (k - 1) * 0.35, z - 0.3, 1);
    }
    const by = en.lastBy[i]! - 1;
    let dug = false;
    if (by === 0 /* gravediggers-arc */) {
      this.addGrave(x, z);
      dug = true;
    }
    // Sexton's Ledger: the Named leave a fresh grave and a lit candle where they die.
    if (named && this.flags.sextonsLedger) {
      if (by !== 0) this.addGrave(x, z);
      dug = true;
      if (this.ledgerCount < 8) {
        this.ledgerAt[this.ledgerCount * 2] = x;
        this.ledgerAt[this.ledgerCount * 2 + 1] = z;
        this.ledgerCount++;
      }
    }
    // The Ossuarist's Gravekeeper: every so many of the dead to fall inside his ring are buried.
    const keeper = this.cls.gravekeeper;
    if (keeper && (x - this.hero.x) ** 2 + (z - this.hero.z) ** 2 <= keeper.reach * keeper.reach) {
      this.buried++;
      if (this.buried >= keeper.every) {
        this.buried = 0;
        if (!dug) this.addGrave(x, z, null).keeper = true;
      }
    }
    if (en.flags[i]! & F_ELITE) {
      if (this.flags.mourning) {
        this.mourningStacks++;
        this.lifeDirty = true;
      }
      if (en.flags[i]! & F_BOSS) {
        this.bossBeaten = true;
        this.bossId = 0;
        this.emit({ type: 'boss', phase: 'dead' });
      } else {
        this.reliquariesOwed += this.rule.reliquaries;
        this.elitesSlain++;
      }
    }
  }

  /**
   * Graves: where the Arc buries the dead. Capped at `GRAVE_CAP`; the oldest goes first, whoever
   * dug it. `owner` is the skill that dug it (null: no skill, the Grave Shroud); it is credited
   * with the chains the grave starts in the end-of-night report.
   */
  graveTtl = 9;
  addGrave(x: number, z: number, owner: SkillId | null = 'gravediggers-arc'): Ground {
    if (this.ground.count('grave') >= GRAVE_CAP) {
      this.ground.removeOldest('grave');
    }
    const g = this.ground.add(
      'grave',
      x,
      z,
      0.9 * this.mods.groundRadius,
      this.graveTtl * this.mods.groundDuration,
      'grave',
      owner,
    );
    this.state('grave', null, x, z);
    return g;
  }

  /** Stuns enemy i for `dur` seconds (kind resistance applies): it neither walks nor strikes. */
  stun(i: number, dur: number): void {
    const d = dur * KIND_STATS[this.en.view.kind[i]!]!.pinMul;
    if (d > this.en.stunT[i]!) this.en.stunT[i] = d;
  }

  /** Pins enemy i for `dur` seconds (kind resistance applies). Emits `state` when it lands. */
  pin(i: number, dur: number, skill: SkillId): void {
    const en = this.en;
    const v = en.view;
    if (v.phase[i] === PHASE_DYING) return;
    // A pin does not hold for ever: one that has just broken free cannot be pinned again at
    // once, and nothing is held past `PIN.most` seconds at a stretch however often it is struck.
    if (en.pinRest[i]! > 0) return;
    const d = Math.min(dur * KIND_STATS[v.kind[i]!]!.pinMul, PIN.most - en.pinAge[i]!);
    if (d <= 0) return;
    const was = en.pinT[i]! > 0;
    if (d > en.pinT[i]!) en.pinT[i] = d;
    en.pinBy[i] = skillIndex(skill);
    if (!was) {
      v.states[i]! |= STATE_BIT.pinned;
      this.state('pinned', v.id[i]!, v.x[i]!, v.z[i]!);
    }
  }

  /** Breaks a pin (the Wheel shatters it). */
  unpin(i: number): void {
    if (this.en.pinT[i]! > 0) this.en.pinRest[i] = PIN.rest;
    this.en.pinT[i] = 0;
    this.en.pinAge[i] = 0;
    this.en.view.states[i]! &= ~STATE_BIT.pinned;
  }

  /** The skill that pinned enemy i. */
  pinner(i: number): SkillId {
    return SKILL_ORDER[this.en.pinBy[i]!] ?? 'coffin-nails';
  }

  /**
   * A chain fired: one skill cashed in a state another left. `first` is set the first time
   * each chain id fires this night. Repeats of one chain id closer than 0.12 s are folded into
   * one event so a slam over ten pinned dead flashes once. (x, z) is where the state was cashed
   * in; (sx, sz) is where the blow came from (the event's source end). `credit` is the skill
   * the report credits with leaving the state, when it is not the chain's own `from` (a grave
   * another skill dug; null: no skill). `keeper`: the state was a grave the Gravekeeper dug, and
   * the chain is his in the report (not any skill's).
   */
  chain(
    id: ChainId,
    from: SkillId,
    to: SkillId,
    x: number,
    z: number,
    sx: number,
    sz: number,
    credit: SkillId | null = from,
    keeper = false,
  ): void {
    const k = CHAIN_INDEX[id];
    this.chainCount[k]!++;
    this.tally.chain(keeper ? null : credit, to, this.time);
    if (keeper) this.tally.keeperChain();
    const first = this.chainFired[k] === 0;
    if (!first && this.time - this.chainLast[k]! < 0.12) return;
    if (first) {
      this.chainFired[k] = 1;
      this.chainsSeen.push(id);
    }
    this.chainLast[k] = this.time;
    // Rosary of Teeth: every chain that fires heals you, up to so many a second.
    if (this.flags.rosaryOfTeeth && this.rosaryBudget >= 1) {
      this.rosaryBudget -= 1;
      this.heal(P.rosaryHeal);
    }
    this.emit({
      type: 'chain',
      chainId: id,
      name: CHAINS[k]!.name,
      from,
      to,
      x,
      z,
      sx,
      sz,
      first,
    });
  }

  hasChained(id: ChainId): boolean {
    return this.chainFired[CHAIN_INDEX[id]] === 1;
  }

  /** Once per step: gear timers that run on the world's clock. */
  tick(dt: number): void {
    const h = this.hero;
    this.rosaryBudget = Math.min(P.rosaryPerSecond, this.rosaryBudget + P.rosaryPerSecond * dt);
    if (h.shroudT > 0) h.shroudT = Math.max(0, h.shroudT - dt);
    if (h.shroudCd > 0) h.shroudCd = Math.max(0, h.shroudCd - dt);
    if (h.nailCd > 0) h.nailCd = Math.max(0, h.nailCd - dt);
    let cd = this.mods.cooldown;
    // Crown of Tapers: faster while you stand in candlelight (as of the last ground pass).
    if (this.flags.crownOfTapers && this.heroLit) cd *= P.crownLit;
    if (this.flags.restlessBoots)
      cd *= h.moving ? (P.boots.moving ?? 0.8) : (P.boots.still ?? 1.25);
    this.cdMul = cd;
    if (this.bossId !== 0) {
      const b = this.en.find(this.bossId);
      if (b >= 0) {
        const perSecond = this.en.hpMax[b]! * BOSS_HIDE.perSecond;
        this.bossHideMax = perSecond * BOSS_HIDE.burst;
        this.bossHide = Math.min(this.bossHideMax, this.bossHide + perSecond * dt);
      }
    }
    if (this.bossAbsorbT < 99) this.bossAbsorbT += dt;
  }

  /**
   * The hero takes a hit from enemy `i` standing at (sx, sz). Guard applies. `knock` pushes the
   * hero away unless Pallbearer's Tread holds them. Returns the damage taken.
   */
  hurt(
    amount: number,
    sx: number,
    sz: number,
    knock: number,
    i: number,
    attack: HurtAttack,
    /** When no one of the dead dealt it (`i` < 0): whose blow to call it (an ENEMY_KINDS index). */
    kindIfNone = 0,
  ): number {
    const h = this.hero;
    if (h.hp <= 0) return 0;
    // Grave Shroud: under the earth nothing can touch you.
    if (h.shroudT > 0) return 0;
    const attackerId = i >= 0 ? this.en.view.id[i]! : 0;
    const elite = i >= 0 && (this.en.flags[i]! & F_ELITE) !== 0;
    if (elite && this.flags.veiledHelm && attackerId > 0 && !h.veiled.has(attackerId)) {
      // The Veiled Helm: the first hit from each elite misses.
      h.veiled.add(attackerId);
      this.emit({ type: 'ward', by: 'veiled-helm', x: sx, z: sz });
      return 0;
    }
    if (this.honorBlock) {
      this.honorBlock = false;
      this.emit({ type: 'ward', by: 'honor-guard', x: sx, z: sz });
      return 0;
    }
    if (this.flags.wardingNail && h.nailCd <= 0 && attackerId > 0) {
      // Warding Nail: the first to strike you is Pinned where it stands and its blow misses.
      h.nailCd = P.nailReady;
      this.en.pinRest[i] = 0;
      this.pin(i, P.nailSeconds, 'coffin-nails');
      this.emit({ type: 'ward', by: 'warding-nail', x: sx, z: sz });
      return 0;
    }
    let dmg = amount * (1 - h.guard);
    // Tallow Mail: the dead standing in candlelight hurt you half as much, the rest a quarter more.
    if (this.flags.tallowMail && i >= 0) {
      dmg *= this.en.view.states[i]! & STATE_BIT.candlelight ? P.tallowShare : P.tallowDark;
    }
    // Deathwatch Helm: the Named hit you a quarter harder.
    if (this.flags.deathwatchHelm && i >= 0 && this.en.view.states[i]! & STATE_BIT.named) {
      dmg *= P.watchHarder;
    }
    // Coffin-Lid Plate: no single blow takes more than so much.
    if (this.flags.coffinLidPlate && dmg > P.lidMost) dmg = P.lidMost;
    // No burst kills unseen (`HERO.burstShare`): what is left of this window's share, at most.
    dmg = this.burstRoom(dmg, h.hpMax);
    if (dmg <= 0) {
      // Held off, not missed: the hero does not mend while blows are still landing.
      this.burstHeldAt = this.time;
      return 0;
    }
    const kindIdx = i >= 0 ? this.en.view.kind[i]! : kindIfNone;
    this.tally.hurt(this.time, dmg, h.hp, kindIdx, attack, elite);
    h.hp = Math.max(0, h.hp - dmg);
    h.hurtT = 0;
    const by = ENEMY_KINDS[kindIdx]!;
    this.lastHurtBy = by;
    this.lastHurtAttack = attack;
    if (this.flags.graveShroud && h.shroudCd <= 0 && h.hp < h.hpMax * P.shroudBelow) {
      // Grave Shroud: you sink where you stand, even from a blow that would have killed you.
      h.hp = Math.max(h.hp, 1);
      h.shroudT = P.shroudDuration;
      h.shroudCd = P.shroudEvery;
      h.kx = 0;
      h.kz = 0;
      this.addGrave(h.x, h.z, null);
      knock = 0;
    }
    if (knock > 0 && !this.flags.pallbearersTread) {
      const dx = h.x - sx;
      const dz = h.z - sz;
      const d = Math.hypot(dx, dz) || 1;
      h.kx += (dx / d) * knock;
      h.kz += (dz / d) * knock;
    }
    if (this.flags.mourningPlate) this.plateHit = true;
    if (this.flags.deathwatchHelm && attackerId > 0 && this.en.alive(i)) {
      // Deathwatch Helm: whatever hurts you is Named until it dies.
      const v = this.en.view;
      if (!(v.states[i]! & STATE_BIT.named)) {
        v.states[i]! |= STATE_BIT.named;
        this.state('named', attackerId, v.x[i]!, v.z[i]!);
      }
    }
    this.emit({ type: 'hurt', amount: Math.round(dmg), by, attack, x: sx, z: sz });
    return dmg;
  }

  /**
   * How much of a blow of `dmg` may land now under the burst cap, and books it. Bins of a tenth of
   * a second; the ring is one bin longer than the window, so no 3 s span is ever undercounted.
   */
  private burstRoom(dmg: number, hpMax: number): number {
    const bins = this.burstLost;
    const now = Math.floor(this.time / BURST_BIN);
    if (this.burstAt < 0 || now - this.burstAt >= BURST_BINS) bins.fill(0);
    else for (let b = this.burstAt + 1; b <= now; b++) bins[b % BURST_BINS] = 0;
    this.burstAt = now;
    let lost = 0;
    for (let b = 0; b < BURST_BINS; b++) lost += bins[b]!;
    const room = HERO.burstShare * hpMax - lost;
    const got = dmg < room ? dmg : room > 0 ? room : 0;
    if (got > 0) bins[now % BURST_BINS]! += got;
    return got;
  }

  heal(amount: number): void {
    const h = this.hero;
    if (h.hp <= 0) return;
    h.hp = Math.min(h.hpMax, h.hp + amount);
  }

  /** Nearest live enemy to (x, z) within r, or -1. Elites count like anyone. */
  nearest(x: number, z: number, r: number): number {
    const n = this.grid.query(this.en, x, z, r, this.q2);
    const v = this.en.view;
    let best = -1;
    let bd = Number.POSITIVE_INFINITY;
    for (let k = 0; k < n; k++) {
      const i = this.q2[k]!;
      const dx = v.x[i]! - x;
      const dz = v.z[i]! - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** The live enemy with the most life within r of (x, z) that passes `skipMask`, or -1. */
  strongest(x: number, z: number, r: number, skipStates = 0): number {
    const n = this.grid.query(this.en, x, z, r, this.q2);
    const v = this.en.view;
    let best = -1;
    let bh = -1;
    for (let k = 0; k < n; k++) {
      const i = this.q2[k]!;
      if (v.states[i]! & skipStates) continue;
      const hp = this.en.hp[i]!;
      if (hp > bh) {
        bh = hp;
        best = i;
      }
    }
    return best;
  }

  /**
   * The point near (x, z) within r where the dead are thickest: the live enemy with the most
   * neighbours within 2.5 m (sampled). Returns its index or -1.
   */
  densest(x: number, z: number, r: number): number {
    const n = this.grid.query(this.en, x, z, r, this.q2);
    const v = this.en.view;
    let best = -1;
    let bc = -1;
    const step = n > 24 ? Math.ceil(n / 24) : 1;
    for (let k = 0; k < n; k += step) {
      const i = this.q2[k]!;
      const c = this.grid.query(this.en, v.x[i]!, v.z[i]!, 2.5, this.q1);
      if (c > bc) {
        bc = c;
        best = i;
      }
    }
    return best;
  }

  /** Live elites and the boss count for targeting by Procession and the pyre. */
  nearestElite(x: number, z: number, r: number): number {
    const v = this.en.view;
    let best = -1;
    let bd = r * r;
    for (let i = 0; i < v.count; i++) {
      if (!(this.en.flags[i]! & F_ELITE) || v.phase[i] === PHASE_DYING) continue;
      const dx = v.x[i]! - x;
      const dz = v.z[i]! - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
}
