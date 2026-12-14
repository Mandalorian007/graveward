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
  /** Union of Passing Bell + Pallbearers (both at rank 6). Takes one slot, frees the other. */
  | 'funeral-march'
  /** Vow: unlocked mid-night by taking two Bone skills to rank 6. */
  | 'ossuary-choir';

/** The four chain states. Each owns one colour and one mark (STATE_COLOR); nothing else may use it. */
export type StateId = 'grave' | 'pinned' | 'candlelight' | 'named';

export type KeepsakeId = 'whetstone' | 'spare-nails' | 'tallow' | 'black-ribbon';

export type GearSlot = 'weapon' | 'helm' | 'armor' | 'boots' | 'relic';
/** Ten items, two per slot. Ids are owned by content/gear.ts (rules-build lane). */
export type GearId = string;

/** Three Rites in the first build; one pick at dusk. */
export type RiteId = 'salt' | 'open-gate' | 'mourning';

export type EnemyKind = 'shambler' | 'wraith' | 'brute' | 'grave-knight' | 'bell-eater';

/** Skill traits keepsakes and gear key off. */
export type Trait = 'swing' | 'thrown' | 'ground' | 'summon' | 'toll' | 'mark';

export type ClassId = 'warden';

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
  /** Six slots max. Order is slot order on the HUD. */
  skills: OwnedSkill[];
  /** Four slots max, ranks 1..3. */
  keepsakes: { id: KeepsakeId; rank: number }[];
  gear: Partial<Record<GearSlot, GearId>>;
  rites: RiteId[];
  rerolls: number;
  banishes: number;
  /** Card ids banished this night: never offered again. */
  banished: string[];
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
}

export interface ShardView {
  count: number;
  x: Float32Array;
  z: Float32Array;
  /** 1 while flying to the hero. */
  homing: Uint8Array;
}

export interface Shrine {
  id: number;
  kind: 'font' | 'pyre' | 'storm';
  x: number;
  z: number;
  /** 0..1 ready; 1 means usable. */
  ready01: number;
}

export interface RunView {
  hero: HeroView;
  enemies: EnemyView;
  ground: readonly GroundEffect[];
  actors: readonly SkillActor[];
  shards: ShardView;
  shrines: readonly Shrine[];
  /** Arena radius in metres (the fence). */
  arenaRadius: number;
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
  /** A chain fired: `first` is true the first time this chain fires this night (UI names it). */
  | {
      type: 'chain';
      chainId: string;
      name: string;
      from: SkillId;
      to: SkillId;
      x: number;
      z: number;
      first: boolean;
    }
  | { type: 'hurt'; amount: number }
  | { type: 'shard'; xp: number }
  | { type: 'level'; level: number }
  | { type: 'elite-rise'; enemyId: number; kind: EnemyKind; x: number; z: number }
  | { type: 'shrine'; kind: Shrine['kind']; x: number; z: number }
  | { type: 'grave-sealed'; x: number; z: number }
  | { type: 'union'; skill: SkillId }
  | { type: 'vow'; skill: SkillId }
  | { type: 'boss'; phase: 'rise' | 'dead' }
  | { type: 'dawn' }
  | { type: 'death' };

// ------------------------------------------------------- C5: HUD + choices ----

export interface SlotView {
  id: SkillId;
  rank: number;
  oath: OwnedSkill['oath'];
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
  hp01: number;
  guard01: number;
  slots: SlotView[];
  keepsakes: BuildState['keepsakes'];
  gear: BuildState['gear'];
  rites: RiteId[];
  rerolls: number;
  banishes: number;
  /** The elite or boss in view, for the name plate. */
  boss: { name: string; hp01: number; enemyId: number } | null;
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
  | { kind: 'rite'; rites: RiteId[] }
  | { kind: 'dawn'; nextExitAt: number | null }
  | { kind: 'ended'; result: RunResult };

export type Choice =
  | { kind: 'card'; cardId: string }
  | { kind: 'reroll' }
  | { kind: 'banish'; cardId: string }
  | { kind: 'gear'; gearId: GearId }
  | { kind: 'salvage' }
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
}

/**
 * The run. `rules/run.ts` exports `createRun(opts: RunOptions): Run` (rules-core lane).
 * While `pending` is non-null the run does not advance; the scene shows the choice and calls
 * `choose`.
 */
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
