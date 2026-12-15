/**
 * C10: the fx lane. Skill visuals, ground effects, the four state marks, shards, hits and chain
 * flashes, drawn from the run's view and events. It never decides outcomes: every mark here
 * tells the truth about a rule (a pinned enemy shows nails because its Pinned bit is set).
 *
 * The look: state marks are the loudest things fx draws, and each is one colour and one shape
 * (wisp, nail, flame, lozenge: the HUD's four glyphs). Skill effects are neutral (bone, silver,
 * ash) and brief, so they punctuate; nothing fills the ground under the hero. A chain is the one
 * flash allowed to shout: an arc in the state's colour from the source to the target.
 *
 * Enemy warnings (telegraphs) are the one thing that fills the ground: a soot-backed area in the
 * one warning colour (`WARN`, a violet no state, class or UI colour comes near) with a solid rim,
 * exactly the area that will hurt, its fill closing in from the rim as the blow comes. The hero's
 * own rings are pale, dashed and faint; nothing of his is ever drawn in `WARN`.
 *
 * Budget: one instance list per mesh or blend mode (17 draws at full load), two fixed flash
 * pools (a flood of kills can never push out a chain), the shared particle pool with a cap on
 * emits per frame, two trail batches and up to six point lights. Nothing is allocated in
 * `onEvents`, `update` or `draw`.
 */

import { KIND_HEIGHT, KIND_RADIUS, WARDEN_HEIGHT, WARDEN_RADIUS } from '@game/art';
import type { EmitParams, ParticleSystem } from '@thunderclap-engine/engine/fx';
import { TrailBatch } from '@thunderclap-engine/engine/fx';
import type { Camera, Frame, PointLight, Renderer } from '@thunderclap-engine/engine/render';
import {
  createStandardMaterial,
  VERTEX_LAYOUT_3D,
  VERTEX3D_FLOATS,
} from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import type { RunEvent, RunView, SkillActor, StateId, Telegraph } from '../rules/types';
import { ENEMY_KINDS, STATE_BIT } from '../rules/types';
import { createBasis, GlowBatch, readBasis, SolidBatch } from './batch';
import { chainState } from './chain';
import {
  createGlowMaterials,
  type RingStyle,
  ringStyleDashes,
  SHAPE_ARC,
  SHAPE_BEAM,
  SHAPE_DISC,
  SHAPE_FLAME,
  SHAPE_LANE,
  SHAPE_RING,
  SHAPE_RUNE,
  SHAPE_SECTOR,
  SHAPE_SIGIL,
  SHAPE_STAR,
  SHAPE_WARN_LINE,
  SHAPE_WISP,
} from './glow';
import { drawEarth, drawStone, type HazardDraw, thrownStoneGeometry } from './hazards';
import {
  BOSS_OWN_GLOW,
  BOSS_OWN_LIGHT,
  BOSS_OWN_LOUD,
  FEET_LIGHT,
  feetFall,
  HeroGuard,
  type HeroProbe,
  NEAR_R0,
  NEAR_R1,
  nearOf,
  PRESS_GLOW,
  PRESS_LOUD,
  PRESS_PART_CUT,
  PRESS_PART_DIM,
  PRESS_PARTS,
  PRESS_R,
  pressOf,
} from './hero';
import { createFxMeshes } from './meshes';
import { NEUTRAL, STATE_IDS, STATE_RGB, TINT, WARN } from './palette';
import { actorDraw } from './parts';
import { skillTint } from './signature';
import { createVowFx } from './vows';
import { createWave4 } from './wave4';
import { createWeight, type Feel, WEIGHT } from './weight';

export { EXPECTED_PARTS } from './parts';

export interface Fx {
  onEvents(events: readonly RunEvent[], count: number): void;
  update(dt: number): void;
  draw(frame: Frame, camera: Camera, view: RunView, alpha: number): void;
  dispose(): void;
  /**
   * Weight (weight.ts): the hit-stop the scene should hold and the camera kick it should add,
   * sized to what just happened. The scene asks `feel.hold(dt)` before a tick and adds
   * `feel.x`/`feel.z` to the camera's focus.
   */
  readonly feel: Feel;
}

/** Point lights fx may add to the frame (the budget agreed with art). */
export const FX_LIGHTS = 6;

/** What the last drawn frame cost. Written in place by `draw`; the tests and the gallery read it. */
export interface FxStats {
  /** Glow, dark and solid instances drawn. */
  instances: number;
  /** Of those, drawn over everything (the warnings' outlines over the crowd, wave 13). */
  onTop: number;
  /** Instances a full batch turned away (0 in any sane frame). */
  dropped: number;
  /** Chain arcs alive. */
  chains: number;
  /** Flashes alive, chains included. */
  flashes: number;
  /** Point lights fx put in the frame. */
  lights: number;
  /** Particle emit calls since the frame before. */
  emits: number;
  /**
   * Screens of fragments the glow quads shade (1 = every pixel of the view once): the overdraw
   * estimate. Only quads whose middle is in view count.
   */
  cover: number;
  /** `cover` by what drew it: flashes, warnings, marks on the dead, boss, shrines, ground, skills. */
  coverBy: Float32Array;
  /** The press round the hero, 0..1 (hero.ts `pressOf`), as last drawn. */
  press: number;
  /** Our own particles emitted since the frame before, and how many of them within `NEAR_R1`. */
  ownParts: number;
  nearParts: number;
}

export interface FxDebug extends Fx {
  readonly stats: FxStats;
  /** Tests: measure what fx lays over the Warden (hero.ts). Null turns it off. */
  setProbe(probe: HeroProbe | null): void;
  /** Tests: turn the rule that keeps the Warden clear off, to show the test would catch it. */
  setGuard(on: boolean): void;
  /**
   * Tests and the dev lever: turn the press hush (hero.ts `PRESS_LOUD`, wave 13) off, or force
   * the press to a value (`-1` = measure it from the crowd, the default).
   */
  setPress(on: boolean, force?: number): void;
  /** Tests and the scene: the player's shake setting and whether they asked for calmer effects. */
  setStrength(shake: number, calm: boolean): void;
}
/** The renderer's cap on point lights in one frame. */
const MAX_POINTS = 16;

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
/** Flashes that must show: chains, pillars, shrine and boss effects. */
const MAJOR = 48;
/**
 * Room kept free in the glow and top batches (and the dark one) for the warnings, which are drawn
 * after the tier marks and flashes: ten headstones in the air at once take about 260 quads of each.
 */
const WARN_ROOM = 320;
const WARN_ROOM_DARK = 64;
/** Flashes that may be dropped under load: kill puffs, crit stars. */
const MINOR = 64;
const FLASHES = MAJOR + MINOR;
/**
 * Particle emits fx makes in one drawn frame. The engine's pool takes 256 emit calls between
 * frames; hits, kills and state pops stop at `LOW_EMITS` so chains and shrines always get theirs.
 */
export const MAX_EMITS = 200;
const LOW_EMITS = 96;
/**
 * The white-patch budget (D-019/D-020, at all times): our own white sparks (hits, crit stars,
 * silver, storm, shards) that may stack on one spot. A volley of crits on a packed crowd once
 * threw hundreds of bright sparks into one patch at once, and bloom turned it into a white blot
 * that hid the dead under it. Sparks landing within `WHITE_SPOT_R` metres of a recent burst
 * share `WHITE_SPOT_MAX` particles, which drain over `WHITE_SPOT_FADE` seconds; past it they are
 * dropped (and so is a crit's star). One crit (12) and a few hits always fit.
 */
export const WHITE_SPOT_MAX = 30;
export const WHITE_SPOT_R = 2;
const WHITE_SPOT_FADE = 0.3;
const WHITE_SPOTS = 12;
/**
 * The mend mark: shards' mending is drawn once it adds up to `MEND_MARK` life within
 * `MEND_WINDOW` seconds, at most every `MEND_GAP` seconds (as the life orb's pulse).
 */
const MEND_MARK = 1;
const MEND_WINDOW = 1.2;
const MEND_GAP = 0.7;
/** Seconds the bright pulse takes to run a chain's link from its source to its target. */
const CHAIN_TRAVEL = 0.12;
/** Seconds a kill's puff lasts; its ash lies on the ground for the rest of the flash's life. */
const PUFF_SECONDS = 0.38;
const ASH_SECONDS = 1.5;
/** The share of `PUFF_SECONDS` a kill's cloud is drawn for; past it, it is under 6% alpha. */
const PUFF_CUT = 0.65;
/** A kill's ash is no longer drawn under this alpha (its last tenth of a second or so). */
const ASH_CUT = 0.03;

const F_CHAIN = 0;
const F_RING = 1;
const F_PILLAR = 2;
const F_STAR = 3;
const F_DARK_RING = 4;
const F_COLUMN = 6;
const F_PUFF = 7;
/** A chain that landed close behind another: a small star in its state's colour, no arc. */
const F_POP = 8;
/** The Warden was hurt: an arc at their feet on the side it came from, and a ring on who did it. */
const F_HURT = 9;
/**
 * A rite or a level: a crown of warm tallow tongues round the Warden's feet with a slow spiral
 * of motes climbing out of it. Not a white shaft: the silver pillar read as one more white bar
 * beside the shrines' column and the old skill beams (w14b).
 */
const F_CROWN = 10;
/** A chain not seen for this long is news again and gets the full arc. */
const CHAIN_FRESH = 8;
/** At most one hurt mark this often: a crowd chewing on the Warden is one pulse, not a strobe. */
const HURT_GAP = 0.14;
/** Seconds between full chain arcs. */
const CHAIN_GAP = 0.3;
/** Kills close together (a decaying count) that make one burst the camera feels. */
const KILL_BURST = 7;
/** A ring wider than this (m) is drawn as a line of strips, not a quad (see `ringLine`). */
const LINE_RING = 1.7;
/** The shade under the hero (`drawVeil`): its radius (m) and its darkest, at his feet. */
const VEIL_R = 2.6;
const VEIL_ALPHA = 0.72;

interface Flash {
  kind: number;
  x: number;
  y: number;
  z: number;
  /** Source of a chain. */
  sx: number;
  sy: number;
  sz: number;
  t: number;
  life: number;
  r: number;
  g: number;
  b: number;
  size: number;
  /** Casts a point light while alive. */
  light: boolean;
  /** Particles to burst when a chain arc lands (0 once fired). */
  burst: number;
  /** The state a chain spent (its mark is drawn breaking at the target), or null. */
  state: StateId | null;
}

function newFlash(): Flash {
  return {
    kind: 0,
    x: 0,
    y: 0,
    z: 0,
    sx: 0,
    sy: 0,
    sz: 0,
    t: 1,
    life: 0,
    r: 1,
    g: 1,
    b: 1,
    size: 1,
    light: false,
    burst: 0,
    state: null,
  };
}

/** A small fixed-capacity id → slot table for trails, no allocation. */
interface TrailSlots {
  id: Int32Array;
  last: Float32Array;
}

function slotFor(s: TrailSlots, trail: TrailBatch, id: number, time: number, life: number): number {
  let free = -1;
  for (let i = 0; i < s.id.length; i++) {
    if (s.id[i] === id) {
      // The same id after a gap (a new night reuses ids): start a fresh ribbon.
      if (time - s.last[i]! > life + 0.1) trail.clear(i);
      return i;
    }
    if (free < 0 && (s.id[i] === -1 || time - s.last[i]! > life + 0.1)) free = i;
  }
  if (free >= 0) {
    trail.clear(free);
    s.id[free] = id;
  }
  return free;
}

const BOSS_KIND = ENEMY_KINDS.indexOf('bell-eater');
/** The storm shrine's arcs last this long on the hero, the pyre's beam this long (rules/shrines). */
const STORM_SECONDS = 6;
const PYRE_SECONDS = 4;
/** A sector half-angle the shader reads as "the whole circle". */
const WHOLE = 4;
/**
 * How far a warning's rim is mixed toward white: barely. The rim is solid and bright in its own
 * colour; a white-hot rim read as the hero's pale (critic w11, problem 3).
 */
const WARN_CORE = 0.12;
/**
 * Half width (m) of the strips that draw a cleave's outline over the crowd (`sectorLine`); the
 * lit line is about a third of it, like the slam's ring at the same reach.
 */
const WARN_LINE = 0.4;
/** Half width (m) of the strips of a charge lane's outline over the crowd, and their inset. */
const LANE_LINE = 0.16;
const LANE_LINE_IN = 0.06;

/** Hash an id to 0..1 (stable per enemy or actor, for phase offsets). */
function hash01(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : Math.min(v, 1);
}

/** The game entry point: fx on the game's renderer and the shared particle pool. */
export function createFx(ctx: GwCtx): Fx {
  const fx = createFxOn(ctx.renderer, ctx.particles);
  const settings = ctx.settings;
  if (settings) {
    // Read when used: the settings change from the pause panel mid-night.
    const base = fx.onEvents;
    fx.onEvents = (events, count) => {
      const s = settings.get();
      fx.setStrength(s.shake, s.reducedFlashes);
      base(events, count);
    };
  }
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    // Dev only: the press hush off and on, for paired before/after shots (fx.md wave 13).
    (window as unknown as { __gwFx?: unknown }).__gwFx = {
      press: (on: boolean, force?: number) => fx.setPress(on, force),
      stats: () => fx.stats,
    };
  }
  return fx;
}

/** Fx on any renderer (the fake-GPU tests build it here). `particles` may be null. */
export function createFxOn(renderer: Renderer, particles: ParticleSystem | null): FxDebug {
  const meshes = createFxMeshes(renderer);
  const glowMat = createGlowMaterials(renderer);
  const solidMat = createStandardMaterial(renderer, {
    label: 'fx-solid',
    roughness: 0.55,
    metallic: 0.25,
  });

  const glow = new GlowBatch(renderer, meshes.quad, glowMat.add, 4096);
  // Room for every chain arc the flash pool can hold (13 quads each) and the Named sigils.
  const top = new GlowBatch(renderer, meshes.quad, glowMat.top, 1024);
  const dark = new GlowBatch(renderer, meshes.quad, glowMat.dark, 512);
  // The shade the hero stands in: drawn after the glow, so the rings and pools round his feet
  // fall quiet where he is and he reads against dark ground in the thickest crowd.
  const veil = new GlowBatch(renderer, meshes.quad, glowMat.dark, 4);
  const nails = new SolidBatch(renderer, meshes.nail, solidMat, 1024, false);
  const spades = new SolidBatch(renderer, meshes.spade, solidMat, 16);
  const wheels = new SolidBatch(renderer, meshes.wheel, solidMat, 16);
  const candles = new SolidBatch(renderer, meshes.candle, solidMat, 96);
  const bells = new SolidBatch(renderer, meshes.bell, solidMat, 8);
  const coffins = new SolidBatch(renderer, meshes.coffin, solidMat, 16);
  const hands = new SolidBatch(renderer, meshes.hand, solidMat, 192);
  const ravens = new SolidBatch(renderer, meshes.raven, solidMat, 64);
  const wings = new SolidBatch(renderer, meshes.wing, solidMat, 128);
  const mounds = new SolidBatch(renderer, meshes.mound, solidMat, 160);
  // The rules gather shards past a crowd: at most `SHARD_GATHER.most` (220) lie on the ground.
  const shards = new SolidBatch(renderer, meshes.shard, solidMat, 256, false);
  // A Brute's thrown headstones (rules/hazards.ts): at most `STONE.slots` in the air or lying.
  const stoneMesh = renderer.createMesh({ ...thrownStoneGeometry(), label: 'fx-thrown-stone' });
  const stones = new SolidBatch(renderer, stoneMesh, solidMat, 16);
  const solids = [
    nails,
    spades,
    wheels,
    candles,
    bells,
    coffins,
    hands,
    ravens,
    wings,
    mounds,
    shards,
    stones,
  ];

  const spadeTrail = new TrailBatch(renderer, 8, {
    space: 'world',
    width: 0.5,
    widthCurve: [1, 0.2],
    color: [TINT.bone[0] * 1.5, TINT.bone[1] * 1.5, TINT.bone[2] * 1.5, 0.8],
    lifetime: 0.22,
    minDistance: 0.05,
    facing: 'up',
    blend: 'additive',
    label: 'fx-spade-trail',
  });
  // The trails' shared additive material builds its pipeline at its first draw, which came
  // with the first spade or fire trail minutes into the night (one long frame, about 160 s).
  // A triangle of no size drawn with it for the first frames builds it now; nothing shows.
  const trailWarmMesh = renderer.createMesh({
    label: 'fx-trail-warm',
    layout: VERTEX_LAYOUT_3D,
    vertices: new Float32Array(3 * VERTEX3D_FLOATS),
    indices: new Uint16Array([0, 1, 2]),
  });
  let trailWarm = 4;
  const fireTrail = new TrailBatch(renderer, 8, {
    space: 'world',
    width: 0.9,
    widthCurve: [1, 0.1],
    // The hearse wheel's warm corpse-fire (signature.ts), never the yard's pyre.
    colorCurve: [
      TINT.corpse[0] * 1.5,
      TINT.corpse[1] * 1.5,
      TINT.corpse[2] * 1.5,
      0.6,
      TINT.corpse[0] * 0.8,
      TINT.corpse[1] * 0.8,
      TINT.corpse[2] * 0.8,
      0.25,
    ],
    lifetime: 0.4,
    minDistance: 0.08,
    facing: 'up',
    blend: 'additive',
    label: 'fx-fire-trail',
  });
  const spadeSlots: TrailSlots = { id: new Int32Array(8).fill(-1), last: new Float32Array(8) };
  const fireSlots: TrailSlots = { id: new Int32Array(8).fill(-1), last: new Float32Array(8) };

  const flashes: Flash[] = [];
  for (let i = 0; i < FLASHES; i++) flashes.push(newFlash());
  let majorNext = 0;
  let minorNext = 0;
  /** Emit calls made since the last drawn frame, and those made for hits, kills and pops. */
  let emits = 0;
  let lowEmits = 0;

  const lights: PointLight[] = [];
  for (let i = 0; i < FX_LIGHTS; i++) {
    lights.push({ position: new Float32Array(3), color: new Float32Array(3), radius: 1 });
  }
  let lightsUsed = 0;
  const stats: FxStats = {
    instances: 0,
    onTop: 0,
    dropped: 0,
    chains: 0,
    flashes: 0,
    lights: 0,
    emits: 0,
    cover: 0,
    coverBy: new Float32Array(7),
    press: 0,
    ownParts: 0,
    nearParts: 0,
  };
  const coverNow = () => glow.cover + top.cover + dark.cover;
  const candleTaken = new Int32Array(FX_LIGHTS);

  const basis = createBasis();
  glow.measure = basis;
  top.measure = basis;
  dark.measure = basis;
  top.onTop = true;
  // A warning on the ground that reaches the Warden is drawn under him, not over him.
  top.under = glow;
  dark.darkens = true;
  veil.darkens = true;
  veil.veil = true;
  // Nothing may hide the Warden: every glow quad is dimmed by how much of him it would cover.
  const guard = new HeroGuard(basis);
  glow.guard = guard;
  top.guard = guard;
  dark.guard = guard;
  let guardOn = true;
  /** The most light fx's point lights together may throw on the Warden's chest. */
  const HERO_LIGHT = 1.3;
  let heroLit = 0;
  let feetLit = 0;
  const weight = createWeight();
  /** Calmer effects asked for: lights and flashes at half strength. */
  let calm = false;
  /** No chain has fired yet tonight: the first one is the big one. */
  let anyChain = false;
  /** Kills in the last moments (decays), and when the last burst kicked the camera. */
  let killHeat = 0;
  let lastBurst = -9;
  let lastBite = -9;
  /** Boss warnings that have already thumped the camera, by id. */
  const landed = new Int32Array(8).fill(-1);
  let landedNext = 0;
  let time = 0;
  let lastDraw = 0;
  /** How many of the dead carried each mark last frame: a crowd of marks is drawn quieter. */
  let pinnedSeen = 0;
  let candleSeen = 0;
  let graveSeen = 0;
  let candlesSeen = 0;
  /** When the last full chain arc started, and how many chains have fired since. */
  let lastArc = -9;
  let lastHurt = -9;
  let lastShard = -9;
  /** Life shards have mended since the last mend mark, when it started adding up, and that mark. */
  let mendHeld = 0;
  let mendSince = -9;
  let lastMend = -9;
  /** When each chain last fired, by id: a handful of keys, set once each. */
  const chainSeen = new Map<string, number>();
  /** Seconds since the Bell-Eater's hide last turned a blow, as last drawn. */
  let hideT = 99;
  let lastView: RunView | null = null;
  let lastCamera: Camera | null = null;

  // ---------------------------------------------------------------- particles ----
  const col = (c: ArrayLike<number>, s: number, a: number) =>
    new Float32Array([c[0]! * s, c[1]! * s, c[2]! * s, a]);
  const emitter = (p: Omit<EmitParams, 'x' | 'y'>): EmitParams => ({ x: 0, y: 0, z: 0, ...p });
  const UP = new Float32Array([0, 1, 0]);
  /** Which way a kill's bones fly: away from the Warden, and up. Set before each emit. */
  const boneAxis = new Float32Array([0, 0.6, 0]);
  const pSpark = emitter({
    shape: { kind: 'sphere', radius: 0.15 },
    speed: [3, 8],
    life: [0.15, 0.35],
    size: [0.09, 0.01],
    colorStart: col(NEUTRAL.bone, 3, 1),
    colorEnd: col(NEUTRAL.bone, 1, 0),
    gravity: [0, -12, 0],
    drag: 3,
    emissive: 1.5,
    alignToVelocity: true,
  });
  const pBone = emitter({
    shape: { kind: 'sphere', radius: 0.35 },
    axis: boneAxis,
    spread: 1.1,
    speed: [3, 7.5],
    life: [0.45, 0.85],
    size: [0.14, 0.06],
    colorStart: col(NEUTRAL.bone, 1.2, 1),
    colorEnd: col(NEUTRAL.ash, 0.8, 0),
    gravity: [0, -14, 0],
    drag: 1,
    emissive: 0.2,
    colorJitter: 0.25,
  });
  /** Bone thrown straight up and out (a slam, an elite climbing out). */
  const pBoneUp = emitter({ ...pBone, axis: UP, spread: 2.2, speed: [2, 6] });
  const pDust = emitter({
    shape: { kind: 'sphere', radius: 0.5 },
    speed: [0.4, 1.4],
    life: [0.6, 1.1],
    size: [0.35, 0.9],
    colorStart: col(NEUTRAL.ash, 0.5, 0.5),
    colorEnd: col(NEUTRAL.ash, 0.3, 0),
    gravity: [0, 0.6, 0],
    drag: 2,
    emissive: 0,
  });
  const stateColor = new Float32Array(4);
  const stateEnd = new Float32Array(4);
  const pState = emitter({
    shape: { kind: 'sphere', radius: 0.3 },
    speed: [2, 5],
    life: [0.35, 0.7],
    size: [0.16, 0.02],
    colorStart: stateColor,
    colorEnd: stateEnd,
    gravity: [0, -2, 0],
    drag: 2.5,
    emissive: 2,
  });
  const pEmber = emitter({
    shape: { kind: 'sphere', radius: 0.4 },
    axis: UP,
    spread: 1.2,
    speed: [1, 3],
    life: [0.3, 0.7],
    size: [0.1, 0.01],
    colorStart: col(NEUTRAL.emberCore, 3, 1),
    colorEnd: col(NEUTRAL.ember, 1.5, 0),
    gravity: [0, 2, 0],
    drag: 1.5,
    emissive: 2,
  });
  /** The hearse wheel's sparks: warm corpse-fire, not the pyre's white. */
  const pCorpse = emitter({
    ...pEmber,
    colorStart: col(TINT.corpse, 2.4, 1),
    colorEnd: col(TINT.corpse, 1, 0),
  });
  /** The yard's light thrown off a shrine (NEUTRAL.yard): its family, never a skill's. */
  const pYard = emitter({
    shape: { kind: 'sphere', radius: 0.5 },
    axis: UP,
    spread: 0.5,
    speed: [1, 3.5],
    life: [0.5, 1],
    size: [0.1, 0.01],
    colorStart: col(NEUTRAL.yard, 2.2, 1),
    colorEnd: col(NEUTRAL.yard, 0.8, 0),
    gravity: [0, 1.5, 0],
    drag: 1.5,
    emissive: 1.8,
  });
  const pMote = emitter({
    shape: { kind: 'sphere', radius: 0.25 },
    axis: UP,
    spread: 0.6,
    speed: [0.3, 0.9],
    life: [0.8, 1.4],
    size: [0.07, 0.0],
    colorStart: stateColor,
    colorEnd: stateEnd,
    gravity: [0, 0.4, 0],
    drag: 0.5,
    emissive: 2,
  });
  const pTallow = emitter({
    shape: { kind: 'sphere', radius: 0.4 },
    speed: [2, 6],
    life: [0.4, 0.9],
    size: [0.12, 0.01],
    colorStart: col(TINT.tallow, 2.2, 1),
    colorEnd: col(TINT.tallow, 0.8, 0),
    gravity: [0, 1, 0],
    drag: 2,
    emissive: 2,
  });
  const pStorm = emitter({
    shape: { kind: 'sphere', radius: 0.6 },
    speed: [3, 9],
    life: [0.15, 0.4],
    size: [0.1, 0.01],
    colorStart: col(NEUTRAL.storm, 4, 1),
    colorEnd: col(NEUTRAL.storm, 1, 0),
    gravity: [0, 0, 0],
    drag: 3,
    emissive: 3,
    alignToVelocity: true,
  });
  const pSoot = emitter({
    shape: { kind: 'sphere', radius: 0.9 },
    axis: UP,
    spread: 0.7,
    speed: [1.2, 3.2],
    life: [0.5, 1.1],
    size: [0.1, 0.01],
    colorStart: col(NEUTRAL.danger, 3, 1),
    colorEnd: col(NEUTRAL.ash, 0.6, 0),
    gravity: [0, 1.5, 0],
    drag: 0.8,
    emissive: 2,
  });
  const pShard = emitter({
    shape: { kind: 'sphere', radius: 0.3 },
    speed: [1, 3],
    life: [0.25, 0.5],
    size: [0.08, 0.0],
    colorStart: col(NEUTRAL.shard, 3, 1),
    colorEnd: col(NEUTRAL.shard, 1, 0),
    gravity: [0, 2, 0],
    drag: 2,
    emissive: 2,
  });

  /**
   * Shards mending you: pale motes lift slowly up the hero's body, the shards' own pale (never a
   * state hue, never gold), so a rise in life is seen where it lands.
   */
  const pMend = emitter({
    shape: { kind: 'sphere', radius: 0.42 },
    speed: [0.2, 0.7],
    life: [0.7, 1.1],
    size: [0.075, 0.0],
    colorStart: col(NEUTRAL.shard, 1.8, 1),
    colorEnd: col(NEUTRAL.shard, 0.8, 0),
    gravity: [0, 2.4, 0],
    drag: 1.5,
    emissive: 1.4,
  });

  /** Sparks off the Bell-Eater's hide when it turns a blow: dull iron, fast, falling. */
  const pClang = emitter({
    ...pSpark,
    colorStart: col(NEUTRAL.ash, 2.4, 1),
    colorEnd: col(NEUTRAL.iron, 1, 0),
  });
  /**
   * Our own white sparks (hits, silver, storm, shards). While the Bell-Eater is up (`bossUp`,
   * set each draw) they come at `BOSS_OWN_LIGHT` of their brightness and half their bloom, like
   * the rest of our marks (hero.ts BOSS_OWN_LOUD), so its warnings stay the loudest thing.
   */
  const ownWhite: EmitParams[] = [pSpark, pTallow, pStorm, pShard];
  let bossUp = false;
  /**
   * Our own bright particles, which the press holds back near the hero (hero.ts `PRESS_LOUD`).
   * Dust, the boss's soot and clang, and the shards mending him are not ours to hush.
   */
  const ownBright: EmitParams[] = [
    pSpark,
    pTallow,
    pStorm,
    pShard,
    pEmber,
    pCorpse,
    pYard,
    pState,
    pMote,
    pBone,
    pBoneUp,
  ];
  /** The press round the hero (0..1, eased), whether its hush is on, and a forced value. */
  let press = 0;
  let pressOn = true;
  let pressForce = -1;
  /** Our own particles this frame, and the fraction carried by the press cut between emits. */
  let ownParts = 0;
  let nearParts = 0;
  let pressCarry = 0;
  /** Set round a chain's payoff burst: it is held near him but never dropped by the budget. */
  let payoff = false;
  /** Recent white bursts: x, z, load (particles) and when the load was last drained. */
  const spotX = new Float64Array(WHITE_SPOTS);
  const spotZ = new Float64Array(WHITE_SPOTS);
  const spotN = new Float64Array(WHITE_SPOTS);
  const spotT = new Float64Array(WHITE_SPOTS).fill(-99);
  /**
   * How many of `n` white particles may land at (x, z) now, under the white-patch budget; the
   * spot is charged for them. Allocation-free: a dozen spots, the stalest one reused.
   */
  const whiteRoom = (x: number, z: number, n: number): number => {
    let hit = -1;
    let stale = 0;
    for (let i = 0; i < WHITE_SPOTS; i++) {
      const left = spotN[i]! * Math.exp(-(time - spotT[i]!) / WHITE_SPOT_FADE);
      spotN[i] = left;
      spotT[i] = time;
      if (left < spotN[stale]!) stale = i;
      if (hit < 0 && left > 0.5) {
        const dx = spotX[i]! - x;
        const dz = spotZ[i]! - z;
        if (dx * dx + dz * dz < WHITE_SPOT_R * WHITE_SPOT_R) hit = i;
      }
    }
    if (hit < 0) {
      hit = stale;
      spotX[hit] = x;
      spotZ[hit] = z;
      spotN[hit] = 0;
    }
    const room = Math.max(0, Math.min(n, Math.floor(WHITE_SPOT_MAX - spotN[hit]!)));
    spotN[hit] = spotN[hit]! + room;
    return room;
  };
  const emit = (p: EmitParams, x: number, y: number, z: number, n: number) => {
    if (!particles || n <= 0 || emits >= MAX_EMITS) return;
    const white = ownWhite.indexOf(p) >= 0;
    const own = white || ownBright.indexOf(p) >= 0;
    // The press (hero.ts): near him, fewer and dimmer; in the whole frame, a budget.
    let dim = 1;
    const near = own ? nearOf(Math.hypot(x - guard.x, z - guard.z)) : 0;
    if (own && pressOn && press > 0.01) {
      const h = press * near;
      if (h > 0.01) {
        const want = n * (1 - PRESS_PART_CUT * h) + pressCarry;
        n = Math.floor(want);
        pressCarry = want - n;
        dim = 1 - PRESS_PART_DIM * h;
      }
      if (!payoff) n = Math.min(n, Math.floor(PRESS_PARTS / press) - ownParts);
      if (n <= 0) return;
    }
    if (white) {
      n = whiteRoom(x, z, n);
      if (n <= 0) return;
    }
    emits++;
    if (own) {
      ownParts += n;
      if (near > 0) nearParts += n;
    }
    p.x = x;
    p.y = y;
    p.z = z;
    const s = bossUp && white ? BOSS_OWN_LIGHT * dim : dim;
    if (s < 1) {
      const c = p.colorStart as Float32Array;
      const e = p.emissive ?? 0;
      c[0] *= s;
      c[1] *= s;
      c[2] *= s;
      p.emissive = e * (bossUp && white ? 0.5 * dim : dim);
      particles.emit(p, n);
      c[0] /= s;
      c[1] /= s;
      c[2] /= s;
      p.emissive = e;
      return;
    }
    particles.emit(p, n);
  };
  /** Small stuff (hit sparks, kill shards, state pops): dropped first when a frame is flooded. */
  const emitLow = (p: EmitParams, x: number, y: number, z: number, n: number) => {
    if (lowEmits >= LOW_EMITS) return;
    lowEmits++;
    emit(p, x, y, z, n);
  };
  const setStateColor = (s: StateId | null, boost: number) => {
    const c = s ? STATE_RGB[s] : NEUTRAL.silver;
    stateColor[0] = c[0] * boost;
    stateColor[1] = c[1] * boost;
    stateColor[2] = c[2] * boost;
    stateColor[3] = 1;
    stateEnd[0] = c[0];
    stateEnd[1] = c[1];
    stateEnd[2] = c[2];
    stateEnd[3] = 0;
  };
  /** Fractional particle counts carried between frames, one accumulator per stream. */
  const acc = new Float32Array(16);
  const rate = (slot: number, perSecond: number, dt: number): number => {
    acc[slot]! += perSecond * dt;
    const n = Math.floor(acc[slot]!);
    acc[slot]! -= n;
    return n;
  };

  // ------------------------------------------------------------------ flashes ----
  const flash = (
    kind: number,
    x: number,
    y: number,
    z: number,
    life: number,
    c: ArrayLike<number>,
    size: number,
    light = false,
    minor = false,
  ): Flash => {
    let f: Flash;
    if (minor) {
      f = flashes[MAJOR + minorNext]!;
      minorNext = (minorNext + 1) % MINOR;
    } else {
      f = flashes[majorNext]!;
      majorNext = (majorNext + 1) % MAJOR;
    }
    f.kind = kind;
    f.x = x;
    f.y = y;
    f.z = z;
    f.sx = x;
    f.sy = y;
    f.sz = z;
    f.t = 0;
    f.life = life;
    f.r = c[0]!;
    f.g = c[1]!;
    f.b = c[2]!;
    f.size = size;
    f.light = light;
    f.burst = 0;
    f.state = null;
    return f;
  };

  const heroX = () => lastView?.hero.x ?? 0;
  const heroZ = () => lastView?.hero.z ?? 0;
  /** The Bell-Eater, as last drawn: boss events have no position of their own. */
  let bossSeen = false;
  let bossX = 0;
  let bossZ = 0;
  let lastTier = -1;
  let killX = 0;
  let killZ = 0;

  const onEvent = (e: RunEvent) => {
    switch (e.type) {
      case 'hit': {
        // A hit is small: a few bone sparks. A crit adds one star.
        // A crit's star shows only if its sparks found room in the white-patch budget.
        const before = emits;
        emitLow(pSpark, e.x, 1.1, e.z, e.crit ? 12 : 3);
        if (e.crit && emits > before) {
          flash(F_STAR, e.x, 1.2, e.z, 0.2, NEUTRAL.bone, 1.3, false, true);
        }
        break;
      }
      case 'kill': {
        // A kill has its own shape, so it never reads as one more hit: a white crack, the body
        // gone to a puff of grave dust, its bones thrown away from the Warden, and a smear of
        // pale ash left where it stood. A mown crowd leaves a field of ash behind the blow.
        const big = e.kind === 'bell-eater' ? 3 : e.kind === 'brute' ? 1.4 : 1;
        const tall = e.kind === 'grave-knight' ? 1.5 : big;
        flash(F_PUFF, e.x, 0.7 * tall, e.z, ASH_SECONDS, NEUTRAL.bone, tall, false, true);
        const ax = e.x - heroX();
        const az = e.z - heroZ();
        const al = Math.hypot(ax, az) || 1;
        boneAxis[0] = (ax / al) * 0.8;
        boneAxis[2] = (az / al) * 0.8;
        emitLow(pBone, e.x, 0.9, e.z, tall > 1 ? 12 : 6);
        killHeat++;
        killX = e.x;
        killZ = e.z;
        if (e.kind === 'grave-knight') weight.land(WEIGHT.eliteKill, ax, az);
        break;
      }
      case 'state': {
        // The mark itself is the news. A few motes in its colour say "just applied"; only Named,
        // which is one enemy at a time, gets a shaft of its own.
        const c = STATE_RGB[e.state];
        if (e.state === 'named') {
          flash(F_PILLAR, e.x, 0, e.z, 0.45, c, 0.6);
          setStateColor(e.state, 2.5);
          emit(pState, e.x, 1.4, e.z, 10);
        } else {
          setStateColor(e.state, 2);
          emitLow(pState, e.x, 1.0, e.z, 5);
        }
        break;
      }
      case 'chain': {
        // The signature moment: an arc in the state's colour leaps from the skill that left the
        // state to the place the other skill cashed it in, and bursts there. Quick, then gone.
        // Late at night chains fire many times a second. One arc at a time reads as a payoff;
        // ten at once read as noise. So a chain close behind another shows only where it landed.
        const state = chainState(e.from, e.to);
        const c = state ? STATE_RGB[state] : NEUTRAL.silver;
        // Three sizes, so 1.4 chains a second do not turn to noise: the first time this chain
        // fires tonight is the big one (never held back); a chain not seen for a while is news
        // again; a routine repeat is a thinner arc, and at most one of those at a time.
        const last = chainSeen.get(e.chainId) ?? -99;
        chainSeen.set(e.chainId, time);
        const fresh = time - last > CHAIN_FRESH;
        // The very first chain of the night is the moment the game explains itself.
        const night = !anyChain;
        anyChain = true;
        if (!e.first && time - lastArc < (fresh ? CHAIN_GAP * 0.5 : CHAIN_GAP)) {
          const pop = flash(F_POP, e.x, 1.3, e.z, 0.34, c, 1, false, true);
          pop.state = state;
          break;
        }
        lastArc = time;
        const size = night ? 2.4 : e.first ? 2.0 : fresh ? 1.5 : 0.95;
        // In a press a routine payoff is briefer (a first chain keeps its whole beat).
        const brief = night || e.first ? 1 : 1 - 0.4 * (pressOn ? press : 0);
        const life = (night ? 1.3 : e.first ? 1.1 : fresh ? 0.8 : 0.5) * brief;
        const f = flash(F_CHAIN, e.x, 1.1, e.z, life, c, size, true);
        f.state = state;
        // The rules say where the blow came from (the wheel, the slam, the toll, the hero).
        f.sx = e.sx;
        f.sy = 1.1;
        f.sz = e.sz;
        f.burst = e.first ? 36 : fresh ? 18 : 8;
        // The weight: the night holds still on the first chain, so the link is seen whole.
        weight.land(
          night
            ? WEIGHT.chainNight
            : e.first
              ? WEIGHT.chainFirst
              : fresh
                ? WEIGHT.chainFresh
                : WEIGHT.none,
          e.x - e.sx,
          e.z - e.sz,
        );
        break;
      }
      case 'hurt': {
        // Who hit the Warden, and from which side. Touch damage from a crowd is rate-limited;
        // a boss blow always shows, and bigger.
        const heavy = e.attack !== 'touch';
        if (!heavy && time - lastHurt < HURT_GAP) break;
        lastHurt = time;
        const f = flash(
          F_HURT,
          heroX(),
          0.09,
          heroZ(),
          heavy ? 0.6 : 0.42,
          NEUTRAL.danger,
          heavy ? 1.5 : 1,
        );
        f.sx = e.x;
        f.sz = e.z;
        // The blow knocks the camera the way it travelled: from them, through the Warden.
        weight.land(
          !heavy ? WEIGHT.hurtTouch : e.by === 'bell-eater' ? WEIGHT.hurtBoss : WEIGHT.hurtHeavy,
          heroX() - e.x,
          heroZ() - e.z,
        );
        // Teeth: a few hot sparks thrown from the one that bit, at most a few times a second.
        if (heavy || time - lastBite > 0.3) {
          lastBite = time;
          emit(pSoot, e.x, 1.0, e.z, heavy ? 10 : 4);
        }
        break;
      }
      case 'shard': {
        // Mended by it: a few pale motes lift up the hero, once the mending adds up to a life
        // point within a moment, and no more than about twice a second.
        const m = e.mend ?? 0;
        if (m > 0) {
          if (time - mendSince > MEND_WINDOW) {
            mendHeld = 0;
            mendSince = time;
          }
          mendHeld += m;
          if (mendHeld >= MEND_MARK && time - lastMend >= MEND_GAP) {
            lastMend = time;
            emit(pMend, heroX(), 0.35, heroZ(), Math.min(12, 4 + Math.round(mendHeld * 1.5)));
            mendHeld = 0;
            mendSince = time;
          }
        }
        // Taken: a small bright blink at the Warden's chest, bigger for a shard worth more.
        // Dozens can land in one frame; one blink stands for them, low, so the Warden stays seen.
        if (time - lastShard < 0.16) break;
        lastShard = time;
        emitLow(pShard, heroX(), 0.5, heroZ(), 3);
        flash(F_STAR, heroX(), 0.35, heroZ(), 0.14, NEUTRAL.shard, 0.4, false, true);
        break;
      }
      case 'level': {
        // A thin shaft and one ring: the hero stays visible inside it.
        flash(F_CROWN, heroX(), 0, heroZ(), 0.8, TINT.tallow, 1, true);
        flash(F_RING, heroX(), 0.06, heroZ(), 0.6, TINT.tallow, 2.4);
        emit(pTallow, heroX(), 0.5, heroZ(), 20);
        break;
      }
      case 'elite-rise': {
        weight.land(WEIGHT.eliteRise, 0, 0);
        flash(F_DARK_RING, e.x, 0.04, e.z, 1.2, NEUTRAL.raven, 2.5);
        flash(F_RING, e.x, 0.06, e.z, 0.9, NEUTRAL.bone, 2.8);
        emit(pBoneUp, e.x, 0.3, e.z, 18);
        emit(pDust, e.x, 0.3, e.z, 10);
        break;
      }
      case 'shrine': {
        // The shrine answers where it stands, in the yard's family look (signature.ts): its
        // column and a ring, in the yard's cyan, which no skill of the hero's is drawn in. What it
        // gives is drawn from the view (the pyre's beam, the storm's arcs, the gift's mark).
        const c = NEUTRAL.yard;
        flash(F_COLUMN, e.x, 0, e.z, 0.6, c, 1, true);
        flash(F_RING, e.x, 0.06, e.z, 0.6, c, 2.6);
        emit(pYard, e.x, 0.6, e.z, e.kind === 'font' ? 16 : 22);
        if (e.kind === 'font') {
          // The font heals: its light rises through the Warden too.
          flash(F_PILLAR, heroX(), 0, heroZ(), 0.6, c, 0.8);
          emit(pYard, heroX(), 0.4, heroZ(), 14);
        }
        break;
      }
      case 'grave-sealed': {
        // Earth closes over it: dust and one bone ring. (Not soul-green: nothing was marked.)
        flash(F_RING, e.x, 0.06, e.z, 0.5, NEUTRAL.bone, 1.8);
        emit(pBoneUp, e.x, 0.3, e.z, 8);
        emit(pDust, e.x, 0.2, e.z, 8);
        break;
      }
      case 'union':
      case 'vow': {
        flash(F_CROWN, heroX(), 0, heroZ(), 1.0, TINT.tallow, 1.4, true);
        flash(F_RING, heroX(), 0.06, heroZ(), 0.9, TINT.tallow, 4.5);
        flash(F_RING, heroX(), 0.06, heroZ(), 0.7, NEUTRAL.bone, 3);
        emit(pTallow, heroX(), 0.6, heroZ(), 40);
        break;
      }
      case 'boss': {
        // Boss events carry no position: they happen where the Bell-Eater stands.
        const x = bossSeen ? bossX : heroX();
        const z = bossSeen ? bossZ : heroZ();
        const w =
          e.phase === 'rise'
            ? WEIGHT.bossRise
            : e.phase === 'rage'
              ? WEIGHT.bossRage
              : WEIGHT.bossDead;
        weight.land(w, heroX() - x, heroZ() - z);
        if (e.phase === 'rise') {
          flash(F_DARK_RING, x, 0.04, z, 2.0, NEUTRAL.raven, 6);
          flash(F_RING, x, 0.06, z, 1.4, NEUTRAL.bone, 8);
          emit(pDust, x, 0.4, z, 24);
        } else if (e.phase === 'rage') {
          // Below half life: soot bursts off it and two hot rings go out. From here on it smokes.
          flash(F_DARK_RING, x, 0.04, z, 1.2, NEUTRAL.soot, 7);
          flash(F_RING, x, 0.06, z, 0.9, WARN, 9);
          flash(F_RING, x, 0.06, z, 0.6, WARN, 5);
          flash(F_COLUMN, x, 0, z, 0.7, WARN, 2.2, true);
          emit(pSoot, x, 2.5, z, 60);
        } else {
          flash(F_RING, x, 0.06, z, 1.4, TINT.tallow, 10);
          flash(F_CROWN, x, 0, z, 1.4, TINT.tallow, 2.4, true);
          emit(pTallow, x, 2, z, 80);
          emit(pBoneUp, x, 2, z, 40);
        }
        break;
      }
      default:
        break;
    }
  };

  // ------------------------------------------------------------- draw pieces ----
  const b = basis;
  const vows = createVowFx({
    glow,
    dark,
    basis,
    dust: (x, y, z, perSecond, dt) => emit(pDust, x, y, z, rate(15, perSecond, dt)),
  });

  /** Our own lights' share while the Bell-Eater is up (1 otherwise); see `hushOwn`. */
  let ownLight = 1;
  /**
   * Hold our own marks under the boss-fight ceiling (`on`), or let everything through. Glow and
   * the over-the-crowd batch alike; the dark batches darken and are left alone.
   */
  const hushOwn = (on: boolean, own = true) => {
    const loud = on ? BOSS_OWN_LOUD : Number.POSITIVE_INFINITY;
    const bloom = on ? BOSS_OWN_GLOW : Number.POSITIVE_INFINITY;
    glow.loud = loud;
    glow.loudGlow = bloom;
    top.loud = loud;
    top.loudGlow = bloom;
    ownLight = on ? BOSS_OWN_LIGHT : 1;
    // The press (hero.ts PRESS_LOUD): our own marks near him, never the dead's warnings.
    nearHush(own);
  };
  /**
   * The press round the hero this frame (hero.ts `pressOf`): the risen dead within `PRESS_R` of
   * him. It rises at once and falls over about a second, so a crowd that thins for a frame does
   * not bring every spark back at full voice.
   */
  const measurePress = (view: RunView, dt: number): number => {
    const en = view.enemies;
    const hx = view.hero.x;
    const hz = view.hero.z;
    const r2 = PRESS_R * PRESS_R;
    let near = 0;
    for (let i = 0; i < en.count; i++) {
      if (en.phase[i] === 2) continue;
      const dx = en.x[i]! - hx;
      const dz = en.z[i]! - hz;
      if (dx * dx + dz * dz < r2) near++;
    }
    const want = pressOf(near);
    return want >= press ? want : Math.max(want, press - dt * 1.2);
  };
  const nearHush = (own: boolean) => {
    const h = own && pressOn && guard.on ? press : 0;
    glow.nearH = h;
    top.nearH = h;
    glow.nearR0 = NEAR_R0;
    glow.nearR1 = NEAR_R1;
    top.nearR0 = NEAR_R0;
    top.nearR1 = NEAR_R1;
    glow.nearLoud = PRESS_LOUD;
    glow.nearGlow = PRESS_GLOW;
    top.nearLoud = PRESS_LOUD;
    top.nearGlow = PRESS_GLOW;
  };

  const addLight = (
    x: number,
    y: number,
    z: number,
    c: ArrayLike<number>,
    s: number,
    radius: number,
    feet = true,
  ) => {
    if (lightsUsed >= FX_LIGHTS) return;
    const l = lights[lightsUsed++]!;
    const p = l.position as Float32Array;
    const cc = l.color as Float32Array;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    // A light on top of the Warden bleaches him: it is capped there (hero.ts). At the
    // Bell-Eater our own lights are dimmed too (`ownLight`, hero.ts BOSS_OWN_LIGHT).
    let ls = s * guard.light(x, z, radius) * (calm ? 0.5 : 1) * ownLight;
    // And all of fx's lights together may only throw so much on him (hero.test.ts holds this).
    const hd = Math.hypot(x - guard.x, y - WARDEN_HEIGHT * 0.6, z - guard.z);
    if (guardOn && hd < radius) {
      const fall = (1 - hd / radius) * (1 - hd / radius);
      const add = Math.max(c[0]!, c[1]!, c[2]!) * ls * fall;
      if (add > 1e-4) {
        const room = Math.max(0, HERO_LIGHT - heroLit);
        if (add > room) ls *= room / add;
        heroLit += Math.min(add, room);
      }
    }
    // And on the ground round his feet: a flash beside him may light it, never blow it white
    // into a disc that hides him (hero.ts FEET_LIGHT). Candles keep their own pool (`feet` false).
    if (guardOn && feet) {
      const add = Math.max(c[0]!, c[1]!, c[2]!) * ls * feetFall(x, y, z, radius, guard.x, guard.z);
      if (add > 1e-4) {
        const room = Math.max(0, FEET_LIGHT - feetLit);
        if (add > room) ls *= room / add;
        feetLit += Math.min(add, room);
      }
    }
    cc[0] = c[0]! * ls;
    cc[1] = c[1]! * ls;
    cc[2] = c[2]! * ls;
    l.radius = radius;
  };

  const tmpC = new Float32Array(3);
  const fcol = (f: Flash): Float32Array => {
    tmpC[0] = f.r;
    tmpC[1] = f.g;
    tmpC[2] = f.b;
    return tmpC;
  };

  /**
   * A thin ring on the ground, `line` metres wide, in the glow batch's current colour. A small
   * one is a ring quad; a wide one is a line of strips, which shades a tenth of the fragments.
   * `style` is required: `mine` is the hero's broken line (his skills, his graves, a shrine he
   * can take), `warn` the dead's whole one (their warnings are filled and hatched as well).
   */
  const ring = (
    x: number,
    y: number,
    z: number,
    r: number,
    line: number,
    core: number,
    style: RingStyle,
  ) => {
    if (r > LINE_RING) {
      glow.shape(SHAPE_BEAM, 0.5, core, 1);
      glow.ringLine(x, y, z, r, line * 1.15, style === 'mine');
    } else {
      glow.shape(SHAPE_RING, Math.min(0.5, line / r), core, ringStyleDashes(style, r));
      glow.ground(x, y, z, r, r, 0);
    }
  };
  /**
   * How loud one of our own rings may be where it passes the hero's feet: 1 when its line stays
   * clear of him, down to `floor` when it runs right under him. Our rings are what buried him in
   * the late night (a toll, a slam, a level-up and a dozen candle rims at once); away from him
   * they keep their full strength, so where a ring reaches is still told true.
   */
  const hush = (x: number, z: number, r: number, floor: number) => {
    if (!guard.on) return 1;
    const d = Math.abs(Math.hypot(x - guard.x, z - guard.z) - r);
    return floor + (1 - floor) * smoothstep(0.6, 3.2, d);
  };
  /**
   * The same for a light that stands at one spot (a candle flame, a grave's wisp, a chorister):
   * `floor` at his feet, full strength from about 3 m. The Ossuarist's graves, the candles lit on
   * them and the Choir behind him all stand close round him, so a stack of them buried him.
   */
  const hushAt = (x: number, z: number, floor: number) => hush(x, z, 0, floor);
  /**
   * The dark pool he stands in, after the glow: soot, soft-edged, no bloom. Over a warning that
   * reaches him it thins to a trace, so the warning's own fill stays as the rules draw it (its
   * outline is drawn again over everything regardless).
   */
  const drawVeil = (view: RunView) => {
    if (!guard.on) return;
    const hx = view.hero.x;
    const hz = view.hero.z;
    let threat = 0;
    for (let i = 0; i < view.telegraphs.length; i++) {
      const tg = view.telegraphs[i]!;
      if (tg.kind === 'rise') continue;
      let d = Math.hypot(hx - tg.x, hz - tg.z);
      if (tg.kind === 'charge') {
        // A lane: how far he stands from its middle line.
        const ux = Math.sin(tg.yaw);
        const uz = Math.cos(tg.yaw);
        const along = Math.min(tg.len, Math.max(0, (hx - tg.x) * ux + (hz - tg.z) * uz));
        d = Math.hypot(hx - tg.x - ux * along, hz - tg.z - uz * along);
      }
      if (d < tg.r + 0.3) threat = 1;
    }
    veil.color(
      NEUTRAL.soot[0],
      NEUTRAL.soot[1],
      NEUTRAL.soot[2],
      VEIL_ALPHA * (1 - 0.6 * threat),
      0,
    );
    veil.shape(SHAPE_DISC, 0.85);
    veil.ground(hx, 0.11, hz, VEIL_R, VEIL_R, 0);
  };
  // Fence Line, Censer and Restless Hound draw themselves (wave4.ts) with these shared batches.
  const wave4 = createWave4(renderer, solidMat, {
    nails,
    glow,
    dark,
    basis,
    dust: (x, y, z, n) => emit(pDust, x, y, z, n),
    bone: (x, y, z, n) => emitLow(pBone, x, y, z, n),
  });
  solids.push(...wave4.solids);
  const quiet = (n: number, soft: number, floor: number) =>
    n <= soft ? 1 : Math.max(floor, soft / n);

  /**
   * A state's own mark, drawn over the crowd in the flash's colour: the wisp, the nail through
   * its ring, the flame or the epitaph lozenge (the HUD's four glyphs). A chain shows the mark it
   * spent, so the link reads as "that mark paid for this blow".
   */
  const glyph = (
    state: StateId | null,
    f: Flash,
    x: number,
    y: number,
    z: number,
    s: number,
    a: number,
  ) => {
    // In the state's own hue, not bleached: the colour is the message.
    top.color(f.r * 1.35, f.g * 1.35, f.b * 1.35, a, 1.2);
    switch (state) {
      case 'grave':
        top.shape(SHAPE_WISP, 0, 0.3, time * 5);
        top.bill(b, x, y, z, 0.8 * s, 1.6 * s);
        break;
      case 'pinned':
        // The nail through its ring (the HUD's Pinned glyph): a flat hoop low on a tall nail.
        top.shape(SHAPE_RING, 0.22, 0.2);
        top.bill(b, x, y - 0.22 * s, z, 0.62 * s, 0.26 * s);
        top.shape(SHAPE_BEAM, 0.8, 0.3, 0);
        top.bill(b, x, y, z, 0.2 * s, 0.95 * s);
        break;
      case 'candlelight':
        top.shape(SHAPE_FLAME, 0, 0.3);
        top.bill(b, x, y, z, 0.42 * s, 0.8 * s);
        break;
      case 'named':
        top.shape(SHAPE_SIGIL, 0, 0.25);
        top.bill(b, x, y, z, 0.5 * s, 0.65 * s);
        break;
      default:
        top.shape(SHAPE_STAR, 0, 0.9);
        top.bill(b, x, y, z, 0.6 * s, 0.6 * s, 0.4);
    }
  };

  const drawFlashes = () => {
    for (let i = 0; i < FLASHES; i++) {
      const f = flashes[i]!;
      if (f.t >= f.life) continue;
      const k = f.t / f.life;
      const fade = 1 - k;
      stats.flashes++;
      switch (f.kind) {
        case F_CHAIN: {
          stats.chains++;
          // The link, drawn over the crowd and whole from its first frame: a line in the spent
          // state's colour from the blow that cashed the mark in to the body that carried it. A
          // bright pulse runs down it to the target in CHAIN_TRAVEL seconds; then the line lets
          // go of the source and thins away. At the target the mark itself breaks (`glyph`).
          const dx = f.x - f.sx;
          const dz = f.z - f.sz;
          const dist = Math.hypot(dx, dz);
          const lift = 0.3 + dist * 0.14;
          const age = f.t;
          const linkLife = Math.min(f.life, 0.3 + 0.22 * f.size);
          const run = age / CHAIN_TRAVEL;
          const after = clamp01((age - CHAIN_TRAVEL) / (linkLife - CHAIN_TRAVEL));
          if (after < 1) {
            const tail = after * after * 0.92;
            const dim = 1 - after * after;
            const w = 0.24 * f.size * (1 - 0.5 * after);
            const SEG = 12;
            let px = f.sx + dx * tail;
            let pz = f.sz + dz * tail;
            let py = f.sy + (f.y - f.sy) * tail + Math.sin(tail * Math.PI) * lift;
            for (let s = 1; s <= SEG; s++) {
              const u = tail + (1 - tail) * (s / SEG);
              const qx = f.sx + dx * u;
              const qz = f.sz + dz * u;
              const qy = f.sy + (f.y - f.sy) * u + Math.sin(u * Math.PI) * lift;
              // The pulse: a bright stretch about a fifth of the line long, running to the target.
              const pd = (u - run) * 5;
              const pulse = Math.exp(-pd * pd);
              // Kept inside the state's hue: only the pulse itself runs hot.
              const lum = 1.1 + 0.9 * pulse;
              top
                .color(f.r * lum, f.g * lum, f.b * lum, (0.6 + 0.4 * pulse) * dim, 1.1 + pulse)
                .shape(SHAPE_BEAM, 0.5, 0.12 + 0.5 * pulse, 1);
              top.beam(b, px, py, pz, qx, qy, qz, w * (1 + 0.5 * pulse));
              px = qx;
              py = qy;
              pz = qz;
            }
            // The source answers: a small ring where the link leaves.
            const sr = 0.4 + 0.5 * clamp01(run) + 0.4 * after;
            const shu = hush(f.sx, f.sz, sr, 0.4);
            glow
              .color(f.r * 1.3, f.g * 1.3, f.b * 1.3, 0.8 * dim * shu, shu)
              .shape(SHAPE_RING, Math.min(0.5, 0.1 / sr), 0.12);
            glow.ground(f.sx, 0.07, f.sz, sr, sr, 0);
          }
          // The target: a short white crack as the pulse arrives, then the spent mark, large,
          // lifting off the body and fading. The mark is what says which state paid for this.
          const hit = (age - CHAIN_TRAVEL * 0.7) / 0.16;
          if (hit > 0 && hit < 1) {
            const hs = (1.5 - 0.8 * hit) * f.size;
            top.color(f.r * 1.6, f.g * 1.6, f.b * 1.6, 1 - hit, 1.4).shape(SHAPE_STAR, 0, 0.35);
            top.bill(b, f.x, f.y, f.z, hs, hs, 0.4);
          }
          const gs = f.size * (0.75 + 0.45 * Math.sqrt(k));
          glyph(f.state, f, f.x, 1.5 + 1.5 * k * f.size * 0.5, f.z, gs, Math.min(1, fade * 1.6));
          const r = (0.45 + 0.8 * Math.sqrt(k)) * f.size;
          const thu = hush(f.x, f.z, r, 0.4);
          glow.color(f.r * 1.3, f.g * 1.3, f.b * 1.3, 0.8 * fade * fade * thu, thu);
          ring(f.x, 0.07, f.z, r, 0.14, 0.12, 'mine');
          if (f.burst > 0) {
            stateColor[0] = f.r * 1.7;
            stateColor[1] = f.g * 1.7;
            stateColor[2] = f.b * 1.7;
            stateColor[3] = 1;
            stateEnd[0] = f.r;
            stateEnd[1] = f.g;
            stateEnd[2] = f.b;
            stateEnd[3] = 0;
            payoff = true;
            emit(pState, f.x, 1.1, f.z, f.burst);
            payoff = false;
            f.burst = 0;
          }
          if (f.light) addLight(f.x, 1.6, f.z, fcol(f), 2.2 * fade * f.size, 4.5 * f.size);
          break;
        }
        case F_RING: {
          // A thin line that opens out: its width is in metres, so a big ring stays a line.
          const r = (0.4 + 0.6 * Math.sqrt(k)) * f.size;
          const hu = hush(f.x, f.z, r, 0.35);
          glow.color(f.r * 1.6, f.g * 1.6, f.b * 1.6, fade * 0.8 * hu, 1.2 * hu);
          ring(f.x, f.y, f.z, r, 0.16, 0.3, 'mine');
          break;
        }
        case F_STAR: {
          const s = f.size * (0.6 + 0.6 * k);
          glow.color(f.r * 2.2, f.g * 2.2, f.b * 2.2, fade, 2).shape(SHAPE_STAR, 0, 1);
          glow.bill(b, f.x, f.y, f.z, s, s, k * 1.5);
          break;
        }
        case F_PILLAR: {
          // A thin shaft: whoever stands in it stays visible.
          const h = 5 * Math.min(1, k * 5);
          glow.color(f.r * 1.6, f.g * 1.6, f.b * 1.6, fade * 0.55, 1.4).shape(SHAPE_BEAM, 0.3, 0.5);
          glow.upright(b, f.x, f.y, f.z, 0.6 * f.size, h);
          if (f.light) addLight(f.x, 2, f.z, fcol(f), 2 * fade, 6);
          break;
        }
        case F_CROWN: {
          // Six tongues of tallow flame stand up in a ring and lean outward as they burn down;
          // motes climb a slow spiral out of the ring. The Warden stands clear in the middle.
          const r = 0.95 * f.size;
          const up = Math.min(1, k * 6);
          const tall = (1.1 + 0.5 * (1 - k)) * f.size * up;
          glow.color(f.r * 1.5, f.g * 1.5, f.b * 1.5, fade * 0.8, 0.5).shape(SHAPE_FLAME, 0, 0);
          for (let j = 0; j < 6; j++) {
            const q = (j / 6) * TAU + k * 1.2;
            glow.upright(b, f.x + Math.sin(q) * r, f.y, f.z + Math.cos(q) * r, 0.34 * f.size, tall);
          }
          glow.color(f.r * 1.8, f.g * 1.8, f.b * 1.8, fade * 0.9, 0.6).shape(SHAPE_DISC, 0.5);
          for (let j = 0; j < 8; j++) {
            const v = (k * 1.6 + j / 8) % 1;
            const q = v * TAU * 1.5 + (j & 1) * Math.PI;
            const rr = r * (1 - 0.4 * v);
            const s = 0.16 * f.size * (1 - v);
            glow.bill(
              b,
              f.x + Math.sin(q) * rr,
              0.3 + v * 3.2 * f.size,
              f.z + Math.cos(q) * rr,
              s,
              s,
            );
          }
          if (f.light) addLight(f.x, 1.5, f.z, fcol(f), 1.6 * fade, 6);
          break;
        }
        case F_COLUMN: {
          const h = 7 * Math.min(1, k * 3);
          glow.color(f.r * 1.6, f.g * 1.6, f.b * 1.6, fade * 0.7, 1.4).shape(SHAPE_BEAM, 0.5, 0.6);
          glow.upright(b, f.x, f.y, f.z, 0.9 * f.size, h);
          if (f.light) addLight(f.x, 2, f.z, fcol(f), 1.6 * fade, 6);
          break;
        }
        case F_DARK_RING: {
          const r = (0.5 + 0.5 * Math.sqrt(k)) * f.size;
          dark.color(0.01, 0.01, 0.015, fade * 0.85, 0).shape(SHAPE_DISC, 0.5);
          dark.ground(f.x, f.y, f.z, r, r, 0);
          break;
        }
        case F_PUFF: {
          // A kill. First a white crack and a soft grey cloud that swells and thins (not a glow,
          // so it reads as matter); then what is left: a smear of pale ash on the ground where
          // the body stood, fading over a second. No ring: twenty kills a second made twenty.
          const age = f.t;
          if (age < 0.09) {
            const cs = (0.7 + 0.5 * (age / 0.09)) * f.size;
            glow.color(f.r * 2, f.g * 2, f.b * 2, 1 - age / 0.09, 1.6).shape(SHAPE_STAR, 0, 1);
            glow.bill(b, f.x, f.y, f.z, cs, cs, 0.6);
          }
          // Wave 14 overdraw: the cloud is cut off where it has thinned to nothing (it is at its
          // widest then: the last third of its life was half its fragments), and the ash where
          // it has all but faded. Twenty kills a second in a front's crowd made these the most
          // fragments of any flash.
          if (age < PUFF_SECONDS * PUFF_CUT) {
            const pk = age / PUFF_SECONDS;
            const s = (0.7 + 1.0 * Math.sqrt(pk)) * f.size;
            const thin = 1 - smoothstep(PUFF_CUT - 0.2, PUFF_CUT, pk);
            dark
              .color(0.5, 0.48, 0.45, 0.55 * (1 - pk) * (1 - pk) * thin, 0)
              .shape(SHAPE_DISC, 0.95);
            dark.bill(b, f.x, f.y + 0.5 * pk, f.z, s, s);
          }
          const ash = 0.34 * Math.min(1, age * 6) * fade;
          if (ash < ASH_CUT) break;
          dark.color(0.34, 0.32, 0.3, ash, 0).shape(SHAPE_DISC, 0.7);
          dark.ground(
            f.x,
            0.022,
            f.z,
            0.52 * f.size,
            0.34 * f.size,
            hash01(Math.floor(f.x * 31 + f.z * 17)) * TAU,
          );
          break;
        }
        case F_HURT: {
          // Drawn over everything, at the Warden's feet (it follows them), on the attacker's side.
          // What bit him is not ours: the press never holds it.
          nearHush(false);
          const hx = heroX();
          const hz = heroZ();
          const yaw = Math.atan2(f.sx - hx, f.sz - hz);
          const r = WARDEN_RADIUS + 0.9 + 0.5 * k;
          dark.rgb(NEUTRAL.soot, 1, 0.7 * fade, 0).shape(SHAPE_ARC, 0.3, 0.3, 0.75);
          dark.ground(hx, 0.08, hz, r + 0.15, r + 0.15, yaw);
          // A blow from behind him (further from the camera) lays its arc where his body stands
          // in the picture: drawn depth-tested there, so he hides the arc and not the reverse.
          const over = (f.sx - hx) * b.bx + (f.sz - hz) * b.bz < 0 ? glow : top;
          over.rgb(NEUTRAL.danger, 2.6, fade, 1.6).shape(SHAPE_ARC, 0.22, 0.5, 0.7 * f.size);
          over.ground(hx, 0.09, hz, r, r, yaw);
          // Who did it, however close they stand: a tight ring closing on them, and a hot streak
          // from them to the Warden's edge, so a bite out of a crush has a visible owner.
          const d = Math.hypot(f.sx - hx, f.sz - hz);
          if (d > 0.4 && d < 16) {
            // (Never so wide that it crosses the Warden it is pointing away from.)
            const ar = Math.min((1.25 - 0.65 * k) * f.size, Math.max(0.45, d - 0.4));
            dark.rgb(NEUTRAL.soot, 1, 0.5 * fade, 0).shape(SHAPE_RING, 0.3, 0);
            dark.ground(f.sx, 0.085, f.sz, ar + 0.1, ar + 0.1, 0);
            top.rgb(NEUTRAL.danger, 1.8, fade, 1.1).shape(SHAPE_RING, 0.12, 0.3);
            top.ground(f.sx, 0.09, f.sz, ar, ar, 0);
            const ux = (f.sx - hx) / d;
            const uz = (f.sz - hz) / d;
            const e0 = Math.min(d, WARDEN_RADIUS + 0.25);
            // (Only from close by: a blow from across the yard has its own warning.)
            if (d - e0 > 0.3 && d < 4.5) {
              over.rgb(NEUTRAL.danger, 2.2, 0.9 * fade * fade, 1.4).shape(SHAPE_BEAM, 0.6, 0.7, 0);
              over.beam(b, f.sx, 1.0, f.sz, hx + ux * e0, 1.0, hz + uz * e0, 0.2 * f.size);
            }
          }
          nearHush(true);
          break;
        }
        case F_POP: {
          // A chain close behind another: only the spent mark, small, where it landed.
          glyph(f.state, f, f.x, f.y + 0.7 * k, f.z, f.size * (0.6 + 0.4 * k), fade);
          break;
        }
      }
    }
  };

  // State marks on the crowd: one instance list per mark type, never one draw per enemy. Each
  // state is one shape in one colour, the HUD's glyph for it, placed where a crowd cannot hide it.
  const drawEnemyMarks = (view: RunView) => {
    const e = view.enemies;
    const pinned = STATE_RGB.pinned;
    const named = STATE_RGB.named;
    const candle = STATE_RGB.candlelight;
    const grave = STATE_RGB.grave;
    bossSeen = false;
    // A few marks are drawn in full. In a crowd of them one in every few stays full, so you can
    // still pick single bodies out, and the rest shrink: the mass reads as "all pinned" by colour.
    const pinKeep = quiet(pinnedSeen, 10, 0.07);
    const candleKeep = quiet(candleSeen, 14, 0.25);
    const graveKeep = quiet(graveSeen, 14, 0.25);
    pinnedSeen = 0;
    candleSeen = 0;
    graveSeen = 0;
    for (let i = 0; i < e.count; i++) {
      const bits = e.states[i]!;
      const kind = e.kind[i]!;
      const phase = e.phase[i]!;
      if (kind === BOSS_KIND && phase !== 2) {
        bossSeen = true;
        bossX = e.x[i]!;
        bossZ = e.z[i]!;
      }
      if (bits === 0) continue;
      if (phase === 2) continue;
      const h = KIND_HEIGHT[kind] ?? 1.8;
      const rad = KIND_RADIUS[kind] ?? 0.5;
      const x = e.x[i]!;
      const z = e.z[i]!;
      const id = e.id[i]!;
      const ph = hash01(id);
      // Rising enemies grow their marks in.
      const grow = phase === 0 ? clamp01(e.phaseT[i]! * 2) : 1;
      // Elites and the Bell-Eater always carry full marks.
      const big = rad >= 0.9;
      // Toward the camera on the ground, so foot marks sit in front of their own body.
      let cx = b.ex - x;
      let cz = b.ez - z;
      const cl = Math.hypot(cx, cz) || 1;
      cx /= cl;
      cz /= cl;
      if (bits & STATE_BIT.candlelight) {
        // Standing in candlelight: one flame at the feet. The pool and its light do the rest.
        candleSeen++;
        const full = big || hash01(id * 5 + 2) < candleKeep;
        const fh = (0.62 + 0.08 * Math.sin(time * 9 + ph * 20)) * grow * (full ? 1 : 0.55);
        glow.rgb(candle, 1.9, full ? 0.95 : 0.6, full ? 1.2 : 0.5).shape(SHAPE_FLAME, 0, 0.5);
        glow.upright(
          b,
          x + cx * rad * 0.9 - cz * rad * 0.5,
          0,
          z + cz * rad * 0.9 + cx * rad * 0.5,
          fh * 0.5,
          fh,
        );
      }
      if (bits & STATE_BIT.pinned) {
        // Pinned is a held body, and the body says so itself: art frosts it blue, stops its walk
        // and drives a nail through it. Fx adds the shackle: a short blue arc biting the ground
        // in front of its feet. Only a few in a crowd also carry the tall nail, head clear above,
        // so single bodies can still be picked out; a field of those read as blue posts.
        pinnedSeen++;
        const full = big || hash01(id * 3 + 1) < pinKeep;
        if (full) {
          const ns = 1.45 * grow;
          nails.rgb(pinned, 1.1, 1, 0.22);
          nails.put(x, h + 0.05, z, ph * TAU, HALF_PI, 0, ns, ns, ns * 0.7);
        }
        if (full) {
          const r = rad + 0.22;
          glow.rgb(pinned, 1.5, 0.85 * grow, 0.7).shape(SHAPE_ARC, big ? 0.1 : 0.16, 0.2, 1.15);
          glow.ground(x, 0.06, z, r, r, Math.atan2(cx, cz));
        } else {
          // The rest of the crowd: a short bar across the front of the feet, a staple in the
          // ground. A strip, not a ring quad: a tenth of the fragments.
          const fx0 = x + cx * rad * 0.85;
          const fz0 = z + cz * rad * 0.85;
          const wx = -cz * rad * 0.95;
          const wz = cx * rad * 0.95;
          glow.rgb(pinned, 1.3, 0.6 * grow, 0.3).shape(SHAPE_BEAM, 0.4, 0.2, 0);
          glow.strip(fx0 - wx, fz0 - wz, fx0 + wx, fz0 + wz, 0.06, 0.1);
        }
      }
      if (bits & STATE_BIT.grave) {
        // Marked for the grave: a soul-green wisp circling it at chest height, its thread rising
        // past the head so a crowd cannot hide it.
        const a = time * 1.6 + ph * TAU;
        const wx = x + cx * rad * 0.5 + Math.sin(a) * (rad + 0.15);
        const wz = z + cz * rad * 0.5 + Math.cos(a) * (rad + 0.15);
        graveSeen++;
        const full = big || hash01(id * 7 + 3) < graveKeep;
        const ws = full ? 1 : 0.6;
        glow
          .rgb(grave, 1.9, (full ? 0.95 : 0.6) * grow, full ? 1.2 : 0.5)
          .shape(SHAPE_WISP, 0, 0.6, time * 4 + ph * TAU);
        glow.upright(b, wx, h * 0.45, wz, 0.75 * ws, 1.5 * ws);
      }
      if (bits & STATE_BIT.named) {
        // Named: the epitaph sigil over the head, drawn over the crowd, tied to its body by a
        // faint thread.
        const bob = Math.sin(time * 2.2 + ph * 7) * 0.1;
        const s = (0.85 + 0.3 * Math.min(1, rad)) * grow;
        const sy = h + 0.75 + s * 0.65 + bob;
        // Drawn over everything, so beside the Warden it burns low: a thick crowd (the Rite of
        // Salt's) with a ring of the Named round him stacked their sigils into a plate across him.
        top.rgb(named, 2, 0.35 + 0.65 * guard.away(x, z, 0.8, 3), 2).shape(SHAPE_SIGIL, 0, 0.5);
        top.bill(b, x, sy, z, s, s * 1.3);
        glow.rgb(named, 1.4, 0.4 * grow, 0.8).shape(SHAPE_BEAM, 0, 0);
        glow.beam(b, x, h * 0.6, z, x, sy - s * 0.6, z, 0.12);
      }
    }
  };

  const drawGround = (view: RunView, dtd: number) => {
    const gs = view.ground;
    let grave = 0;
    // Candles stand in clusters, so their rims stack: the more there are, the fainter each is.
    const rimQuiet = quiet(candlesSeen, 3, 0.15);
    candlesSeen = 0;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i]!;
      // Fade in over the first 0.25 s and out over the last 0.6 s.
      const age = g.life - g.ttl;
      const fade = clamp01(age * 4) * clamp01(g.ttl / Math.min(0.6, g.life * 0.3 || 0.6));
      const ph = hash01(g.id);
      const sc = g.state ? STATE_RGB[g.state] : null;
      switch (g.kind) {
        case 'grave': {
          const c = sc ?? STATE_RGB.grave;
          const sink = (1 - fade) * 0.25;
          mounds.color(1, 1, 1, 1, 0.05).put(g.x, -sink, g.z, ph * TAU, 0, 0, 0.9, 0.9, 0.9);
          const bob = Math.sin(time * 3 + ph * 20) * 0.12;
          // The same wisp the marked dead carry, rising from the mound.
          const near = hushAt(g.x, g.z, 0.5);
          glow
            .rgb(c, 2, 0.95 * fade * near, 1.8 * near)
            .shape(SHAPE_WISP, 0, 0.7, time * 3 + ph * TAU);
          glow.upright(b, g.x, 0.3 + bob, g.z, 0.6, 1.25);
          // No rim: a hundred graves made a hundred rings. The mound and its wisp are the mark.
          if (grave++ < 24) {
            setStateColor('grave', 2);
            emit(pMote, g.x, 0.6, g.z, rate(0, 3, dtd));
          }
          break;
        }
        case 'candle': {
          const c = sc ?? STATE_RGB.candlelight;
          const flick =
            0.88 + 0.12 * Math.sin(time * 17 + ph * 31) * Math.sin(time * 7.3 + ph * 11);
          candles.color(1, 1, 1, 1, 0.15).put(g.x, 0, g.z, ph * TAU, 0, 0, 1.4, 1.4, 1.4);
          candlesSeen++;
          const near = hushAt(g.x, g.z, 0.4);
          glow.rgb(c, 2.2, fade * near, 1.8 * near).shape(SHAPE_FLAME, 0, 0.9);
          glow.upright(b, g.x, 0.74, g.z, 0.26 * flick, 0.6 * flick);
          // The pool: a thin rim at the true reach of Candlelight, fainter the more candles there
          // are. No wash inside it: the candle's own light and the flames on the dead say enough,
          // and a stack of washes buried the hero.
          const hu = hush(g.x, g.z, g.r, 0.35);
          glow.rgb(c, 1.2, 0.36 * fade * rimQuiet * hu, 0.3 * hu);
          ring(g.x, 0.035, g.z, g.r, 0.06, 0, 'mine');
          break;
        }
        case 'plot': {
          // Broken earth, a rim in the state the hands leave (Pinned), bony hands poking up.
          // No dark floor under the whole plot (a big one blacked out a third of the screen and
          // the hero with it): the earth breaks only where each hand comes through.
          const rc = sc ?? NEUTRAL.bone;
          // The rim is the reach, and a plot is wide: a faint line, or several of them cross the
          // whole screen in blue.
          glow.rgb(rc, 0.9, 0.2 * fade, 0.12);
          ring(g.x, 0.04, g.z, g.r, 0.05, 0, 'mine');
          const n = Math.min(14, 3 + Math.floor(g.r * 2));
          for (let k = 0; k < n; k++) {
            const a = (ph + k / n) * TAU + k * 0.7;
            const rr = g.r * (0.25 + 0.6 * hash01(g.id * 13 + k));
            const reach = Math.sin(time * 2.5 + k * 1.9 + ph * 9);
            const up = (0.55 + 0.25 * reach) * fade - 0.4;
            dark.color(0.035, 0.025, 0.02, 0.8 * fade, 0).shape(SHAPE_DISC, 0.5);
            dark.ground(g.x + Math.sin(a) * rr, 0.02, g.z + Math.cos(a) * rr, 0.5, 0.5, 0);
            hands
              .color(1, 1, 1, 1, 0.08)
              .put(
                g.x + Math.sin(a) * rr,
                up,
                g.z + Math.cos(a) * rr,
                a,
                0.25 * reach,
                0.2,
                1,
                1,
                1,
              );
          }
          break;
        }
        case 'open-grave': {
          // A hole the dead climb out of until it is sealed. For this kind the rules put the
          // fraction still open in `ttl` (1 open, 0 sealed): the pit closes and a bone arc runs
          // round the standing ring as you seal it.
          const open = clamp01(g.ttl);
          const sealing = open < 0.999;
          const pit = 0.45 + 0.55 * open;
          dark.color(0.008, 0.006, 0.006, 0.95, 0).shape(SHAPE_DISC, 0.3);
          dark.ground(g.x, 0.02, g.z, 0.7 * pit, 1.2 * pit, ph * TAU);
          glow.rgb(NEUTRAL.ash, 0.9, 0.5, 0.15).shape(SHAPE_RING, 0.1, 0);
          glow.ground(g.x, 0.04, g.z, 0.75 * pit, 1.25 * pit, ph * TAU);
          // A cold breath out of the hole: this one is live.
          const breath = 0.5 + 0.5 * Math.sin(time * 2.4 + ph * 9);
          glow.rgb(NEUTRAL.ash, 0.7, (0.18 + 0.14 * breath) * open, 0.1).shape(SHAPE_BEAM, 0, 0);
          glow.upright(b, g.x, 0, g.z, 0.9, 1.6 + 0.5 * breath);
          // Where to stand to seal it (rules: within 1.4 m), and how far the sealing has got.
          const sr = 1.4;
          glow.rgb(NEUTRAL.bone, 0.9, sealing ? 0.5 : 0.28, 0.2);
          ring(g.x, 0.045, g.z, sr, 0.07, 0, 'mine');
          if (sealing) {
            const half = Math.max(0.06, Math.PI * (1 - open));
            glow.rgb(NEUTRAL.bone, 2, 0.95, 1.4).shape(SHAPE_ARC, 0.1, 0.8, half);
            glow.ground(g.x, 0.05, g.z, sr + 0.12, sr + 0.12, half);
            emit(pDust, g.x, 0.2, g.z, rate(4, 10, dtd));
          }
          mounds.color(1, 1, 1, 1, 0.03).put(g.x + 1.1, -0.1, g.z, ph * TAU, 0, 0, 0.7, 0.8, 0.6);
          break;
        }
        case 'trench': {
          const hasEnd = g.x2 !== undefined && g.z2 !== undefined;
          const halfW = Math.max(0.5, g.r * 0.35);
          if (hasEnd) {
            dark.color(0.01, 0.008, 0.008, 0.92 * fade, 0).shape(SHAPE_BEAM, 0);
            dark.strip(g.x, g.z, g.x2!, g.z2!, 0.02, halfW * 1.3);
          } else {
            dark.color(0.01, 0.008, 0.008, 0.92 * fade, 0).shape(SHAPE_DISC, 0.3);
            dark.ground(g.x, 0.02, g.z, g.r, g.r, ph * TAU);
          }
          const rc = sc ?? NEUTRAL.ash;
          const s = sc ? 1.4 : 0.9;
          glow
            .rgb(rc, s, 0.5 * fade, sc ? 0.7 : 0.15)
            .shape(SHAPE_RING, 0.08 / Math.max(0.5, g.r), 0);
          if (hasEnd) {
            glow.shape(SHAPE_BEAM, 0, 0);
            const dx = g.x2! - g.x;
            const dz = g.z2! - g.z;
            const l = Math.hypot(dx, dz) || 1;
            const px = (-dz / l) * halfW;
            const pz = (dx / l) * halfW;
            glow.strip(g.x + px, g.z + pz, g.x2! + px, g.z2! + pz, 0.04, 0.08);
            glow.strip(g.x - px, g.z - pz, g.x2! - px, g.z2! - pz, 0.04, 0.08);
          } else {
            ring(g.x, 0.04, g.z, g.r, 0.08, 0, 'mine');
          }
          break;
        }
        case 'fire-wall': {
          const c = sc ?? NEUTRAL.ember;
          const x2 = g.x2 ?? g.x;
          const z2 = g.z2 ?? g.z;
          const len = Math.hypot(x2 - g.x, z2 - g.z);
          glow.rgb(c, 0.9, 0.4 * fade, 0.4).shape(SHAPE_BEAM, 0, 0.2);
          glow.strip(g.x, g.z, x2, z2, 0.05, 0.4);
          const n = Math.max(2, Math.min(12, Math.ceil(len / 0.8)));
          for (let k = 0; k <= n; k++) {
            const u = k / n;
            const fl = 0.75 + 0.25 * Math.sin(time * 11 + k * 2.3 + ph * 10);
            glow.rgb(c, 1.2, 0.8 * fade, 1).shape(SHAPE_FLAME, 0, 0.5);
            glow.upright(b, g.x + (x2 - g.x) * u, 0, g.z + (z2 - g.z) * u, 0.45 * fl, 1.0 * fl);
          }
          if (particles) {
            const n2 = Math.min(4, rate(1, 10 * len * 0.2, dtd));
            for (let k = 0; k < n2; k++) {
              const u = hash01(Math.floor(time * 1000) + k);
              emit(pEmber, g.x + (x2 - g.x) * u, 0.6, g.z + (z2 - g.z) * u, 1);
            }
          }
          break;
        }
        default: {
          glow.rgb(sc ?? NEUTRAL.silver, 1.3, 0.5 * fade, 0.6);
          ring(g.x, 0.04, g.z, g.r, 0.08, 0, 'mine');
        }
      }
    }
  };

  const drawActor = (a: SkillActor, dtd: number) => {
    const kind = actorDraw(a.skill, a.part);
    const sc = a.scale > 0 ? a.scale : 1;
    switch (kind) {
      case 'spade': {
        // scale is a multiple of the base reach (ARC.reach, 3.2 m); 'swing-half' is the rank-3
        // swing, 90 degrees each side instead of 60. The blow lands on the whole sector as the
        // swing starts, so the sector's edge shows at once and the spade then sweeps through it.
        const reach = 3.2 * (a.scale > 0 ? a.scale : 1);
        const half = a.part === 'swing-half' ? Math.PI / 2 : Math.PI / 3;
        const t = clamp01(a.t);
        const ang = a.yaw - half + t * 2 * half;
        const fade = 1 - clamp01((t - 0.8) / 0.2);
        const len = reach * 0.98;
        spades
          .color(1, 1, 1, 1, 0.35)
          .put(a.x, 0.9, a.z, ang, 0.08, 1.2, len / 1.4, len / 1.4, len / 1.4);
        // The swept arc on the ground, bright at the spade's edge.
        const swept = t * half;
        const mid = a.yaw - half + swept;
        // In the spade's old bone and earth, never white-hot: the sweep, not a glare, says spade.
        const sp = skillTint(a.skill);
        glow.rgb(sp, 1.7, 0.75 * fade, 0.8).shape(SHAPE_ARC, 0.3, 0, Math.max(0.05, swept));
        glow.ground(a.x, 0.06, a.z, reach, reach, mid);
        glow.rgb(sp, 1, 0.5 * (1 - t), 0.3).shape(SHAPE_ARC, 0.03, 0, half);
        glow.ground(a.x, 0.055, a.z, reach, reach, a.yaw);
        const slot = slotFor(spadeSlots, spadeTrail, a.id, time, 0.22);
        if (slot >= 0) {
          spadeSlots.last[slot] = time;
          spadeTrail.push(slot, a.x + Math.sin(ang) * len, 0.9, a.z + Math.cos(ang) * len);
        }
        break;
      }
      case 'nail': {
        // A rust-iron spike, point first, with a short soot streak behind it and a hot point:
        // no glowing trail (the old silver trail made every volley a sheaf of white bars).
        const ny = a.y > 0 ? a.y : 1.1;
        const sy = Math.sin(a.yaw);
        const cy = Math.cos(a.yaw);
        const nc = skillTint(a.skill);
        nails
          .rgb(nc, 1.25, 1, 0.06)
          .put(a.x, ny, a.z, a.yaw, 0, time * 20, 1.4 * sc, 1.4 * sc, 1.3 * sc);
        dark.color(0.03, 0.025, 0.02, 0.4, 0).shape(SHAPE_BEAM, 0, 0);
        dark.beam(b, a.x - sy * 0.9, ny, a.z - cy * 0.9, a.x, ny, a.z, 0.1);
        glow.rgb(nc, 2.2, 0.8, 0.6).shape(SHAPE_STAR, 0, 0);
        glow.bill(b, a.x + sy * 0.35 * sc, ny, a.z + cy * 0.35 * sc, 0.32, 0.32, a.yaw);
        break;
      }
      case 'wheel': {
        // y is the wheel's radius (the hub's height). 'wheel-leap' is the same wheel jumping to
        // a pinned enemy: it burns hotter, in the same pale fire.
        const r = a.y > 0 ? a.y : 0.9 * sc;
        const leap = a.part === 'wheel-leap';
        const spin = -time * 9 - hash01(a.id) * TAU;
        // Dark iron and wood, lit by its own fire: a glowing white hoop rolling through the
        // Warden hid him. Near him the fire burns low.
        const wn = 0.35 + 0.65 * guard.away(a.x, a.z, 1, 4);
        if (a.skill === 'breaking-wheel') {
          // The Breaking Wheel is bare iron and wood with no fire: only the nail points round its
          // rim catch the light, small and hard, so the Warden stays plain beneath it.
          wheels.color(0.5, 0.46, 0.42, 1, 0).put(a.x, r, a.z, a.yaw, 0, 0, r * 2, r * 2, r * 2);
          const sy = Math.sin(a.yaw);
          const cy = Math.cos(a.yaw);
          for (let k = 0; k < 8; k++) {
            const q = spin + (k / 8) * TAU;
            const sq = Math.sin(q);
            const cq = Math.cos(q);
            // A glint at each spike tip, brightest on the upper rim where it faces the moon.
            const up = 0.35 + 0.65 * clamp01(cq * 0.5 + 0.5);
            glow.rgb(skillTint(a.skill), 2, 0.6 * up * wn, 0.45 * up * wn).shape(SHAPE_STAR, 0, 0);
            glow.bill(
              b,
              a.x + sy * sq * r * 1.08,
              r + cq * r * 1.08,
              a.z + cy * sq * r * 1.08,
              0.2,
              0.2,
            );
          }
          break;
        }
        wheels.color(0.75, 0.68, 0.62, 1, 0.08).put(a.x, r, a.z, a.yaw, 0, 0, r * 2, r * 2, r * 2);
        // Pale corpse-fire wreathing the rim (red would read as Named, orange as Candlelight).
        for (let k = 0; k < 5; k++) {
          const q = spin + (k / 5) * TAU;
          const fx = a.x + Math.cos(a.yaw) * 0 + Math.sin(a.yaw) * Math.sin(q) * r * 0.9;
          const fz = a.z + Math.cos(a.yaw) * Math.sin(q) * r * 0.9;
          const fy = r + Math.cos(q) * r * 0.9;
          glow
            .rgb(skillTint(a.skill), leap ? 1.8 : 1.35, 0.8 * wn, (leap ? 1.2 : 0.8) * wn)
            .shape(SHAPE_FLAME, 0, 0.15);
          glow.upright(b, fx, fy - 0.2, fz, 0.38 * r, 0.75 * r);
        }
        const slot = slotFor(fireSlots, fireTrail, a.id, time, 0.4);
        if (slot >= 0) {
          fireSlots.last[slot] = time;
          fireTrail.push(slot, a.x, 0.08, a.z);
        }
        emit(pCorpse, a.x, r, a.z, rate(2, 30 * wn, dtd));
        addLight(a.x, 1.2, a.z, TINT.corpse, 1.8, 3);
        break;
      }
      case 'bell': {
        const swing = Math.sin(a.t * TAU * 2) * 0.45 * (1 - a.t);
        // Hung well clear of the Warden's head, in dull pewter: a pale glowing bell sat on top
        // of him as a white ball. The halo is a thin hoop, not a cloud.
        const y = a.y > 0 ? a.y : WARDEN_HEIGHT + 1.3;
        const bz = skillTint(a.skill);
        // w14b: big enough to find at a glance. A dark backing gives the bronze its edge on any
        // ground, and two bronze sound-arcs beat out from its sides as it swings: a bell, rung.
        dark.color(0.02, 0.015, 0.01, 0.55, 0).shape(SHAPE_DISC, 0.55);
        dark.bill(b, a.x, y + 0.25 * sc, a.z, 1.7 * sc, 1.7 * sc);
        bells
          .rgb(bz, 1.35, 1, 0.1)
          .put(a.x, y, a.z, a.yaw, 0, swing, 1.05 * sc, 1.05 * sc, 1.05 * sc);
        glow.rgb(bz, 1.7, 0.55 * (1 - a.t * 0.5), 0.3).shape(SHAPE_RING, 0.1, 0);
        glow.bill(b, a.x, y + 0.3 * sc, a.z, 1.6 * sc, 1.6 * sc);
        const beat = Math.abs(Math.sin(a.t * TAU * 2));
        glow.rgb(bz, 1.8, 0.7 * beat * (1 - a.t * 0.6), 0.3);
        for (let side = -1; side <= 1; side += 2) {
          const off = (0.75 + 0.35 * beat) * sc * side;
          glow.shape(SHAPE_ARC, 0.22, 0, 0.7);
          glow.bill(
            b,
            a.x + b.rx * off,
            y + 0.2 * sc,
            a.z + b.rz * off,
            0.9 * sc,
            0.9 * sc,
            -side * 1.571,
          );
        }
        break;
      }
      case 'toll': {
        // t = radius / max radius, scale = the current radius. It starts on the Warden: it only
        // brightens once it has cleared them. An echo (from a Named enemy) is fainter.
        const t = clamp01(a.t);
        const r = Math.max(0.3, sc);
        const echo = a.part === 'echo';
        const fade = (1 - t) * (1 - t * t) * (echo ? 0.6 : 1);
        const clear = clamp01((r - 0.9) / 1.1);
        const hu = hush(a.x, a.z, r, 0.3);
        const tc = skillTint(a.skill);
        if (a.skill === 'ossuary-choir') {
          // A verse is sung, not rung: a loose ring of tallow notes drifting out, no line.
          const n = Math.min(28, Math.max(8, Math.round(r * 4)));
          const al = 0.85 * fade * clear * hu;
          if (al < 0.01) break;
          glow.rgb(tc, 2.2, al, 0.6 * hu).shape(SHAPE_DISC, 0.6);
          for (let k = 0; k < n; k++) {
            const q = ((k + 0.5 * (a.id & 1)) / n) * TAU + t * 0.6;
            const wob = 1 + 0.06 * Math.sin(k * 2.7 + time * 3);
            glow.ground(
              a.x + Math.sin(q) * r * wob,
              0.12,
              a.z + Math.cos(q) * r * wob,
              0.24,
              0.24,
              0,
            );
          }
          break;
        }
        // A bell's toll: a bronze double ripple, the bell's mouth and its echo a step behind. A
        // sound, not a wall: dashed and thinning as it goes, never white.
        glow.rgb(tc, 1.9, 0.9 * fade * clear * hu, 0.45 * hu);
        ring(a.x, 0.1, a.z, r, 0.12 + 0.1 * (1 - t), 0, 'mine');
        if (r > 1.2) {
          glow.rgb(tc, 1.2, 0.4 * fade * clear * hu, 0.2 * hu);
          ring(a.x, 0.1, a.z, r - 0.45, 0.06, 0, 'mine');
        }
        break;
      }
      case 'carve': {
        // Three crimson strokes cut one after another, then the epitaph rises over the target.
        const t = clamp01(a.t);
        const c = STATE_RGB.named;
        const y0 = 1.0 * sc;
        // The epitaph floats at the height the rules give (taller for elites).
        const sigilY = a.y > 0 ? a.y : 2.2 * sc;
        for (let k = 0; k < 3; k++) {
          const st = clamp01(t * 4 - k * 0.6);
          if (st <= 0) continue;
          const yy = y0 + 0.5 - k * 0.35;
          const w = 0.7 * sc;
          const ax = a.x - b.rx * w * 0.5;
          const az = a.z - b.rz * w * 0.5;
          glow.rgb(c, 2.2, 1 - t * 0.6, 2.2).shape(SHAPE_BEAM, 1, 1);
          glow.beam(
            b,
            ax,
            yy + 0.15,
            az,
            ax + b.rx * w * st,
            yy - 0.15 * st,
            az + b.rz * w * st,
            0.09,
          );
        }
        if (t > 0.4) {
          const s = clamp01((t - 0.4) / 0.4);
          top.rgb(c, 2.2, s, 2.2).shape(SHAPE_SIGIL, 0, 0.6);
          top.bill(b, a.x, sigilY + (1 - s) * -0.6, a.z, 0.95 * s, 1.25 * s);
        }
        break;
      }
      case 'coffin': {
        const y = a.y;
        const march = a.skill === 'funeral-march';
        // Pallbearers carry bare wood. The Funeral March carries it under a black pall with a
        // bronze border, and leaves a trodden path of bronze footfalls behind it (w14b): the
        // two processions told apart at a glance, by their cloth and their wake.
        if (march) coffins.color(0.28, 0.25, 0.24, 1, 0.04);
        else coffins.color(1, 1, 1, 1, 0.12);
        coffins.put(a.x, y, a.z, a.yaw, 0, 0, sc, sc, sc);
        // Its shadow on the ground, so its height reads.
        dark.color(0.0, 0.0, 0.0, 0.55, 0).shape(SHAPE_DISC, 0.6);
        dark.ground(a.x, 0.02, a.z, 0.8 * sc, 1.5 * sc, a.yaw);
        if (march) {
          const tc = skillTint(a.skill);
          const fx = Math.sin(a.yaw);
          const fz = Math.cos(a.yaw);
          // The pall's bronze hem along both long edges of the lid.
          glow.rgb(tc, 1.8, 0.8, 0.3).shape(SHAPE_BEAM, 0, 0);
          for (let side = -1; side <= 1; side += 2) {
            const ox = fz * side * 0.3 * sc;
            const oz = -fx * side * 0.3 * sc;
            glow.beam(
              b,
              a.x + ox - fx * 0.95 * sc,
              y + 0.32 * sc,
              a.z + oz - fz * 0.95 * sc,
              a.x + ox + fx * 0.95 * sc,
              y + 0.32 * sc,
              a.z + oz + fz * 0.95 * sc,
              0.07,
            );
          }
          // The trodden path: paired footfalls behind it, fading with distance.
          for (let j = 1; j <= 6; j++) {
            const d = 0.8 + j * 0.65;
            const al = 0.6 * (1 - j / 7);
            glow.rgb(tc, 1.5, al, 0.15).shape(SHAPE_DISC, 0.5);
            for (let side = -1; side <= 1; side += 2) {
              glow.ground(
                a.x - fx * d + fz * side * 0.5,
                0.05,
                a.z - fz * d - fx * side * 0.5,
                0.16,
                0.24,
                a.yaw,
              );
            }
          }
        }
        break;
      }
      case 'bearer': {
        const bob = Math.sin(time * 4 + hash01(a.id) * 10) * 0.08;
        // A hooded shade of grave ash under the coffin: a dark figure with a faint ash rim, no
        // glowing bar (the old pale smear read as one more white column).
        const y0 = (a.y > 0 ? a.y - 1 : 0) + bob;
        // w14b: a full-height figure with a lit rim, so four of them read as a crowd of mourners
        // and not as nothing; a pool of shadow under each one stands it on the ground.
        const tc = skillTint(a.skill);
        dark.color(0, 0, 0, 0.45, 0).shape(SHAPE_DISC, 0.6);
        dark.ground(a.x, 0.02, a.z, 0.55 * sc, 0.55 * sc, 0);
        glow.rgb(tc, 1.4, 0.7, 0.2).shape(SHAPE_FLAME, 0, 0);
        glow.upright(b, a.x, y0, a.z, 0.86 * sc, 2.05 * sc);
        dark.rgb(NEUTRAL.soot, 1, 0.85, 0).shape(SHAPE_FLAME, 0, 0);
        dark.upright(b, a.x, y0 + 0.04, a.z, 0.7 * sc, 1.9 * sc);
        // Two pale points in the hood: someone is under there.
        glow.rgb(tc, 2, 0.8, 0.4).shape(SHAPE_DISC, 0.5);
        glow.bill(b, a.x - b.rx * 0.08 * sc, y0 + 1.45 * sc, a.z - b.rz * 0.08 * sc, 0.07, 0.07);
        glow.bill(b, a.x + b.rx * 0.08 * sc, y0 + 1.45 * sc, a.z + b.rz * 0.08 * sc, 0.07, 0.07);
        break;
      }
      case 'slam': {
        const t = clamp01(a.t);
        const r = Math.max(0.4, sc * (0.3 + 0.7 * Math.sqrt(t)));
        const hu = hush(a.x, a.z, r, 0.3);
        // A ring of grave dust kicked out by the coffin's weight, in ash, not a white line.
        glow.rgb(skillTint(a.skill), 1.6, 0.75 * (1 - t) * hu, 0.35 * hu);
        ring(a.x, 0.08, a.z, r, 0.14, 0, 'mine');
        dark.color(0.02, 0.015, 0.01, 0.6 * (1 - t), 0).shape(SHAPE_DISC, 0.5);
        dark.ground(a.x, 0.03, a.z, r * 0.6, r * 0.6, 0);
        if (t < 0.25) {
          // The weight of it: a short white crack at the centre, dust and bone thrown out.
          const hit = 1 - t / 0.25;
          glow.rgb(skillTint(a.skill), 2, 0.7 * hit, 0.6).shape(SHAPE_STAR, 0, 0.2);
          glow.bill(b, a.x, 0.5, a.z, 1.3 * hit + 0.5, 1.3 * hit + 0.5, 0.4);
          emit(pDust, a.x, 0.2, a.z, rate(3, 60, dtd));
          emitLow(pBoneUp, a.x, 0.4, a.z, rate(9, 40, dtd));
        }
        break;
      }
      case 'raven': {
        const diving = a.t >= 0.5 && a.t < 1;
        const pitch = diving ? 0.7 : 0;
        const y = a.y > 0 ? a.y : 4;
        const flap = diving ? 0.9 : Math.sin(time * 14 + hash01(a.id) * 10) * 0.7;
        const s = 1.1 * sc;
        ravens.color(1, 1, 1, 1, 0).put(a.x, y, a.z, a.yaw, pitch, 0, s, s, s);
        wings.color(1, 1, 1, 1, 0).put(a.x, y + 0.03, a.z, a.yaw, pitch, flap, s, s, s);
        wings.color(1, 1, 1, 1, 0).put(a.x, y + 0.03, a.z, a.yaw, pitch, -flap, -s, s, s);
        dark.color(0, 0, 0, 0.35, 0).shape(SHAPE_DISC, 0.7);
        dark.ground(a.x, 0.02, a.z, 0.35 * s, 0.5 * s, a.yaw);
        // Black birds at night: a very faint moonlit haze behind and a pale eye keep them readable.
        glow.rgb(NEUTRAL.bone, 0.12, 0.4, 0.05).shape(SHAPE_DISC, 0.95);
        glow.bill(b, a.x, y, a.z, 1.6 * s, 1.1 * s);
        glow.rgb(NEUTRAL.bone, 2, 1, 1.2).shape(SHAPE_STAR, 0, 1);
        glow.bill(
          b,
          a.x + Math.sin(a.yaw) * 0.3 * s,
          y + 0.1,
          a.z + Math.cos(a.yaw) * 0.3 * s,
          0.25,
          0.25,
        );
        break;
      }
      case 'chorister': {
        const bob = Math.sin(time * 3 + a.id) * 0.1;
        const near = hushAt(a.x, a.z, 0.5);
        const y0 = Math.max(a.y, 0) + bob;
        // A hooded shade (dark), and its song: a tallow thread winding up from the mouth, which
        // swells on each note. No bright column.
        const sing = 0.5 + 0.5 * Math.abs(Math.sin(time * 4 + a.id));
        const tc = skillTint(a.skill);
        dark.rgb(NEUTRAL.soot, 1, 0.6, 0).shape(SHAPE_FLAME, 0, 0);
        dark.upright(b, a.x, y0, a.z, 0.7 * sc, 1.8 * sc);
        // The singing mouth: an open tallow "O" that swells on each note, and the song winding
        // up out of it.
        const mo = (0.42 + 0.16 * sing) * sc;
        glow.rgb(tc, 1.8, 0.9 * near, 0.5 * near).shape(SHAPE_RING, 0.28, 0);
        glow.bill(b, a.x, 1.4 * sc + y0, a.z, mo, mo * 1.2);
        glow.rgb(tc, 1.5, 0.75 * sing * near, 0.5 * near).shape(SHAPE_WISP, 0, 0, time * 2 + a.id);
        glow.upright(b, a.x, 1.55 * sc + y0, a.z, 0.6 * sc, 1.4 * sc);
        break;
      }
      case 'fence':
      case 'censer':
      case 'smoke':
      case 'hound':
        wave4.draw(kind, a, dtd, time);
        break;
      case 'pit':
        vows.pit(a, time, dtd);
        break;
      case 'swarm':
        vows.swarm(a, time);
        break;
      default: {
        // An unknown part still shows: a glowing shape at the actor.
        const y = a.y > 0 ? a.y : 1;
        glow.rgb(TINT.bone, 1, 0.5, 0.6).shape(SHAPE_DISC, 0.8);
        glow.bill(b, a.x, y, a.z, 0.6 * sc, 0.6 * sc);
        glow.rgb(TINT.bone, 1.8, 0.8, 1).shape(SHAPE_STAR, 0, 0);
        glow.bill(b, a.x, y, a.z, 0.9 * sc, 0.9 * sc, time);
      }
    }
  };

  /**
   * One enemy warning, drawn as the rules describe it: the exact area, on soot so it reads on any
   * ground, in the warning colour with a solid rim (never mixed to white, so it never reads as the
   * hero's pale). The fill closes in from the rim and the whole shape brightens as it fills: it
   * lands when the fill meets in the middle.
   */
  const hazardDraw: HazardDraw = {
    glow,
    top,
    dark,
    stones,
    hands,
    time: 0,
    dust: (x, y, z, n) => emit(pDust, x, y, z, n),
  };
  /**
   * A charge lane's outline in the `top` batch (set `SHAPE_WARN_LINE` first): its two
   * long edges and its two ends, each a line just inside the lane's edge, where the lane shape's
   * own rim lies.
   */
  const laneLine = (ax: number, az: number, bx: number, bz: number, r: number) => {
    const len = Math.hypot(bx - ax, bz - az) || 1e-4;
    const fx = (bx - ax) / len;
    const fz = (bz - az) / len;
    const o = r - LANE_LINE_IN;
    const sx = fz * o;
    const sz = -fx * o;
    const ex = fx * LANE_LINE_IN;
    const ez = fz * LANE_LINE_IN;
    top.strip(ax + sx, az + sz, bx + sx, bz + sz, 0.05, LANE_LINE);
    top.strip(ax - sx, az - sz, bx - sx, bz - sz, 0.05, LANE_LINE);
    top.strip(ax + sx + ex, az + sz + ez, ax - sx + ex, az - sz + ez, 0.05, LANE_LINE);
    top.strip(bx + sx - ex, bz + sz - ez, bx - sx - ex, bz - sz - ez, 0.05, LANE_LINE);
  };

  const drawTelegraph = (tg: Telegraph, dtd: number) => {
    const k = clamp01(tg.t);
    const hot = 0.85 + 0.75 * k * k;
    const d = WARN;
    // The same outline again over everything, so a crowd standing on the warning cannot hide
    // it. It beats faster as the blow comes: slow at first, a hard flicker in the last third.
    const beat = 0.5 + 0.5 * Math.sin(time * (8 + 22 * k * k));
    const over = (0.3 + 0.5 * k) * (0.6 + 0.4 * beat);
    // The Bell-Eater's blow lands: the ground takes it even when the Warden is not there.
    if (
      k >= 0.97 &&
      tg.kind !== 'rise' &&
      bossSeen &&
      Math.hypot(tg.x - bossX, tg.z - bossZ) < 3 &&
      tg.r >= 1.2 &&
      landed.indexOf(tg.id) < 0
    ) {
      landed[landedNext] = tg.id;
      landedNext = (landedNext + 1) % landed.length;
      weight.land(WEIGHT.bossLand, heroX() - tg.x, heroZ() - tg.z);
    }
    switch (tg.kind) {
      case 'cleave': {
        // Wave 14 overdraw: the fill and its underlay sit on a quad that holds only the sector
        // (a 120° cleave on its whole 2r square shaded 2.3 times what it lit), and the outline
        // over the crowd is drawn as lines, as the slam's is.
        dark.rgb(NEUTRAL.soot, 1, 0.78, 0);
        dark.sector(tg.x, 0.025, tg.z, tg.r, tg.yaw, tg.arc, 1, -1);
        glow.rgb(d, hot, 0.9, 0.9 * hot);
        glow.sector(tg.x, 0.05, tg.z, tg.r, tg.yaw, tg.arc, k, WARN_CORE);
        top.rgb(d, 1.2, over, 0.8).shape(SHAPE_WARN_LINE, 0.5, WARN_CORE, 1);
        top.sectorLine(tg.x, 0.05, tg.z, tg.r * 0.955, tg.r, tg.yaw, tg.arc, WARN_LINE);
        break;
      }
      case 'slam': {
        dark.rgb(NEUTRAL.soot, 1, 0.78, 0).shape(SHAPE_SECTOR, 1, -1, WHOLE);
        dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
        glow.rgb(d, hot, 0.9, 0.9 * hot).shape(SHAPE_SECTOR, k, WARN_CORE, WHOLE);
        glow.ground(tg.x, 0.05, tg.z, tg.r, tg.r, 0);
        top.rgb(d, 1.2, over, 0.8).shape(SHAPE_BEAM, 0.5, WARN_CORE, 1);
        top.ringLine(tg.x, 0.05, tg.z, tg.r * 0.955, 0.035 * tg.r * 3);
        break;
      }
      case 'charge': {
        const bx = tg.x + Math.sin(tg.yaw) * tg.len;
        const bz = tg.z + Math.cos(tg.yaw) * tg.len;
        const w = (2 * tg.r) / Math.max(0.1, tg.len);
        dark.rgb(NEUTRAL.soot, 1, 0.78, 0).shape(SHAPE_LANE, 1, -1, w);
        dark.strip(tg.x, tg.z, bx, bz, 0.025, tg.r);
        glow.rgb(d, hot, 0.9, 0.9 * hot).shape(SHAPE_LANE, k, WARN_CORE, w);
        glow.strip(tg.x, tg.z, bx, bz, 0.05, tg.r);
        // Over the crowd, only its outline, as lines: the lane's whole strip shaded ten times
        // the fragments its rim lit (wave 14 overdraw).
        top.rgb(d, 1.2, over, 0.8).shape(SHAPE_WARN_LINE, 0.5, WARN_CORE, 1);
        laneLine(tg.x, tg.z, bx, bz, tg.r);
        break;
      }
      case 'toll': {
        // Wound up, the whole circle it will cross shows and fills. Then the toll itself goes
        // out: a hot band, as wide as the part that hurts, and the circle's rim stays so you can
        // see where it stops.
        const tolling = tg.t >= 1 && tg.grow > 0;
        if (!tolling) {
          dark.rgb(NEUTRAL.soot, 1, 0.34, 0).shape(SHAPE_SECTOR, 1, -1, WHOLE);
          dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
          // Its rim at 0.6: the toll is the Bell-Eater's own blow, and must out-shout every mark
          // of ours at the boss (hero.ts BOSS_OWN_LOUD) from the moment it shows.
          glow.rgb(d, hot, 0.6, 0.5 * hot).shape(SHAPE_SECTOR, k, WARN_CORE, WHOLE);
          glow.ground(tg.x, 0.05, tg.z, tg.r, tg.r, 0);
          top.rgb(d, 1.1, over * 0.7, 0.6).shape(SHAPE_BEAM, 0.5, WARN_CORE, 1);
          top.ringLine(tg.x, 0.05, tg.z, tg.r * 0.955, 0.3);
        } else {
          // The toll itself: the band that hurts, as wide as it hurts, drawn as a line so the
          // ground inside it is left alone, and once more over the crowd.
          const left = 1 - clamp01(tg.grow / Math.max(0.1, tg.r));
          glow.rgb(d, 1, 0.3 + 0.4 * left, 0.4).shape(SHAPE_BEAM, 0.5, WARN_CORE, 1);
          glow.ringLine(tg.x, 0.05, tg.z, tg.r, 0.2);
          const g = Math.max(0.3, tg.grow);
          dark.rgb(NEUTRAL.soot, 1, 0.6, 0).shape(SHAPE_BEAM, 0, 0, 1);
          dark.ringLine(tg.x, 0.03, tg.z, g - 0.2, 0.7);
          glow.rgb(d, 1.5, 0.9, 1.1).shape(SHAPE_BEAM, 0.2, WARN_CORE, 1);
          glow.ringLine(tg.x, 0.06, tg.z, g - 0.2, 0.5);
          top.rgb(d, 1.3, 0.55, 0.9).shape(SHAPE_BEAM, 0.5, WARN_CORE, 1);
          top.ringLine(tg.x, 0.06, tg.z, g - 0.2, 0.3);
        }
        break;
      }
      case 'stone':
      case 'earth': {
        hazardDraw.time = time;
        if (tg.kind === 'stone') drawStone(tg, hazardDraw);
        else drawEarth(tg, hazardDraw);
        break;
      }
      case 'rise': {
        // Not a blow: the earth where the dead are about to climb out. It marks an elite rising,
        // and the 2 s warning of a scripted surround (w13 fronts: 12 marks in a ring round the
        // hero at 5:45 and 9:00, each r = 1). A ring that tightens onto a dark patch (nothing
        // fills, so it does not read as an attack), closed when they stand up. One of theirs, so
        // in the warning colour, never the hero's pale.
        dark.rgb(NEUTRAL.soot, 1, 0.75, 0).shape(SHAPE_DISC, 0.4);
        dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
        glow.rgb(WARN, 1, 0.7, 0.5);
        ring(tg.x, 0.05, tg.z, tg.r, 0.08, WARN_CORE, 'warn');
        const r2 = tg.r * (2.4 - 1.4 * k);
        glow.rgb(WARN, 1.3, 0.3 + 0.6 * k, 0.8);
        ring(tg.x, 0.05, tg.z, r2, 0.09, WARN_CORE, 'warn');
        emit(pDust, tg.x, 0.2, tg.z, rate(5, 8, dtd));
        break;
      }
    }
  };

  /** A jagged bolt from a to b: four kinked beams, re-kinked 24 times a second. */
  const bolt = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    seed: number,
    alpha: number,
  ) => {
    let px = ax;
    let py = ay;
    let pz = az;
    for (let s = 1; s <= 4; s++) {
      const u = s / 4;
      const j = s === 4 ? 0 : 0.7;
      const qx = ax + (bx - ax) * u + (hash01(seed + s) - 0.5) * j;
      const qy = ay + (by - ay) * u + (hash01(seed + s + 50) - 0.5) * j;
      const qz = az + (bz - az) * u + (hash01(seed + s + 99) - 0.5) * j;
      glow.rgb(NEUTRAL.yard, 2.2, alpha, 2).shape(SHAPE_BEAM, 1, 0.25, 1);
      glow.beam(b, px, py, pz, qx, qy, qz, 0.12);
      px = qx;
      py = qy;
      pz = qz;
    }
  };

  /**
   * Shrines and what they give. A shrine that can be used carries a small standing light in its
   * own neutral (font silver, pyre pale fire, storm cold white) and a ring at the distance you
   * must step to; a spent one shows how far it has refilled. The pyre's beam and the storm's
   * arcs come from the view, as does the time each has left on the hero.
   */
  const drawShrines = (view: RunView, dtd: number) => {
    const hx = view.hero.x;
    const hz = view.hero.z;
    // Every shrine is one family (signature.ts SHRINE_SIGNATURE): the yard sigil on the ground,
    // slowly turning, a thin column of the yard's cyan standing out of it, and the shrine's own
    // sign at the top of the column (a font's drop, a pyre's cold flame, a storm's star). No
    // skill is drawn with the sigil, the column or this cyan, so "the yard gave me this" reads
    // apart from "my skill did this".
    const c = NEUTRAL.yard;
    for (let i = 0; i < view.shrines.length; i++) {
      const s = view.shrines[i]!;
      const ready = s.ready01 >= 1;
      const pulse = 0.5 + 0.5 * Math.sin(time * 2 + i * 2.1);
      const spin = time * 0.25 + i;
      if (ready) {
        glow.rgb(c, 1.3, 0.5 + 0.25 * pulse, 0.5).shape(SHAPE_RUNE, 0.3, 0, 6);
        glow.ground(s.x, 0.05, s.z, 1.6, 1.6, spin);
        glow.rgb(c, 1, 0.22 + 0.12 * pulse, 0.3).shape(SHAPE_BEAM, 0, 0);
        glow.upright(b, s.x, 0, s.z, 0.32, 3.2);
        if (s.kind === 'pyre') {
          const fl = 0.85 + 0.15 * Math.sin(time * 11 + i);
          glow.rgb(c, 1.6, 0.9, 1).shape(SHAPE_FLAME, 0, 0.2);
          glow.upright(b, s.x, 2.6, s.z, 0.5 * fl, 1 * fl);
        } else if (s.kind === 'storm') {
          glow.rgb(c, 1.8, 0.6 + 0.4 * pulse, 1.2).shape(SHAPE_STAR, 0, 0.3);
          glow.bill(b, s.x, 3.1, s.z, 1, 1, time * 0.7);
        } else {
          // The font's sign: a still, round bead of well-water.
          glow.rgb(c, 1.6, 0.7 + 0.3 * pulse, 0.9).shape(SHAPE_DISC, 0.5);
          glow.bill(b, s.x, 3.1, s.z, 0.55, 0.55);
        }
      } else {
        // Spent: the sigil faint and still, and an arc that closes round it as it refills.
        glow.rgb(c, 0.8, 0.18, 0.05).shape(SHAPE_RUNE, 0.1, 0, 6);
        glow.ground(s.x, 0.05, s.z, 1.6, 1.6, i);
        const half = Math.max(0.05, Math.PI * clamp01(s.ready01));
        glow.rgb(c, 0.9, 0.35, 0.1).shape(SHAPE_ARC, 0.06, 0, half);
        glow.ground(s.x, 0.05, s.z, 1.85, 1.85, half);
      }
    }
    for (let i = 0; i < view.shrineFx.length; i++) {
      const f = view.shrineFx[i]!;
      if (f.kind === 'beam') {
        // The pyre burns an elite: one unbroken beam of the yard's cold fire from the shrine to
        // its chest, thinning as its four seconds run out.
        const fl = 0.85 + 0.15 * Math.sin(time * 31);
        const w = (0.45 - 0.22 * clamp01(f.t)) * fl;
        glow.rgb(c, 1.6, 0.85, 1.6).shape(SHAPE_BEAM, 0.6, 0.3, 1);
        glow.beam(b, f.x, 2.6, f.z, f.x2, 1.6, f.z2, w);
        glow.rgb(c, 2, 0.6, 1).shape(SHAPE_RUNE, 0.4, 0, 6);
        glow.bill(b, f.x2, 1.6, f.z2, 1.4 * fl, 1.4 * fl, time * 1.5);
        emit(pYard, f.x2, 1.4, f.z2, rate(6, 30, dtd));
        addLight(f.x2, 1.8, f.z2, c, 2.2 * fl, 5);
      } else {
        // The storm on the hero: an arc jumps from the Warden to one of the dead, and is gone.
        const fade = 1 - clamp01(f.t);
        bolt(
          f.x,
          WARDEN_HEIGHT * 0.65,
          f.z,
          f.x2,
          1.1,
          f.z2,
          Math.floor(time * 24) + f.id * 7,
          fade,
        );
        glow.rgb(c, 2, fade, 1.6).shape(SHAPE_STAR, 0, 0.3);
        glow.bill(b, f.x2, 1.1, f.z2, 1.1, 1.1, f.id);
        if (f.t < 0.2) emitLow(pYard, f.x2, 1.1, f.z2, 4);
        addLight(f.x2, 1.5, f.z2, c, 2 * fade, 4);
      }
    }
    // A shrine's gift the hero carries, and how long is left: a quiet mark from the yard. A small
    // sigil at his feet, a little wider than his own mark, its arc running down, with the
    // shrine's sign (the storm's star, the pyre's flame) riding round it. Held back in a press.
    if (view.stormT > 0 || view.pyreT > 0) {
      const r = WARDEN_RADIUS + 0.85;
      const q = 1 - 0.5 * press * (pressOn ? 1 : 0);
      glow.rgb(c, 1, 0.3 * q, 0.15 * q).shape(SHAPE_RUNE, 0.05, 0, 6);
      glow.ground(hx, 0.05, hz, r, r, -time * 0.5);
      for (let g = 0; g < 2; g++) {
        const t = g === 0 ? view.stormT / STORM_SECONDS : view.pyreT / PYRE_SECONDS;
        if (t <= 0) continue;
        const rr = r + 0.15 + 0.2 * g;
        const half = Math.max(0.05, Math.PI * clamp01(t));
        glow.rgb(c, 1.2, 0.6 * q, 0.4 * q).shape(SHAPE_ARC, 0.08, 0, half);
        glow.ground(hx, 0.06, hz, rr, rr, half);
        const a = time * 2.5 + g * Math.PI;
        const sx = hx + Math.sin(a) * rr;
        const sz = hz + Math.cos(a) * rr;
        if (g === 0) {
          glow.rgb(c, 1.8, 0.8 * q, 0.8 * q).shape(SHAPE_STAR, 0, 0.2);
          glow.bill(b, sx, WARDEN_HEIGHT * 0.55, sz, 0.42, 0.42, a);
        } else {
          glow.rgb(c, 1.6, 0.8 * q, 0.7 * q).shape(SHAPE_FLAME, 0, 0.2);
          glow.upright(b, sx, WARDEN_HEIGHT * 0.4, sz, 0.22, 0.42);
        }
      }
    }
  };

  /**
   * The Bell-Eater. Risen, a slow bone ring marks the ground it owns. Enraged (below half life)
   * it smokes: soot pours off it, hot ash rises through the soot and a hard white ring beats at
   * its feet twice as fast. The warnings stay the same shape, so what you learned still holds.
   */
  const drawBoss = (view: RunView, dtd: number) => {
    if (!bossSeen || view.bossPhase <= 0) return;
    const rad = KIND_RADIUS[BOSS_KIND] ?? 1.6;
    const h = KIND_HEIGHT[BOSS_KIND] ?? 4.5;
    const rage = view.bossPhase >= 2;
    const beat = (time * (rage ? 2.2 : 0.8)) % 1;
    const r = rad + 0.4 + beat * (rage ? 1.6 : 1.0);
    // Its ground is theirs: the warning colour, faint while calm, hard and fast in rage.
    glow.rgb(WARN, rage ? 1.6 : 1, (rage ? 0.9 : 0.45) * (1 - beat), rage ? 1.4 : 0.3);
    ring(bossX, 0.05, bossZ, r, rage ? 0.14 : 0.08, WARN_CORE, 'warn');

    // The hide. It lets only so much through a second: an iron band round its feet shows how
    // much it will still take, and empties as you cut. Spent, the band shuts into a dull closed
    // ring, and every blow it turns rings off it: a flat iron flash on the body and sparks that
    // bounce away, so "no damage" is seen, not guessed.
    const hide = clamp01(view.bossHide01 ?? 1);
    const absorbT = view.bossAbsorbT ?? 99;
    const hr = rad + 0.55;
    const half = Math.max(0.04, Math.PI * hide);
    glow.rgb(NEUTRAL.bone, 1.5, 0.85, 0.9).shape(SHAPE_ARC, 0.07, 0.5, half);
    glow.ground(bossX, 0.07, bossZ, hr, hr, half);
    glow.rgb(NEUTRAL.ash, hide < 0.08 ? 1.3 : 0.7, hide < 0.08 ? 0.8 : 0.35, 0.05);
    ring(bossX, 0.065, bossZ, hr - 0.07, 0.05, 0, 'warn');
    if (absorbT < 0.35) {
      const u = absorbT / 0.35;
      // A plate of dull iron light across its chest, facing you, gone in a third of a second.
      const pw = rad * (1.7 + 0.9 * u);
      const phh = h * (0.6 + 0.25 * u);
      top.rgb(NEUTRAL.ash, 1.6, 0.45 * (1 - u) * (1 - u), 0.2).shape(SHAPE_DISC, 0.25);
      top.bill(b, bossX, h * 0.5, bossZ, pw, phh);
      top.rgb(NEUTRAL.ash, 2.6, 0.95 * (1 - u), 0.6).shape(SHAPE_RING, 0.14, 0.3);
      top.bill(b, bossX, h * 0.5, bossZ, pw, phh);
      if (absorbT < hideT) emit(pClang, bossX, h * 0.55, bossZ, 14);
    }
    hideT = absorbT;
    if (!rage) return;
    // Rage: the ground under it stays scorched, so the change is seen even between beats.
    dark.rgb(NEUTRAL.soot, 1, 0.55, 0).shape(SHAPE_DISC, 0.5);
    dark.ground(bossX, 0.03, bossZ, rad + 2.2, rad + 2.2, 0);
    glow.rgb(WARN, 1.4, 0.5 + 0.3 * Math.sin(time * 13), 0.9);
    ring(bossX, 0.045, bossZ, rad + 2.2, 0.1, WARN_CORE, 'warn');
    for (let k = 0; k < 5; k++) {
      // Soot billowing up its body: five puffs, each rising and thinning in turn.
      const u = (time * 0.55 + k / 5) % 1;
      const a = k * 2.4 + Math.floor(time * 0.55 + k / 5) * 1.7;
      const s = 1.4 + 2.2 * u;
      dark.rgb(NEUTRAL.soot, 1, 0.55 * (1 - u) * Math.min(1, u * 6), 0).shape(SHAPE_DISC, 0.95);
      dark.bill(
        b,
        bossX + Math.sin(a) * rad * 0.7,
        h * (0.35 + 0.95 * u),
        bossZ + Math.cos(a) * rad * 0.7,
        s,
        s,
      );
    }
    emit(pSoot, bossX, h * 0.5, bossZ, rate(7, 26, dtd));
    addLight(bossX, h * 0.6, bossZ, WARN, 1.6 + 0.5 * Math.sin(time * 13), 7);
  };

  /**
   * The night's tier (each exit you stay past adds one). When it rises, one dark ring and one
   * ash ring go out from the hero; after that ash falls round the hero, thicker with each tier.
   */
  const drawTier = (view: RunView, dtd: number) => {
    if (lastTier >= 0 && view.tier > lastTier) {
      flash(F_DARK_RING, view.hero.x, 0.04, view.hero.z, 1.6, NEUTRAL.soot, 9);
      flash(F_RING, view.hero.x, 0.06, view.hero.z, 1.2, NEUTRAL.ash, 11);
    }
    lastTier = view.tier;
    if (view.tier <= 0) return;
    const n = rate(8, Math.min(3, view.tier) * 4, dtd);
    for (let k = 0; k < n; k++) {
      const a = hash01(Math.floor(time * 977) + k) * TAU;
      const d = 3 + hash01(Math.floor(time * 613) + k * 5) * 9;
      emitLow(pDust, view.hero.x + Math.sin(a) * d, 0.3, view.hero.z + Math.cos(a) * d, 1);
    }
  };

  const drawShards = (view: RunView) => {
    const s = view.shards;
    const hx = view.hero.x;
    const hz = view.hero.z;
    for (let i = 0; i < s.count; i++) {
      const x = s.x[i]!;
      const z = s.z[i]!;
      const ph = hash01(i * 7919 + Math.floor(x * 10));
      const y = 0.45 + Math.sin(time * 3 + ph * 20) * 0.08;
      // A shard that has gathered others is bigger and brighter: worth walking to.
      const worth = Math.min(1, Math.log2(Math.max(1, s.xp[i]!)) / 6);
      // Quiet on the ground (small and dim), bright the moment it starts for you.
      // A shard flying home shrinks and cools as it reaches the Warden: dozens arriving at once
      // were a white blob on top of him.
      const near = guard.away(x, z, 0.5, 2.6);
      const home = s.homing[i] ? 1 : 0;
      // Rite of the Quiet Hour: over its last seconds a left shard shrinks and gutters out.
      const fade = s.fade ? Math.max(0, (s.fade[i]! - 0.5) * 2) : 0;
      const gutter = fade > 0 ? (1 - fade) * (0.55 + 0.45 * Math.sin(time * (9 + 18 * fade))) : 1;
      const size =
        (0.34 + 0.5 * worth + 0.12 * home) * (home ? 0.35 + 0.65 * near : 1) * (1 - 0.55 * fade);
      shards
        .rgb(
          NEUTRAL.shard,
          (0.3 + 0.8 * worth + 0.9 * home * near) * gutter,
          1,
          0.04 + 0.3 * home * near,
        )
        .put(x, y + 0.2 * worth, z, time * (2 + 6 * home) + ph * TAU, 0, 0, size, size, size);
      if (s.homing[i] && near > 0.5) {
        // A short tail behind it toward where it came from (away from the hero): a mote on its
        // way, not a bar. A 1.4 m white-hot streak on every homing shard was most of the late
        // night's "white bars" (w14).
        const dx = x - hx;
        const dz = z - hz;
        const l = Math.hypot(dx, dz) || 1;
        glow.rgb(NEUTRAL.shard, 1, 0.4, 0.5).shape(SHAPE_BEAM, 0, 0);
        glow.beam(b, x, y, z, x + (dx / l) * 0.6, y, z + (dz / l) * 0.6, 0.08);
      }
    }
  };

  /** Candles nearest the hero get the remaining point lights. */
  const candleLights = (view: RunView) => {
    let taken = 0;
    while (lightsUsed < FX_LIGHTS) {
      let best = -1;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = 0; i < view.ground.length; i++) {
        const g = view.ground[i]!;
        if (g.kind !== 'candle') continue;
        let used = false;
        for (let k = 0; k < taken; k++) if (candleTaken[k] === i) used = true;
        if (used) continue;
        const d = (g.x - view.hero.x) ** 2 + (g.z - view.hero.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      if (best < 0) break;
      candleTaken[taken++] = best;
      const g = view.ground[best]!;
      const fade = g.life > 0 ? clamp01(g.ttl / Math.min(0.6, g.life)) : 1;
      const fl = 0.9 + 0.1 * Math.sin(time * 17 + best);
      addLight(g.x, 1.1, g.z, STATE_RGB.candlelight, 1.4 * fade * fl, g.r * 1.1 + 0.5, false);
    }
  };

  /** Swap fx's lights into the frame's light set: remove last frame's, add this frame's. */
  const applyLights = (frame: Frame) => {
    const ls = frame.lights;
    const pts = ls.points;
    let w = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      let mine = false;
      for (let k = 0; k < FX_LIGHTS; k++) if (lights[k] === p) mine = true;
      if (!mine) pts[w++] = p;
    }
    pts.length = w;
    for (let k = 0; k < lightsUsed && pts.length < MAX_POINTS; k++) pts.push(lights[k]!);
  };

  return {
    stats,
    feel: weight,
    setProbe(p) {
      glow.probe = p;
      top.probe = p;
      dark.probe = p;
      veil.probe = p;
    },
    setGuard(on) {
      guardOn = on;
    },
    setPress(on, force = -1) {
      pressOn = on;
      pressForce = force;
    },
    setStrength(shake, c) {
      calm = c;
      weight.setStrength(shake, c);
    },
    onEvents(events, count) {
      for (let i = 0; i < count; i++) onEvent(events[i]!);
      // Many dead falling at once: one small kick, away from the Warden, at most twice a second.
      if (killHeat >= KILL_BURST && time - lastBurst > 0.5) {
        lastBurst = time;
        weight.land(WEIGHT.killBurst, killX - heroX(), killZ - heroZ());
      }
    },

    update(dt) {
      time += dt;
      weight.update(dt);
      killHeat *= Math.exp(-dt * 8);
      for (let i = 0; i < FLASHES; i++) {
        const f = flashes[i]!;
        if (f.t < f.life) f.t += dt;
      }
      if (lastCamera) {
        spadeTrail.update(dt, lastCamera);
        fireTrail.update(dt, lastCamera);
      }
    },

    draw(frame, camera, view, _alpha) {
      lastView = view;
      lastCamera = camera;
      const dtd = Math.min(0.1, Math.max(0, time - lastDraw));
      lastDraw = time;
      readBasis(camera, basis);
      guard.set(view.hero.x, view.hero.z, WARDEN_HEIGHT);
      guard.on = guardOn;
      glow.probe?.begin(view.hero.x, view.hero.z, WARDEN_HEIGHT);
      glow.begin();
      top.begin();
      dark.begin();
      veil.begin();
      for (let i = 0; i < solids.length; i++) solids[i]!.begin();
      lightsUsed = 0;
      heroLit = 0;
      feetLit = 0;
      stats.chains = 0;
      stats.flashes = 0;

      // Order sets who gets the six lights first: chains, then warnings' world (boss, shrines),
      // then skills, then candles. At the Bell-Eater our own marks are held under a ceiling
      // (hero.ts BOSS_OWN_LOUD) and its warnings, marks and the boss itself are not.
      const boss = view.bossPhase > 0;
      bossUp = boss;
      const by = stats.coverBy;
      press = pressForce >= 0 ? pressForce : measurePress(view, dtd);
      stats.press = press;
      glow.nearX = guard.x;
      glow.nearZ = guard.z;
      top.nearX = guard.x;
      top.nearZ = guard.z;
      hushOwn(boss);
      // The warnings come next and must never find the batches full (a headstone with no circle,
      // wave 13): what comes first leaves them room.
      glow.limit = glow.cap - WARN_ROOM;
      top.limit = top.cap - WARN_ROOM;
      dark.limit = dark.cap - WARN_ROOM_DARK;
      drawTier(view, dtd);
      drawFlashes();
      glow.limit = Number.POSITIVE_INFINITY;
      top.limit = Number.POSITIVE_INFINITY;
      dark.limit = Number.POSITIVE_INFINITY;
      by[0] = coverNow();
      hushOwn(false, false);
      for (let i = 0; i < view.telegraphs.length; i++) drawTelegraph(view.telegraphs[i]!, dtd);
      by[1] = coverNow();
      drawEnemyMarks(view);
      by[2] = coverNow();
      drawBoss(view, dtd);
      by[3] = coverNow();
      hushOwn(boss);
      drawShrines(view, dtd);
      by[4] = coverNow();
      drawGround(view, dtd);
      by[5] = coverNow();
      for (let i = 0; i < view.actors.length; i++) drawActor(view.actors[i]!, dtd);
      drawShards(view);
      by[6] = coverNow();
      hushOwn(false, false);
      for (let i = 6; i > 0; i--) by[i] = by[i]! - by[i - 1]!;
      candleLights(view);
      applyLights(frame);

      dark.draw(frame);
      for (let i = 0; i < solids.length; i++) solids[i]!.draw(frame);
      glow.draw(frame);
      drawVeil(view);
      veil.draw(frame);
      spadeTrail.draw(frame);
      fireTrail.draw(frame);
      if (trailWarm > 0) {
        trailWarm--;
        frame.mesh(trailWarmMesh, spadeTrail.material, spadeTrail.transform, spadeTrail.instance);
      }
      if (particles) frame.drawable(particles);
      top.draw(frame);
      stats.instances = glow.n + top.n + dark.n;
      stats.onTop = top.n;
      stats.dropped = glow.dropped + top.dropped + dark.dropped;
      stats.cover = glow.cover + top.cover + dark.cover;
      for (let i = 0; i < solids.length; i++) {
        stats.instances += solids[i]!.n;
        stats.dropped += solids[i]!.dropped;
      }
      stats.lights = lightsUsed;
      stats.emits = emits;
      stats.ownParts = ownParts;
      stats.nearParts = nearParts;
      // The particle pool has taken this frame's emits; the next frame's budget starts here.
      emits = 0;
      lowEmits = 0;
      ownParts = 0;
      nearParts = 0;
    },

    dispose() {
      glow.dispose();
      top.dispose();
      dark.dispose();
      veil.dispose();
      for (let i = 0; i < solids.length; i++) solids[i]!.dispose();
      spadeTrail.destroy();
      fireTrail.destroy();
      trailWarmMesh.destroy();
      // Meshes and materials are this fx's own: a new night builds new ones.
      meshes.quad.destroy();
      meshes.nail.destroy();
      meshes.spade.destroy();
      meshes.wheel.destroy();
      meshes.candle.destroy();
      meshes.bell.destroy();
      meshes.coffin.destroy();
      meshes.hand.destroy();
      meshes.raven.destroy();
      meshes.wing.destroy();
      meshes.mound.destroy();
      meshes.shard.destroy();
      stoneMesh.destroy();
      wave4.dispose();
      glowMat.add.destroy();
      glowMat.top.destroy();
      glowMat.dark.destroy();
      solidMat.destroy();
      for (let i = 0; i < FLASHES; i++) flashes[i]!.life = 0;
      lastView = null;
      lastCamera = null;
      bossSeen = false;
      lastTier = -1;
      weight.reset();
    },
  };
}

/** For the dev scene and tests: every state, in draw order. */
export const FX_STATES = STATE_IDS;
