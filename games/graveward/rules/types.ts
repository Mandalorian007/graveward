/**
 * Graveward shared vocabulary (architecture.md contracts C1 to C7). Written by the PM at M0.
 *
 * Every workstream reads this file; only the PM changes it. Need a change? Put a Request in your
 * workstream log with the exact diff you want, and work around it until it is merged.
 *
 * Pure types: no imports, no runtime code except the small constant tables at the bottom.
 */

// ---------------------------------------------------------------- C1: ids ----

export type School = 'iron' | 'candle' | 'bone';

/** The nine skills in the first build (pitch "First build: locked scope"). */
export type SkillId =
  | 'gravediggers-arc'
  | 'coffin-nails'
  | 'hearse-wheel'
  | 'vigil-candles'
  | 'passing-bell'
  | 'last-words'
  | 'pallbearers'
  | 'grasping-plot'
  | 'murder-of-ravens'
  /** Wave 4: the three skills the pitch held for later (dealt like the nine). */
  | 'fence-line'
  | 'censer'
  | 'restless-hound'
  /** Union of Passing Bell + Pallbearers (both at rank 6). Takes one slot, frees the other. */
  | 'funeral-march'
  /** Vow: unlocked mid-night by taking two Bone skills to rank 6. */
  | 'ossuary-choir'
  /** Union of Last Words + Murder of Ravens (both at rank 6). */
  | 'carrion-verdict'
  /** Union of Coffin Nails + Hearse Wheel (both at rank 6). */
  | 'breaking-wheel'
  /** Vow: earned by sealing three open graves in one night. */
  | 'unmarked-grave'
  /** Vow: earned by a full minute inside candlelight. */
  | 'deathwatch';

/** The four chain states. Each owns one colour and one mark (STATE_COLOR); nothing else may use it. */
export type StateId = 'grave' | 'pinned' | 'candlelight' | 'named';

export type KeepsakeId = 'whetstone' | 'spare-nails' | 'tallow' | 'black-ribbon';

export type GearSlot = 'weapon' | 'helm' | 'armor' | 'boots' | 'relic';
/** Ten items, two per slot. Ids are owned by content/gear.ts (rules-build lane). */
export type GearId = string;

/** Rites: one pick at dusk, a second at midnight. */
export type RiteId = 'salt' | 'open-gate' | 'mourning' | 'quiet-hour' | 'bound-dead';

export type EnemyKind = 'shambler' | 'wraith' | 'brute' | 'grave-knight' | 'bell-eater';

/** Skill traits keepsakes and gear key off. */
export type Trait = 'swing' | 'thrown' | 'ground' | 'summon' | 'toll' | 'mark';

export type ClassId = 'warden' | 'lamplighter' | 'ossuarist';

// --------------------------------------------------------- C2: build state ----

export interface OwnedSkill {
  id: SkillId;
  /** 1..6. Rank 6 is the Oath. Past 6, `endless` counts small endless ranks. */
  rank: number;
  /** Set when rank 6 is taken: which ending. */
  oath: 'oath' | 'awakened' | null;
  endless: number;
}

export interface BuildState {
  classId: ClassId;
  /**
   * Six slots, plus the vow (Ossuary Choir) in a seventh slot of its own. The vow is always last.
   * Order is slot order on the HUD. Count the six with `skillSlotsUsed` (C13), never `.length`.
   */
  skills: OwnedSkill[];
  /** Four slots max, ranks 1..3. */
  keepsakes: { id: KeepsakeId; rank: number }[];
  gear: Partial<Record<GearSlot, GearId>>;
  rites: RiteId[];
  rerolls: number;
  banishes: number;
  /** Card ids banished this night: never offered again. */
  banished: string[];
  /**
   * Vows earned this night by deed (Unmarked Grave, Deathwatch), in the order earned. The run
   * writes it; the deal reads it. Ossuary Choir is earned from the build itself (`vowReady`).
   */
  vowsEarned?: SkillId[];
}

/**
 * Everything the build does to skills, folded into one block that skills read each cast.
 * rules-build computes it (`computeModifiers`); rules-core skills only read it.
 */
export interface Modifiers {
  /** Damage multiplier per trait (1 = none). */
  damage: Record<Trait, number>;
  /** Extra projectiles on `thrown` skills. */
  extraProjectiles: number;
  /** Multiplier on the lifetime of anything left on the ground. */
  groundDuration: number;
  /** Multiplier on the radius of ground effects. */
  groundRadius: number;
  /** Extra spirits/beasts per `summon` skill. */
  extraSummons: number;
  /** Multiplier on every cooldown (< 1 is faster). */
  cooldown: number;
  /** Shard pickup radius in metres. */
  pickupRadius: number;
  /** Hero max life and move speed multipliers. */
  maxLife: number;
  moveSpeed: number;
  /** Rite and gear flags skills and the director read. Free-form ids owned by rules-build. */
  flags: string[];
}

// ------------------------------------------------- C3: per-frame view (draw) ----

/** Struct-of-arrays crowd view. Indices 0..count-1 are live; `id` follows an enemy across swaps. */
export interface EnemyView {
  count: number;
  id: Uint32Array;
  kind: Uint8Array; // index into ENEMY_KINDS
  x: Float32Array;
  z: Float32Array;
  yaw: Float32Array;
  hp01: Float32Array;
  /** Bitmask of STATE_BIT. */
  states: Uint8Array;
  /** 0 rising, 1 active, 2 dying. */
  phase: Uint8Array;
  /** Seconds in the current phase. */
  phaseT: Float32Array;
  /** Seconds since last hit (hit flash). */
  hitT: Float32Array;
  /**
   * 0..1 through the wind-up of its own heavy blow (a Brute raising its fists to swing, or a
   * headstone to throw); 0 when it is not winding up. Absent in views that never wind up.
   */
  wind01?: Float32Array;
}

export type GroundKind = 'grave' | 'candle' | 'plot' | 'trench' | 'fire-wall' | 'open-grave';

export interface GroundEffect {
  id: number;
  kind: GroundKind;
  x: number;
  z: number;
  /** Radius (or half-length for fire-wall, with x2/z2 as the far end). */
  r: number;
  x2?: number;
  z2?: number;
  /** Seconds left and total, for fade. */
  ttl: number;
  life: number;
  /** The state this ground carries, if any (graves carry 'grave', candles 'candlelight'). */
  state: StateId | null;
}

/** A moving skill object the fx lane draws: wheel, coffin, raven, nail, bell ring, bearer... */
export interface SkillActor {
  id: number;
  skill: SkillId;
  /** Sub-kind within the skill, e.g. 'nail', 'coffin', 'bearer', 'raven', 'ring', 'swing'. */
  part: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0..1 progress through this actor's life or action, for animation. */
  t: number;
  /** Size scale (rank and modifiers already applied). */
  scale: number;
}

export interface HeroView {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  hp: number;
  hpMax: number;
  /** 0..1 Guard: damage reduction from enemies close by (Iron skills). Shown in the right orb. */
  guard01: number;
  /** Seconds since last hurt (flash). */
  hurtT: number;
  /** Seconds left of being untouchable (the Grave Shroud's time under the earth); 0 when not. */
  untouchableT: number;
  /**
   * True while the Lamplighter's lantern is mending her: she stands in candlelight, alive and
   * short of full life. Absent for a class with no lantern. (For the mend's sound.)
   */
  lanternMend?: boolean;
  /**
   * What he wears, by slot (the build's own gear record, changed in place when a piece is
   * taken). Art reads it to show each piece on his body. Absent in views that carry no build.
   */
  gear?: Readonly<Partial<Record<GearSlot, GearId>>>;
}

export interface ShardView {
  count: number;
  x: Float32Array;
  z: Float32Array;
  /** 1 while flying to the hero. */
  homing: Uint8Array;
  /** What each shard is worth. Late in the night shards gather, so one can hold many kills. */
  xp: Float32Array;
  /**
   * Rite of the Quiet Hour: how near each shard is to fading away (0 fresh .. 1 gone). Always 0
   * without the rite.
   */
  fade?: Float32Array;
}

export interface Shrine {
  id: number;
  kind: 'font' | 'pyre' | 'storm';
  x: number;
  z: number;
  /** 0..1 ready; 1 means usable. */
  ready01: number;
}

/**
 * An enemy attack being wound up: the truthful warning of where it will land. The shape never
 * moves once it is drawn, and it lands on whatever is still inside when `t` reaches 1.
 * - `cleave`: an arc of radius `r` and half-angle `arc` facing `yaw` (Grave Knight).
 * - `slam`: a circle of radius `r` at x, z (Bell-Eater).
 * - `charge`: a lane from x, z along `yaw`, `len` long and `r` half-wide (Bell-Eater).
 * - `toll`: a ring growing from x, z out to `r` (Bell-Eater); `t` runs the windup, then `grow`
 *   is the ring's current radius while it travels.
 * - `stone`: a thrown headstone lands in a circle of radius `r` at x, z (Brute). It was thrown
 *   from `len` metres back along `yaw` (the thrower's hand is at x - sin(yaw) len, z - cos(yaw)
 *   len). Once it has landed `t` stays 1 and `grow` counts the seconds it has lain there.
 * - `earth`: the yard itself grasps: a circle of radius `r` at x, z erupts when `t` reaches 1
 *   (no enemy: `enemyId` is 0). Then `grow` counts the seconds it has held.
 */
export interface Telegraph {
  id: number;
  enemyId: number;
  /**
   * `rise` marks where the dead climb out when `t` reaches 1: the Veiled Helm's elite, or one
   * mark of a surround's 2 s warning (D-031).
   */
  kind: 'cleave' | 'slam' | 'charge' | 'toll' | 'rise' | 'stone' | 'earth';
  x: number;
  z: number;
  yaw: number;
  r: number;
  arc: number;
  len: number;
  /** 0..1 through the windup; 1 means it lands now. */
  t: number;
  /**
   * For `toll`: the ring's current radius once it is travelling (0 while winding up). For
   * `stone` and `earth`: seconds since it landed (0 before).
   */
  grow: number;
}

/** A shrine's gift in progress: the pyre's beam, the storm's arcs. */
export interface ShrineFx {
  id: number;
  kind: 'beam' | 'arc';
  x: number;
  z: number;
  x2: number;
  z2: number;
  /** 0..1 through its life. */
  t: number;
}

export interface RunView {
  hero: HeroView;
  enemies: EnemyView;
  ground: readonly GroundEffect[];
  actors: readonly SkillActor[];
  shards: ShardView;
  shrines: readonly Shrine[];
  /**
   * The yard's bounding radius in metres: everything is within this of the origin. The yard is
   * not a circle; its edge is `yardDepth` / `clampToYard` in `rules/yard.ts`.
   */
  arenaRadius: number;
  /** Enemy attacks being wound up. Pooled objects: read them, do not keep them. */
  telegraphs: readonly Telegraph[];
  /** Shrine gifts in flight (the pyre's beam, the storm's arcs). Pooled, as above. */
  shrineFx: readonly ShrineFx[];
  /** The Bell-Eater's phase: 0 not here, 1 risen, 2 enraged (below half life). */
  bossPhase: number;
  /**
   * The Bell-Eater's hide (it can lose only so much life a second): how much of what the hide
   * lets through is left, 1 = all of it, 0 = spent, so hits are turned away until it recovers.
   * Absent or 1 when the Bell-Eater is not here.
   */
  bossHide01?: number;
  /**
   * Seconds since the hide last turned damage away (all of a hit, or the part over what was
   * left). Large when it never has. For the "your blow glanced off" flash; absent means never.
   */
  bossAbsorbT?: number;
  /** Seconds the hero has left of the storm shrine's arcs, and of the pyre's beam. */
  stormT: number;
  pyreT: number;
  /** The difficulty tier: 0 for the night, +1 at each exit you stay past. */
  tier: number;
}

// -------------------------------------------------------- C4: events (fx/audio/ui) ----

export type RunEvent =
  | { type: 'cast'; skill: SkillId; x: number; z: number; yaw: number }
  | {
      type: 'hit';
      enemyId: number;
      x: number;
      z: number;
      amount: number;
      crit: boolean;
      skill: SkillId | null;
    }
  | { type: 'kill'; enemyId: number; kind: EnemyKind; x: number; z: number }
  | { type: 'state'; state: StateId; enemyId: number | null; x: number; z: number }
  /**
   * A chain fired: `first` is true the first time this chain fires this night (UI names it).
   * `x, z` is where the state was cashed in (the marked enemy, the candle, the grave). `sx, sz`
   * is the other end, for the arc fx draws: where the blow came from (the wheel, the coffin's
   * landing, the centre of the toll, the hero for ravens, candles and the plot); for a slam in
   * candlelight, the candle that lit it.
   */
  | {
      type: 'chain';
      chainId: string;
      name: string;
      from: SkillId;
      to: SkillId;
      x: number;
      z: number;
      sx: number;
      sz: number;
      first: boolean;
    }
  /** The hero was hurt: `amount` after Guard, by what, and from where (for hurt numbers). */
  | { type: 'hurt'; amount: number; by: EnemyKind; attack: HurtAttack; x: number; z: number }
  /**
   * A shard was taken. `mend` (additive, w10) is the life it gave back (shards mend a badly hurt
   * hero, D-018): 0 or absent when it mended nothing, so the HUD, fx and audio can say why life rose.
   */
  | { type: 'shard'; xp: number; mend?: number }
  | { type: 'level'; level: number }
  | { type: 'elite-rise'; enemyId: number; kind: EnemyKind; x: number; z: number }
  | { type: 'shrine'; kind: Shrine['kind']; x: number; z: number }
  | { type: 'grave-sealed'; x: number; z: number }
  | { type: 'union'; skill: SkillId }
  | { type: 'vow'; skill: SkillId }
  /** A vow was earned (not yet taken): the HUD says so in one line. */
  | { type: 'vow-earned'; skill: SkillId }
  /** The Bell-Eater: it rises at dawn, enrages once below half life (`rage`), and dies. */
  | { type: 'boss'; phase: 'rise' | 'rage' | 'dead' }
  | { type: 'dawn' }
  | { type: 'death' }
  /**
   * A blow meant for the hero was turned and did nothing: by the Warding Nail (its striker is
   * Pinned), the Veiled Helm (an elite's first blow) or the pallbearers' Honor Guard. `x, z` is
   * the striker. Not sent for the Grave Shroud, whose time under the earth is in the view.
   */
  | { type: 'ward'; by: WardBy; x: number; z: number }
  /**
   * Gear did its work (additive, w8): the Headsman's Axe finished one of the Pinned (`x, z` is
   * where it fell; repeats closer than 0.1 s are folded into one), or Mourning Plate lit a
   * candle at the hero's feet (`x, z` is the hero).
   */
  | { type: 'gear'; gear: GearProc; x: number; z: number };

/** What turned a blow (`ward` event). */
export type WardBy = 'warding-nail' | 'veiled-helm' | 'honor-guard';

/** Gear whose work is heard (`gear` event). */
export type GearProc = 'headsmans-axe' | 'mourning-plate';

/**
 * How the dead hurt you: by touch, or by one of the telegraphed attacks. `stone` is a Brute's
 * thrown headstone; `earth` is the grasping earth (the yard, not one of the dead: its `by` is
 * the shambler, the buried dead whose hands come up).
 */
export type HurtAttack = 'touch' | 'cleave' | 'slam' | 'charge' | 'toll' | 'stone' | 'earth';

// ------------------------------------------------------- C5: HUD + choices ----

export interface SlotView {
  id: SkillId;
  rank: number;
  oath: OwnedSkill['oath'];
  /** Endless ranks taken past the top rank (0 when none). */
  endless: number;
  /** 0 ready .. 1 just cast. */
  cooldown01: number;
}

export interface RunHud {
  /** Seconds since dusk. Dawn (the Bell-Eater) is at `dawnAt`. */
  time: number;
  dawnAt: number;
  level: number;
  xp01: number;
  kills: number;
  /** Every chain that has fired so far tonight (what `RunResult.chainsFired` will say). */
  chainsFired: number;
  /** Practice yard with "can't die": blows that would have ended you so far (additive). */
  falls?: number;
  hp01: number;
  /** Life in whole numbers, for the orb's figure. */
  hp: number;
  hpMax: number;
  guard01: number;
  /** The six skill slots in order, then the vow if you have it (always last). */
  slots: SlotView[];
  keepsakes: BuildState['keepsakes'];
  gear: BuildState['gear'];
  rites: RiteId[];
  rerolls: number;
  banishes: number;
  /** True when a reroll would deal a different hand (C13 `canReroll`); grey the button if not. */
  canReroll: boolean;
  /**
   * The elite or boss for the name plate: the Bell-Eater while it stands, else the nearest elite.
   * `boss` is true only for the Bell-Eater.
   */
  boss: { name: string; hp01: number; enemyId: number; kind: EnemyKind; boss: boolean } | null;
}

/** One level-up card. Copy (title, body, leaves/uses lines) comes from content by id. */
export interface Card {
  /** Stable id: `skill:<id>`, `rank:<id>:<n>`, `oath:<id>:<oath|awakened>`, `keep:<id>`, `keep-rank:<id>:<n>`, `endless:<skill>`. */
  id: string;
  kind: 'skill' | 'rank' | 'oath' | 'keepsake' | 'keepsake-rank' | 'endless';
  skill?: SkillId;
  keepsake?: KeepsakeId;
  rank?: number;
  /** Skills you own that this card chains with: the UI lights those lines in gold. */
  chainsWith: SkillId[];
}

export type Pending =
  | { kind: 'level-up'; cards: Card[] }
  | { kind: 'reliquary'; items: GearId[]; union: SkillId | null }
  | { kind: 'rite'; rites: RiteId[] /** The second pick, at midnight. */; midnight?: boolean }
  | { kind: 'dawn'; nextExitAt: number | null }
  | { kind: 'ended'; result: RunResult };

export type Choice =
  | { kind: 'card'; cardId: string }
  | { kind: 'reroll' }
  | { kind: 'banish'; cardId: string }
  | { kind: 'gear'; gearId: GearId }
  | { kind: 'union' }
  | { kind: 'rite'; rite: RiteId }
  | { kind: 'leave' }
  | { kind: 'stay' };

export interface RunResult {
  won: boolean;
  time: number;
  level: number;
  kills: number;
  build: BuildState;
  chainsSeen: string[];
  /** How many times any chain fired tonight (every one, not the kinds: those are `chainsSeen`). */
  chainsFired: number;
  /** When dawn was (seconds): `time >= dawnAt` means you saw the Bell-Eater rise. */
  dawnAt: number;
  /** What killed you, when something did. `text` is a plain line, e.g. "A Grave Knight's cleave". */
  death?: {
    by: EnemyKind;
    attack: HurtAttack;
    text: string;
    /** How it happened: the last ten seconds, where, and how many of the dead stood round you. */
    detail?: DeathDetail;
  };
  /** Elites killed tonight (Grave Knights; not the Bell-Eater). For the Ossuary's remembrance. */
  elitesSlain?: number;
  /** The Bell-Eater fell tonight, whether or not you left at an exit afterwards. */
  bossSlain?: boolean;
  /** The night in numbers, for the end-of-night report (`rules/tally.ts`). */
  stats?: RunStats;
  /** What this night showed you, for the codex. Absent on results built outside the rules. */
  codex?: NightCodex;
  /** Practice yard with "can't die": how many times you would have fallen (additive, modes lane). */
  falls?: number;
}

/** One kind of blow the warden took in the last seconds of the night. */
export interface HurtSource {
  by: EnemyKind;
  attack: HurtAttack;
  /** The blow came from an elite or the Bell-Eater. */
  elite: boolean;
  /** Blows of this kind, and the life they took together (after Guard). */
  hits: number;
  amount: number;
}

/** How the warden died (additive, wave 4). Every number is the rules' own. */
export interface DeathDetail {
  /** The killing blow came from an elite or the Bell-Eater. */
  elite: boolean;
  /** Where the warden fell (world XZ), and how far out: 0 the middle of the yard, 1 the fence. */
  x: number;
  z: number;
  fence01: number;
  /** The dead standing within `nearReach` metres at the end, and how many were on screen. */
  near: number;
  nearReach: number;
  onScreen: number;
  /** The last fall: life when it began, and how many seconds it took to reach nothing. */
  lifeFrom: number;
  lifeMax: number;
  fallSeconds: number;
  /** Seconds looked back for `sources` (ten, or less in a shorter night). */
  lookback: number;
  /** What hurt you in those seconds, most life taken first. */
  sources: HurtSource[];
}

/** One skill's night. Skills that left the build (the halves of a union) keep their line. */
export interface SkillStat {
  id: SkillId;
  /** Life this skill took from the dead (what was left of them, never more). */
  damage: number;
  kills: number;
  /** Chains whose state this skill left, and chains this skill set off. */
  chainsStarted: number;
  chainsFinished: number;
}

/** A moment worth marking on the night's timeline. */
export type NightMarkKind =
  'level' | 'elite' | 'reliquary' | 'boss' | 'boss-dead' | 'stay' | 'death';

export interface NightMark {
  /** Seconds since dusk. */
  t: number;
  kind: NightMarkKind;
}

/**
 * The night sampled at a fixed cadence: sample `k` was taken at `(k + 1) * every` seconds. A
 * long night doubles `every` instead of growing (the samples stay under a fixed count).
 */
export interface NightTimeline {
  every: number;
  /** Life, 0..1 of full. */
  life: number[];
  /** The dead on screen. */
  dead: number[];
  /**
   * Seconds since dusk of the first sample's start, when the night opened late (a practice yard
   * started at 8:00). Absent means dusk. Additive, wave 4 modes.
   */
  from?: number;
}

/** The night in numbers (additive, wave 4). Built once when the night ends. */
export interface RunStats {
  /** One entry per skill that dealt damage, killed or chained; most damage first. */
  skills: SkillStat[];
  /** All life taken from the dead, and the part that came from no skill (shrines). */
  damage: number;
  damageOther: number;
  /** The dead put down, by kind (every kind is listed), and how many were elites. */
  killsByKind: Record<EnemyKind, number>;
  elitesKilled: number;
  /** Life the dead took from you (after Guard), all night. */
  damageTaken: number;
  /** What the shards you gathered were worth (one for each of the common dead). */
  shards: number;
  /**
   * Chains started from fresh graves the Ossuarist's Gravekeeper dug (additive, w8; absent on
   * older results: none). They are counted here and in no skill's `chainsStarted`.
   */
  keeperChains?: number;
  /** How often each kind of chain fired; only kinds that fired, most first. */
  chains: { id: string; count: number }[];
  /** The most chains set off within one second, and when (0 when none fired). */
  chainBurst: { count: number; t: number };
  /** The best `seconds` of the night: the most dead put down in one stretch, and when it began. */
  bestMoment: { kills: number; t: number; seconds: number };
  /** The most dead on screen at once (sampled), and when. */
  mostDead: { count: number; t: number };
  timeline: NightTimeline;
  /** In time order. Level-ups past the cap on marks are dropped, never the others. */
  marks: NightMark[];
}

/**
 * What one night showed the player, for the codex (the save keeps the totals). Everything here is
 * "seen", not "owned": a card dealt and passed over still counts as met.
 */
export interface NightCodex {
  /** Kinds of the dead that stood within sight of you tonight, in the order met. */
  met: EnemyKind[];
  /** How many of each kind you put down. */
  slain: Partial<Record<EnemyKind, number>>;
  /** Ids of every card dealt into a hand tonight (see `Card.id`), in the order first dealt. */
  cards: string[];
  /** Gear found in a reliquary tonight (taken or not). */
  gear: GearId[];
  /** The rites tonight offered. */
  rites: RiteId[];
  /** Unions a reliquary held out tonight (taken or not). */
  unions: SkillId[];
  /** How many times each chain fired tonight, by chain id (only those that fired). */
  chains: Record<string, number>;
}

// ------------------------------------------------------------ C6: the run API ----

export interface RunInput {
  /** Desired move direction in world XZ, length 0..1 (camera-relative mapping is the scene's job). */
  moveX: number;
  moveZ: number;
}

export interface RunOptions {
  seed: string | number;
  classId: ClassId;
  /** Practice yard: start with this build, no rewards. */
  practice?: Partial<BuildState>;
  /**
   * The rite sworn before the night (one of `ritesFor(seed)` in rules/run.ts). When given, the
   * night starts with it applied and no `rite` choice opens at 0:00.
   */
  rite?: RiteId;
  /**
   * What the Ossuary sends into the night (docs/design/ossuary.md). Leaving it out, or passing
   * an empty object, is the plain night exactly. Ignored in the practice yard.
   */
  unlocks?: RunUnlocks;
  /**
   * Which kind of night this is (additive, modes lane). `'night'` (the default) and `'daily'`
   * play as written; `'practice'` is set up by `yard`. The rules read `yard` and `rule`, not this.
   */
  mode?: RunMode;
  /**
   * The practice yard as the player set it up (additive, modes lane): a real night from
   * `startAt` with this build, no Ossuary, and optionally no death and no level-up cards. Unlike
   * `practice` (the tests' steady yard), the director plays the night's own table from `startAt`.
   */
  yard?: YardSetup;
  /** The daily night's special rule (content/daily.ts). Leaving it out is the plain night. */
  rule?: NightRuleId;
}

/** What kind of night: the plain one, the practice yard, or the daily night. */
export type RunMode = 'night' | 'practice' | 'daily';

/** One rule that bends a daily night (content/daily.ts holds the numbers and the copy). */
export type NightRuleId =
  'dry-fonts' | 'quick-dead' | 'two-reliquaries' | 'crowded' | 'early-knight';

/** The practice yard's setup (`RunOptions.yard`). */
export interface YardSetup {
  /** Skills (with ranks and Oaths), keepsakes, gear and rites to start with. */
  build: Pick<BuildState, 'skills' | 'keepsakes' | 'gear' | 'rites'>;
  /** Seconds into the night to start at (whole minutes from the setup screen), before dawn. */
  startAt: number;
  /** A blow that would end you leaves you standing at full life instead (counted in `falls`). */
  cantDie: boolean;
  /** Shards still level you up and deal cards. Off: the build stays as it was set. */
  cards: boolean;
}

/**
 * Progress kept between nights, as the night sees it. Every field is optional and is cleaned by
 * `cleanUnlocks` (rules/ossuary.ts): a value out of range is clamped, an unknown id is ignored.
 */
export interface RunUnlocks {
  /** Start with this skill instead of a random Iron one. Any dealt skill; not a union or vow. */
  startSkill?: SkillId;
  /** Start carrying this keepsake at rank 1. */
  startKeepsake?: KeepsakeId;
  /** Extra rerolls and banishes on top of the night's own. */
  rerolls?: number;
  banishes?: number;
  /** Extra full life, in points. */
  life?: number;
  /** Extra shard reach, in metres. */
  reach?: number;
  /** Levels already in hand at dusk: the night starts at level 1 + this, with the cards owed. */
  headStart?: number;
  /** A reliquary is owed at dusk. */
  casket?: boolean;
}

/**
 * The run. `rules/run.ts` exports `createRun(opts: RunOptions): Run` (rules-core lane).
 * While `pending` is non-null the run does not advance; the scene shows the choice and calls
 * `choose`.
 */
/**
 * The shape of the player's window, for the rules' idea of what is on screen (additive, w8).
 * `aspect` is width / height; `pull` is how many times further back than its usual distance the
 * night camera stands for that shape (scenes/framing.ts `framePull`, at least 1). The default,
 * when a scene never says, is the reference 16:9 screen: `{ aspect: 16 / 9, pull: 1 }`.
 */
export interface ViewShape {
  aspect: number;
  pull: number;
}

export interface Run {
  readonly view: RunView;
  readonly build: BuildState;
  readonly pending: Pending | null;
  hud(): RunHud;
  /** Fixed step (the scene calls it at 1/60 s). */
  step(input: RunInput, dt: number): void;
  /** Moves queued events into `out` (cleared first), returns the count. No allocation per call. */
  drainEvents(out: RunEvent[]): number;
  choose(choice: Choice): void;
  /**
   * The night as it stands, as a result (not a win): for a night the player gives up. Optional
   * so a stand-in run need not have it; `createRun`'s run always does.
   */
  result?(): RunResult;
  /**
   * The window's shape (additive, w8). The director raises the dead just past the edge of this
   * window, not the reference one, so an upright phone does not see them climb out at its top and
   * bottom. Pure: the night is the same for the same steps and the same calls. Never called, the
   * night is exactly what it was. A bad shape (not finite, aspect <= 0, pull < 1) means the default,
   * and so does an unpulled shape within 1% of 16:9 (1366x768).
   */
  setView?(shape: ViewShape): void;
}

// ------------------------------------------------------------ C7: constants ----

export const ENEMY_KINDS: readonly EnemyKind[] = [
  'shambler',
  'wraith',
  'brute',
  'grave-knight',
  'bell-eater',
];

export const STATE_BIT: Record<StateId, number> = {
  grave: 1,
  pinned: 2,
  candlelight: 4,
  named: 8,
};

/**
 * The four state colours (pitch: "one colour and one mark, nothing else uses that colour").
 * Linear-ish sRGB hex. Art, fx and UI use these and only these for states.
 */
export const STATE_COLOR: Record<StateId, string> = {
  grave: '#3ee0a8', // soul green (hue ~160): fresh earth with a spirit rising
  pinned: '#6f9dff', // cold iron blue (hue ~220)
  candlelight: '#ff9a2e', // flame orange (hue ~30)
  named: '#ff3d78', // epitaph crimson (hue ~340)
};

/**
 * Pale gold: the UI's "this is yours / this matches" colour (XP bar, the chain line lit on a
 * card, the first-chain line on screen). UI only: never a world light or an effect (D-004).
 */
export const UI_GOLD = '#f1d38a';
