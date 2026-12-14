/**
 * C10: the fx lane. Skill visuals, ground effects, the four state marks, shards, hits and chain
 * flashes, drawn from the run's view and events. It never decides outcomes: every mark here
 * tells the truth about a rule (a pinned enemy shows nails because its Pinned bit is set).
 *
 * Budget: one instance list per mesh or blend mode (about 15 draws at full load), a fixed flash
 * pool, the shared particle pool, two trail batches and up to six point lights. Nothing is
 * allocated in `update` or `draw`.
 */
import type { EmitParams, ParticleSystem } from '@thunderclap-engine/engine/fx';
import { TrailBatch } from '@thunderclap-engine/engine/fx';
import type { Camera, Frame, PointLight, Renderer } from '@thunderclap-engine/engine/render';
import { createStandardMaterial } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import type { RunEvent, RunView, SkillActor, SkillId, StateId } from '../rules/types';
import { STATE_BIT } from '../rules/types';
import { createBasis, GlowBatch, readBasis, SolidBatch } from './batch';
import { chainState } from './chain';
import {
  createGlowMaterials,
  SHAPE_ARC,
  SHAPE_BEAM,
  SHAPE_DISC,
  SHAPE_FLAME,
  SHAPE_RING,
  SHAPE_SIGIL,
  SHAPE_STAR,
} from './glow';
import { createFxMeshes } from './meshes';
import { KIND_HEIGHT, KIND_RADIUS, NEUTRAL, STATE_IDS, STATE_RGB } from './palette';
import { actorDraw } from './parts';

export { EXPECTED_PARTS } from './parts';

export interface Fx {
  onEvents(events: readonly RunEvent[], count: number): void;
  update(dt: number): void;
  draw(frame: Frame, camera: Camera, view: RunView, alpha: number): void;
  dispose(): void;
}

/** Point lights fx may add to the frame (the budget agreed with art). */
export const FX_LIGHTS = 6;
/** The renderer's cap on point lights in one frame. */
const MAX_POINTS = 16;

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const FLASHES = 96;

const F_CHAIN = 0;
const F_RING = 1;
const F_PILLAR = 2;
const F_STAR = 3;
const F_DARK_RING = 4;
const F_STORM = 5;
const F_COLUMN = 6;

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
    if (s.id[i] === id) return i;
    if (free < 0 && (s.id[i] === -1 || time - s.last[i]! > life + 0.1)) free = i;
  }
  if (free >= 0) {
    trail.clear(free);
    s.id[free] = id;
  }
  return free;
}

/** Hash an id to 0..1 (stable per enemy or actor, for phase offsets). */
function hash01(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : Math.min(v, 1);
}

/** The game entry point: fx on the game's renderer and the shared particle pool. */
export function createFx(ctx: GwCtx): Fx {
  return createFxOn(ctx.renderer, ctx.particles);
}

/** Fx on any renderer (the fake-GPU tests build it here). `particles` may be null. */
export function createFxOn(renderer: Renderer, particles: ParticleSystem | null): Fx {
  const meshes = createFxMeshes(renderer);
  const glowMat = createGlowMaterials(renderer);
  const solidMat = createStandardMaterial(renderer, {
    label: 'fx-solid',
    roughness: 0.55,
    metallic: 0.25,
  });

  const glow = new GlowBatch(renderer, meshes.quad, glowMat.add, 4096);
  const top = new GlowBatch(renderer, meshes.quad, glowMat.top, 64);
  const dark = new GlowBatch(renderer, meshes.quad, glowMat.dark, 256);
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
  const shards = new SolidBatch(renderer, meshes.shard, solidMat, 768, false);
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
  ];

  const spadeTrail = new TrailBatch(renderer, 8, {
    space: 'world',
    width: 0.5,
    widthCurve: [1, 0.2],
    color: [NEUTRAL.silver[0] * 2.2, NEUTRAL.silver[1] * 2.2, NEUTRAL.silver[2] * 2.2, 0.9],
    lifetime: 0.22,
    minDistance: 0.05,
    facing: 'up',
    blend: 'additive',
    label: 'fx-spade-trail',
  });
  const fireTrail = new TrailBatch(renderer, 8, {
    space: 'world',
    width: 0.9,
    widthCurve: [1, 0.1],
    colorCurve: [
      NEUTRAL.emberCore[0] * 1.3,
      NEUTRAL.emberCore[1] * 1.3,
      NEUTRAL.emberCore[2] * 1.3,
      0.6,
      NEUTRAL.ember[0] * 0.8,
      NEUTRAL.ember[1] * 0.8,
      NEUTRAL.ember[2] * 0.8,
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
  let flashNext = 0;

  const lights: PointLight[] = [];
  for (let i = 0; i < FX_LIGHTS; i++) {
    lights.push({ position: new Float32Array(3), color: new Float32Array(3), radius: 1 });
  }
  let lightsUsed = 0;
  const candleTaken = new Int32Array(FX_LIGHTS);

  const basis = createBasis();
  let time = 0;
  let lastDraw = 0;
  let lastView: RunView | null = null;
  let lastCamera: Camera | null = null;

  // ---------------------------------------------------------------- particles ----
  const col = (c: ArrayLike<number>, s: number, a: number) =>
    new Float32Array([c[0]! * s, c[1]! * s, c[2]! * s, a]);
  const emitter = (p: Omit<EmitParams, 'x' | 'y'>): EmitParams => ({ x: 0, y: 0, z: 0, ...p });
  const UP = new Float32Array([0, 1, 0]);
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
    axis: UP,
    spread: 2.2,
    speed: [2, 6],
    life: [0.5, 0.9],
    size: [0.14, 0.06],
    colorStart: col(NEUTRAL.bone, 1.2, 1),
    colorEnd: col(NEUTRAL.ash, 0.8, 0),
    gravity: [0, -14, 0],
    drag: 1,
    emissive: 0.2,
    colorJitter: 0.25,
  });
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
  const pRise = emitter({
    shape: { kind: 'circle', radius: 0.5 },
    axis: UP,
    spread: 0.5,
    speed: [1.5, 4],
    life: [0.5, 1.0],
    size: [0.12, 0.02],
    colorStart: stateColor,
    colorEnd: stateEnd,
    gravity: [0, 1, 0],
    drag: 1,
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
  const pSilver = emitter({
    shape: { kind: 'sphere', radius: 0.4 },
    speed: [2, 6],
    life: [0.4, 0.9],
    size: [0.12, 0.01],
    colorStart: col(NEUTRAL.silver, 3, 1),
    colorEnd: col(NEUTRAL.silver, 1, 0),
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

  const emit = (p: EmitParams, x: number, y: number, z: number, n: number) => {
    if (!particles || n <= 0) return;
    p.x = x;
    p.y = y;
    p.z = z;
    particles.emit(p, n);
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
  const acc = new Float32Array(8);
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
  ): Flash => {
    const f = flashes[flashNext]!;
    flashNext = (flashNext + 1) % FLASHES;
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
    return f;
  };

  /** Where a chain came from: the nearest actor of `from`, else matching ground, else the hero. */
  const chainSource = (f: Flash, from: SkillId, state: StateId | null, x: number, z: number) => {
    const v = lastView;
    if (!v) return;
    let best = Number.POSITIVE_INFINITY;
    let bx = v.hero.x;
    let by = 1.2;
    let bz = v.hero.z;
    for (let i = 0; i < v.actors.length; i++) {
      const a = v.actors[i]!;
      if (a.skill !== from) continue;
      const d = (a.x - x) ** 2 + (a.z - z) ** 2;
      if (d < best) {
        best = d;
        bx = a.x;
        by = Math.max(0.8, a.y);
        bz = a.z;
      }
    }
    if (best === Number.POSITIVE_INFINITY && state) {
      for (let i = 0; i < v.ground.length; i++) {
        const g = v.ground[i]!;
        if (g.state !== state) continue;
        const d = (g.x - x) ** 2 + (g.z - z) ** 2;
        if (d < best) {
          best = d;
          bx = g.x;
          by = 0.6;
          bz = g.z;
        }
      }
    }
    f.sx = bx;
    f.sy = by;
    f.sz = bz;
  };

  const heroX = () => lastView?.hero.x ?? 0;
  const heroZ = () => lastView?.hero.z ?? 0;

  const onEvent = (e: RunEvent) => {
    switch (e.type) {
      case 'hit': {
        const n = e.crit ? 14 : 5;
        emit(pSpark, e.x, 1.1, e.z, n);
        if (e.crit) flash(F_STAR, e.x, 1.2, e.z, 0.18, NEUTRAL.bone, 1.3);
        break;
      }
      case 'kill': {
        emit(pBone, e.x, 0.8, e.z, 10);
        emit(pDust, e.x, 0.3, e.z, 4);
        break;
      }
      case 'state': {
        const c = STATE_RGB[e.state];
        setStateColor(e.state, 3);
        emit(pState, e.x, 1.0, e.z, 12);
        flash(F_RING, e.x, 0.06, e.z, 0.35, c, 1.2);
        if (e.state === 'named') flash(F_PILLAR, e.x, 0, e.z, 0.6, c, 1);
        break;
      }
      case 'chain': {
        const state = chainState(e.from, e.to);
        const c = state ? STATE_RGB[state] : NEUTRAL.silver;
        const big = e.first ? 1.6 : 1;
        const f = flash(F_CHAIN, e.x, 1.1, e.z, e.first ? 0.9 : 0.5, c, big, true);
        chainSource(f, e.from, state, e.x, e.z);
        flash(F_RING, e.x, 0.06, e.z, e.first ? 0.7 : 0.45, c, 1.8 * big);
        flash(F_STAR, e.x, 1.1, e.z, 0.3, c, 1.6 * big);
        setStateColor(state, 4);
        emit(pState, e.x, 1.1, e.z, e.first ? 40 : 18);
        if (e.first) emit(pRise, e.x, 0.1, e.z, 24);
        break;
      }
      case 'shard': {
        emit(pShard, heroX(), 1.0, heroZ(), 3);
        break;
      }
      case 'level': {
        flash(F_PILLAR, heroX(), 0, heroZ(), 1.1, NEUTRAL.silver, 1.6, true);
        flash(F_RING, heroX(), 0.06, heroZ(), 0.8, NEUTRAL.silver, 3);
        emit(pSilver, heroX(), 0.5, heroZ(), 40);
        break;
      }
      case 'elite-rise': {
        flash(F_DARK_RING, e.x, 0.04, e.z, 1.2, NEUTRAL.raven, 2.5);
        flash(F_RING, e.x, 0.06, e.z, 0.9, NEUTRAL.storm, 2.8);
        emit(pBone, e.x, 0.3, e.z, 18);
        emit(pDust, e.x, 0.3, e.z, 10);
        break;
      }
      case 'shrine': {
        if (e.kind === 'storm') {
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * TAU + hash01(i + Math.floor(time * 10)) * 0.8;
            const f = flash(
              F_STORM,
              e.x + Math.sin(a) * 5,
              1,
              e.z + Math.cos(a) * 5,
              0.5,
              NEUTRAL.storm,
              1,
              i === 0,
            );
            f.sx = e.x;
            f.sy = 2.2;
            f.sz = e.z;
          }
          emit(pStorm, e.x, 1.5, e.z, 30);
        } else if (e.kind === 'pyre') {
          flash(F_COLUMN, e.x, 0, e.z, 1.0, NEUTRAL.ember, 1.4, true);
          emit(pEmber, e.x, 0.5, e.z, 40);
        } else {
          flash(F_COLUMN, e.x, 0, e.z, 1.0, NEUTRAL.silver, 1.2, true);
          emit(pSilver, e.x, 0.5, e.z, 30);
        }
        flash(
          F_RING,
          e.x,
          0.06,
          e.z,
          0.7,
          e.kind === 'pyre' ? NEUTRAL.ember : e.kind === 'storm' ? NEUTRAL.storm : NEUTRAL.silver,
          3,
        );
        break;
      }
      case 'grave-sealed': {
        setStateColor('grave', 3);
        emit(pRise, e.x, 0.2, e.z, 14);
        emit(pDust, e.x, 0.2, e.z, 6);
        flash(F_RING, e.x, 0.06, e.z, 0.4, STATE_RGB.grave, 1.1);
        break;
      }
      case 'union':
      case 'vow': {
        flash(F_PILLAR, heroX(), 0, heroZ(), 1.4, NEUTRAL.silver, 2.2, true);
        flash(F_RING, heroX(), 0.06, heroZ(), 1.2, NEUTRAL.silver, 6);
        flash(F_RING, heroX(), 0.06, heroZ(), 0.9, NEUTRAL.bone, 3.5);
        emit(pSilver, heroX(), 0.6, heroZ(), 80);
        break;
      }
      case 'boss': {
        if (e.phase === 'rise') {
          flash(F_DARK_RING, heroX(), 0.04, heroZ(), 2.5, NEUTRAL.raven, 9);
          flash(F_RING, heroX(), 0.06, heroZ(), 1.6, NEUTRAL.storm, 12);
        } else {
          flash(F_RING, heroX(), 0.06, heroZ(), 1.6, NEUTRAL.silver, 14);
          emit(pSilver, heroX(), 1, heroZ(), 120);
        }
        break;
      }
      default:
        break;
    }
  };

  // ------------------------------------------------------------- draw pieces ----
  const b = basis;

  const addLight = (
    x: number,
    y: number,
    z: number,
    c: ArrayLike<number>,
    s: number,
    radius: number,
  ) => {
    if (lightsUsed >= FX_LIGHTS) return;
    const l = lights[lightsUsed++]!;
    const p = l.position as Float32Array;
    const cc = l.color as Float32Array;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    cc[0] = c[0]! * s;
    cc[1] = c[1]! * s;
    cc[2] = c[2]! * s;
    l.radius = radius;
  };

  const tmpC = new Float32Array(3);
  const fcol = (f: Flash): Float32Array => {
    tmpC[0] = f.r;
    tmpC[1] = f.g;
    tmpC[2] = f.b;
    return tmpC;
  };

  const drawFlashes = () => {
    for (let i = 0; i < FLASHES; i++) {
      const f = flashes[i]!;
      if (f.t >= f.life) continue;
      const k = f.t / f.life;
      const fade = 1 - k;
      switch (f.kind) {
        case F_CHAIN: {
          // An arc from the source to the target, drawn as beam segments, then a light.
          const dx = f.x - f.sx;
          const dz = f.z - f.sz;
          const dist = Math.hypot(dx, dz);
          const lift = 0.6 + dist * 0.28;
          const SEG = 10;
          const reveal = clamp01(k * 4); // the arc shoots out in the first quarter
          const w = 0.22 * f.size * (0.6 + 0.4 * fade);
          let px = f.sx;
          let py = f.sy;
          let pz = f.sz;
          for (let s = 1; s <= SEG; s++) {
            const u = (s / SEG) * reveal;
            const qx = f.sx + dx * u;
            const qz = f.sz + dz * u;
            const qy = f.sy + (f.y - f.sy) * u + Math.sin(u * Math.PI) * lift;
            glow.color(f.r * 2.5, f.g * 2.5, f.b * 2.5, fade, 2.5).shape(SHAPE_BEAM, 0.6, 0.9);
            glow.beam(b, px, py, pz, qx, qy, qz, w);
            px = qx;
            py = qy;
            pz = qz;
          }
          glow.color(f.r * 2, f.g * 2, f.b * 2, fade, 2).shape(SHAPE_STAR, 0, 0.8);
          glow.bill(b, f.sx, f.sy, f.sz, 0.9 * f.size, 0.9 * f.size, time * 3);
          if (f.light) addLight(f.x, 1.6, f.z, fcol(f), 4 * fade * f.size, 6 * f.size);
          break;
        }
        case F_RING: {
          const r = (0.4 + 0.6 * Math.sqrt(k)) * f.size;
          glow.color(f.r * 2, f.g * 2, f.b * 2, fade * 0.9, 1.5).shape(SHAPE_RING, 0.12, 0.4);
          glow.ground(f.x, f.y, f.z, r, r, 0);
          break;
        }
        case F_STAR: {
          const s = f.size * (0.6 + 0.6 * k);
          glow.color(f.r * 3, f.g * 3, f.b * 3, fade, 3).shape(SHAPE_STAR, 0, 1);
          glow.bill(b, f.x, f.y, f.z, s, s, k * 1.5);
          break;
        }
        case F_PILLAR: {
          const h = 7 * Math.min(1, k * 5);
          glow.color(f.r * 2, f.g * 2, f.b * 2, fade * 0.8, 2).shape(SHAPE_BEAM, 0.3, 0.6);
          glow.upright(b, f.x, f.y, f.z, 1.1 * f.size, h);
          if (f.light) addLight(f.x, 2, f.z, fcol(f), 3 * fade, 7);
          break;
        }
        case F_COLUMN: {
          const h = 9 * Math.min(1, k * 3);
          glow.color(f.r * 3, f.g * 3, f.b * 3, fade, 2.5).shape(SHAPE_BEAM, 0.5, 0.8);
          glow.upright(b, f.x, f.y, f.z, 1.6 * f.size, h);
          glow.color(f.r * 2, f.g * 2, f.b * 2, fade * 0.7, 1.5).shape(SHAPE_DISC, 0.6);
          glow.ground(f.x, 0.05, f.z, 2.4 * f.size, 2.4 * f.size, 0);
          if (f.light) addLight(f.x, 2, f.z, fcol(f), 4 * fade, 9);
          break;
        }
        case F_DARK_RING: {
          const r = (0.5 + 0.5 * Math.sqrt(k)) * f.size;
          dark.color(0.01, 0.01, 0.015, fade * 0.85, 0).shape(SHAPE_DISC, 0.5);
          dark.ground(f.x, f.y, f.z, r, r, 0);
          break;
        }
        case F_STORM: {
          // A jagged bolt from the shrine to the target: three kinked beams, re-kinked often.
          const seed = Math.floor(time * 24) + i * 7;
          let px = f.sx;
          let py = f.sy;
          let pz = f.sz;
          for (let s = 1; s <= 4; s++) {
            const u = s / 4;
            const j = s === 4 ? 0 : 0.7;
            const qx = f.sx + (f.x - f.sx) * u + (hash01(seed + s) - 0.5) * j;
            const qy = f.sy + (f.y - f.sy) * u + (hash01(seed + s + 50) - 0.5) * j;
            const qz = f.sz + (f.z - f.sz) * u + (hash01(seed + s + 99) - 0.5) * j;
            glow.color(f.r * 4, f.g * 4, f.b * 4, fade, 3).shape(SHAPE_BEAM, 1, 1);
            glow.beam(b, px, py, pz, qx, qy, qz, 0.18);
            px = qx;
            py = qy;
            pz = qz;
          }
          if (f.light) addLight(f.sx, 2.5, f.sz, NEUTRAL.storm, 5 * fade, 9);
          break;
        }
      }
    }
  };

  // State marks on the crowd: one instance list per mark type, never one draw per enemy.
  const drawEnemyMarks = (view: RunView) => {
    const e = view.enemies;
    const pinned = STATE_RGB.pinned;
    const named = STATE_RGB.named;
    const candle = STATE_RGB.candlelight;
    const grave = STATE_RGB.grave;
    for (let i = 0; i < e.count; i++) {
      const bits = e.states[i]!;
      if (bits === 0) continue;
      const phase = e.phase[i]!;
      if (phase === 2) continue;
      const kind = e.kind[i]!;
      const h = KIND_HEIGHT[kind] ?? 1.8;
      const rad = KIND_RADIUS[kind] ?? 0.5;
      const x = e.x[i]!;
      const z = e.z[i]!;
      const id = e.id[i]!;
      const ph = hash01(id);
      // Rising enemies grow their marks in.
      const grow = phase === 0 ? clamp01(e.phaseT[i]! * 2) : 1;
      if (bits & STATE_BIT.candlelight) {
        const flick = 0.85 + 0.15 * Math.sin(time * 13 + ph * 40);
        glow.rgb(candle, 1.6 * flick, 0.55 * grow, 0.8).shape(SHAPE_DISC, 0.7);
        glow.ground(x, 0.05, z, rad + 0.55, rad + 0.55, 0);
        // Small flames licking at the feet, either side.
        const a = Math.atan2(b.rx, b.rz);
        const ox = Math.sin(a) * rad * 0.8;
        const oz = Math.cos(a) * rad * 0.8;
        const fh = (0.5 + 0.15 * Math.sin(time * 9 + ph * 20)) * h * 0.35 * grow;
        glow.rgb(candle, 2.5, 0.9, 2).shape(SHAPE_FLAME, 0, 0.7);
        glow.upright(b, x - ox, 0.0, z - oz, fh * 0.55, fh);
        glow.upright(b, x + ox, 0.0, z + oz, fh * 0.5, fh * 0.85);
      }
      if (bits & STATE_BIT.pinned) {
        // Two or three nails standing out of the body, heads outward, glowing iron blue.
        const count = 2 + ((id & 1) as number);
        for (let n = 0; n < count; n++) {
          const yaw = (ph + n / count) * TAU;
          const hy = h * (0.42 + 0.18 * n);
          const out = rad * 0.55;
          nails.rgb(pinned, 1.5, 1, 2.2);
          // The nail points inward (yaw + PI) and tips slightly down into the body.
          nails.put(
            x + Math.sin(yaw) * out,
            hy,
            z + Math.cos(yaw) * out,
            yaw + Math.PI,
            0.35,
            0,
            1.6 * grow,
            1.6 * grow,
            0.9 * grow,
          );
        }
        glow.rgb(pinned, 2, 0.95 * grow, 1.4).shape(SHAPE_RING, 0.16, 0.3);
        glow.ground(x, 0.07, z, rad + 0.3, rad + 0.3, 0);
      }
      if (bits & STATE_BIT.grave) {
        // A soul-green wisp circling the feet: this one is marked for the grave.
        const a = time * 2.4 + ph * TAU;
        const wx = x + Math.sin(a) * (rad + 0.25);
        const wz = z + Math.cos(a) * (rad + 0.25);
        glow.rgb(grave, 2.4, 0.95 * grow, 2).shape(SHAPE_FLAME, 0, 0.6);
        glow.upright(b, wx, 0.15 + 0.1 * Math.sin(time * 5 + ph * 9), wz, 0.32, 0.6);
        glow.rgb(grave, 1.2, 0.5 * grow, 0.6).shape(SHAPE_DISC, 0.8);
        glow.ground(x, 0.06, z, rad + 0.2, rad + 0.2, 0);
      }
      if (bits & STATE_BIT.named) {
        // The epitaph sigil over the head, drawn over the crowd; a crimson ring and thread below.
        const bob = Math.sin(time * 2.2 + ph * 7) * 0.12;
        const sy = h + 0.85 + bob;
        const s = (0.8 + 0.25 * Math.min(1, rad)) * grow;
        top.rgb(named, 2.4, 1, 2.5).shape(SHAPE_SIGIL, 0, 0.6);
        top.bill(b, x, sy, z, s * 1.0, s * 1.25);
        glow.rgb(named, 1.6, 0.35 * grow, 1).shape(SHAPE_BEAM, 0, 0);
        glow.beam(b, x, 0.1, z, x, sy - s * 0.6, z, 0.25);
        glow.rgb(named, 2, 0.95 * grow, 1.6).shape(SHAPE_RING, 0.2, 0.3);
        glow.ground(x, 0.08, z, rad + 0.55, rad + 0.55, time * 0.8);
      }
    }
  };

  const drawGround = (view: RunView, dtd: number) => {
    const gs = view.ground;
    let grave = 0;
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
          glow.rgb(c, 2.6, 0.95 * fade, 2.2).shape(SHAPE_FLAME, 0, 0.7);
          glow.upright(b, g.x, 0.35 + bob, g.z, 0.42, 0.85);
          glow.rgb(c, 1.4, 0.55 * fade, 0.8).shape(SHAPE_DISC, 0.8);
          glow.ground(g.x, 0.04, g.z, Math.max(0.9, g.r), Math.max(0.9, g.r), 0);
          if (grave++ < 24) {
            setStateColor('grave', 2.5);
            emit(pMote, g.x, 0.6, g.z, rate(0, 3, dtd));
          }
          break;
        }
        case 'candle': {
          const c = sc ?? STATE_RGB.candlelight;
          const flick =
            0.88 + 0.12 * Math.sin(time * 17 + ph * 31) * Math.sin(time * 7.3 + ph * 11);
          candles.color(1, 1, 1, 1, 0.15).put(g.x, 0, g.z, ph * TAU, 0, 0, 1.4, 1.4, 1.4);
          glow.rgb(c, 3, fade, 3).shape(SHAPE_FLAME, 0, 0.9);
          glow.upright(b, g.x, 0.74, g.z, 0.22 * flick, 0.5 * flick);
          // The pool of light: its soft edge is the reach of Candlelight.
          glow.rgb(c, 1.2 * flick, 0.5 * fade, 0.5).shape(SHAPE_DISC, 0.45);
          glow.ground(g.x, 0.03, g.z, g.r, g.r, 0);
          glow.rgb(c, 1.4, 0.35 * fade, 0.6).shape(SHAPE_RING, 0.05, 0);
          glow.ground(g.x, 0.035, g.z, g.r, g.r, 0);
          break;
        }
        case 'plot': {
          // Broken earth, a rim in the state the hands leave (Pinned), bony hands poking up.
          dark.color(0.035, 0.025, 0.02, 0.85 * fade, 0).shape(SHAPE_DISC, 0.35);
          dark.ground(g.x, 0.02, g.z, g.r, g.r, ph * TAU);
          const rc = sc ?? NEUTRAL.bone;
          glow.rgb(rc, 1.4, 0.6 * fade, 0.8).shape(SHAPE_RING, 0.07, 0);
          glow.ground(g.x, 0.04, g.z, g.r, g.r, 0);
          const n = Math.min(7, 3 + Math.floor(g.r * 1.5));
          for (let k = 0; k < n; k++) {
            const a = (ph + k / n) * TAU + k * 0.7;
            const rr = g.r * (0.25 + 0.6 * hash01(g.id * 13 + k));
            const reach = Math.sin(time * 2.5 + k * 1.9 + ph * 9);
            const up = (0.55 + 0.25 * reach) * fade - 0.4;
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
        case 'trench':
        case 'open-grave': {
          const isTrench = g.kind === 'trench';
          const hasEnd = g.x2 !== undefined && g.z2 !== undefined;
          const halfW = isTrench ? Math.max(0.5, g.r * 0.35) : 0.55;
          if (hasEnd) {
            dark.color(0.01, 0.008, 0.008, 0.92 * fade, 0).shape(SHAPE_BEAM, 0);
            dark.strip(g.x, g.z, g.x2!, g.z2!, 0.02, halfW * 1.3);
          } else {
            dark.color(0.01, 0.008, 0.008, 0.92 * fade, 0).shape(SHAPE_DISC, 0.3);
            dark.ground(g.x, 0.02, g.z, isTrench ? g.r : 0.65, isTrench ? g.r : 1.15, ph * TAU);
          }
          const rc = sc ?? NEUTRAL.ash;
          const s = sc ? 1.6 : 1.0;
          glow.rgb(rc, s, 0.55 * fade, sc ? 1 : 0.2).shape(SHAPE_RING, 0.08, 0);
          if (hasEnd) {
            glow.shape(SHAPE_BEAM, 0, 0);
            const dx = g.x2! - g.x;
            const dz = g.z2! - g.z;
            const l = Math.hypot(dx, dz) || 1;
            const px = (-dz / l) * halfW;
            const pz = (dx / l) * halfW;
            glow.strip(g.x + px, g.z + pz, g.x2! + px, g.z2! + pz, 0.04, 0.12);
            glow.strip(g.x - px, g.z - pz, g.x2! - px, g.z2! - pz, 0.04, 0.12);
          } else {
            glow.ground(g.x, 0.04, g.z, isTrench ? g.r : 0.7, isTrench ? g.r : 1.2, ph * TAU);
          }
          if (!isTrench) {
            mounds.color(1, 1, 1, 1, 0.03).put(g.x + 1.1, -0.1, g.z, ph * TAU, 0, 0, 0.7, 0.8, 0.6);
          }
          break;
        }
        case 'fire-wall': {
          const c = sc ?? NEUTRAL.ember;
          const x2 = g.x2 ?? g.x;
          const z2 = g.z2 ?? g.z;
          const len = Math.hypot(x2 - g.x, z2 - g.z);
          glow.rgb(c, 1.3, 0.6 * fade, 0.8).shape(SHAPE_BEAM, 0, 0.3);
          glow.strip(g.x, g.z, x2, z2, 0.05, 0.6);
          const n = Math.max(2, Math.min(14, Math.ceil(len / 0.6)));
          for (let k = 0; k <= n; k++) {
            const u = k / n;
            const fl = 0.75 + 0.25 * Math.sin(time * 11 + k * 2.3 + ph * 10);
            glow.rgb(c, 2.8, fade, 2.2).shape(SHAPE_FLAME, 0, 0.8);
            glow.upright(b, g.x + (x2 - g.x) * u, 0, g.z + (z2 - g.z) * u, 0.55 * fl, 1.35 * fl);
          }
          if (particles) {
            const n2 = rate(1, 10 * len * 0.2, dtd);
            for (let k = 0; k < n2; k++) {
              const u = hash01(Math.floor(time * 1000) + k);
              emit(pEmber, g.x + (x2 - g.x) * u, 0.6, g.z + (z2 - g.z) * u, 1);
            }
          }
          break;
        }
        default: {
          glow.rgb(sc ?? NEUTRAL.silver, 1.3, 0.5 * fade, 0.8).shape(SHAPE_DISC, 0.5);
          glow.ground(g.x, 0.04, g.z, g.r, g.r, 0);
        }
      }
    }
  };

  const drawActor = (a: SkillActor, dtd: number) => {
    const kind = actorDraw(a.skill, a.part);
    const sc = a.scale > 0 ? a.scale : 1;
    switch (kind) {
      case 'spade': {
        // rules-core: scale is a multiple of the base reach (ARC.reach, 3.2 m); 'swing-half' is the
        // rank-3 swing, 90 degrees each side instead of 60.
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
        glow
          .rgb(NEUTRAL.silver, 3, 0.9 * fade, 1.5)
          .shape(SHAPE_ARC, 0.3, 0.8, Math.max(0.05, swept));
        glow.ground(a.x, 0.06, a.z, reach, reach, mid);
        const slot = slotFor(spadeSlots, spadeTrail, a.id, time, 0.22);
        if (slot >= 0) {
          spadeSlots.last[slot] = time;
          spadeTrail.push(slot, a.x + Math.sin(ang) * len, 0.9, a.z + Math.cos(ang) * len);
        }
        break;
      }
      case 'nail': {
        nails
          .rgb(NEUTRAL.silver, 1, 1, 0.6)
          .put(a.x, a.y > 0 ? a.y : 1.1, a.z, a.yaw, 0, time * 20, 1.4 * sc, 1.4 * sc, 1.3 * sc);
        glow.rgb(NEUTRAL.silver, 1.5, 0.6, 1.2).shape(SHAPE_BEAM, 0.5, 0.5);
        glow.beam(
          b,
          a.x - Math.sin(a.yaw) * 1.6,
          a.y > 0 ? a.y : 1.1,
          a.z - Math.cos(a.yaw) * 1.6,
          a.x,
          a.y > 0 ? a.y : 1.1,
          a.z,
          0.12,
        );
        break;
      }
      case 'nail-fall': {
        // The nail rain: point down, a short streak above it, and where it will land on the ground.
        const y = Math.max(a.y, 0.2);
        nails.rgb(NEUTRAL.silver, 1, 1, 0.6).put(a.x, y, a.z, a.yaw, HALF_PI, 0, 1.4, 1.4, 1.3);
        glow.rgb(NEUTRAL.silver, 1.5, 0.6, 1.2).shape(SHAPE_BEAM, 0.5, 0.5);
        glow.beam(b, a.x, y + 1.6, a.z, a.x, y, a.z, 0.12);
        glow.rgb(NEUTRAL.silver, 0.8, 0.5 * clamp01(a.t), 0.4).shape(SHAPE_RING, 0.2, 0);
        glow.ground(a.x, 0.04, a.z, 0.35, 0.35, 0);
        break;
      }
      case 'wheel': {
        const r = 0.75 * sc;
        const spin = -time * 9 - hash01(a.id) * TAU;
        wheels.color(1, 0.85, 0.8, 1, 0.6).put(a.x, r, a.z, a.yaw, 0, 0, r * 2, r * 2, r * 2);
        // Pale corpse-fire wreathing the rim (red would read as Named, orange as Candlelight).
        for (let k = 0; k < 5; k++) {
          const q = spin + (k / 5) * TAU;
          const fx = a.x + Math.cos(a.yaw) * 0 + Math.sin(a.yaw) * Math.sin(q) * r * 0.9;
          const fz = a.z + Math.cos(a.yaw) * Math.sin(q) * r * 0.9;
          const fy = r + Math.cos(q) * r * 0.9;
          glow.rgb(NEUTRAL.ember, 2, 0.9, 2).shape(SHAPE_FLAME, 0, 0.9);
          glow.upright(b, fx, fy - 0.2, fz, 0.45 * sc, 0.9 * sc);
        }
        glow.rgb(NEUTRAL.ember, 0.7, 0.5, 0.6).shape(SHAPE_DISC, 0.7);
        glow.ground(a.x, 0.05, a.z, 1.4 * sc, 1.4 * sc, 0);
        const slot = slotFor(fireSlots, fireTrail, a.id, time, 0.4);
        if (slot >= 0) {
          fireSlots.last[slot] = time;
          fireTrail.push(slot, a.x, 0.08, a.z);
        }
        emit(pEmber, a.x, r, a.z, rate(2, 50, dtd));
        addLight(a.x, 1.2, a.z, NEUTRAL.ember, 6, 2.5);
        break;
      }
      case 'candle': {
        candles
          .color(1, 1, 1, 1, 0.15)
          .put(a.x, a.y, a.z, a.yaw, 0, 0, 1.4 * sc, 1.4 * sc, 1.4 * sc);
        glow.rgb(STATE_RGB.candlelight, 3, 1, 3).shape(SHAPE_FLAME, 0, 0.9);
        glow.upright(b, a.x, a.y + 0.74 * sc, a.z, 0.22 * sc, 0.5 * sc);
        break;
      }
      case 'bell': {
        const swing = Math.sin(a.t * TAU * 2) * 0.45 * (1 - a.t);
        const y = a.y > 0 ? a.y : 2.8;
        bells
          .color(0.9, 0.92, 1, 1, 0.5)
          .put(a.x, y, a.z, a.yaw, 0, swing, 0.9 * sc, 0.9 * sc, 0.9 * sc);
        glow.rgb(NEUTRAL.silver, 1.6, 0.5 * (1 - a.t * 0.5), 1).shape(SHAPE_DISC, 0.9);
        glow.bill(b, a.x, y + 0.4 * sc, a.z, 2.2 * sc, 2.2 * sc);
        break;
      }
      case 'toll': {
        // The toll spreads outward: a bright leading ring and a faint echo behind it.
        // t = radius / max radius, scale = the current radius (rules-core).
        const t = clamp01(a.t);
        const r = Math.max(0.3, sc);
        const fade = 1 - t * t;
        glow.rgb(NEUTRAL.silver, 2.4, fade, 2.2).shape(SHAPE_RING, 0.06, 0.8);
        glow.ground(a.x, 0.1, a.z, r, r, 0);
        glow.rgb(NEUTRAL.silver, 1.4, fade * 0.5, 1).shape(SHAPE_RING, 0.04, 0.2);
        glow.ground(a.x, 0.09, a.z, r * 0.82, r * 0.82, 0);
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
          glow.rgb(c, 3, 1 - t * 0.6, 3).shape(SHAPE_BEAM, 1, 1);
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
          top.rgb(c, 2.4, s, 2.5).shape(SHAPE_SIGIL, 0, 0.6);
          top.bill(b, a.x, sigilY + (1 - s) * -0.6, a.z, 0.9 * s, 1.1 * s);
        }
        break;
      }
      case 'coffin': {
        const y = a.y;
        coffins.color(1, 1, 1, 1, 0.12).put(a.x, y, a.z, a.yaw, 0, 0, sc, sc, sc);
        // Its shadow on the ground, so its height reads.
        dark.color(0.0, 0.0, 0.0, 0.45, 0).shape(SHAPE_DISC, 0.6);
        dark.ground(a.x, 0.02, a.z, 0.6 * sc, 1.2 * sc, a.yaw);
        break;
      }
      case 'bearer': {
        const bob = Math.sin(time * 4 + hash01(a.id) * 10) * 0.08;
        glow.rgb(NEUTRAL.silver, 1.6, 0.75, 1.2).shape(SHAPE_FLAME, 0, 0.5);
        glow.upright(b, a.x, (a.y > 0 ? a.y - 1 : 0) + bob, a.z, 0.8 * sc, 1.9 * sc);
        glow.rgb(NEUTRAL.silver, 1, 0.3, 0.4).shape(SHAPE_DISC, 0.8);
        glow.ground(a.x, 0.04, a.z, 0.45 * sc, 0.45 * sc, 0);
        break;
      }
      case 'slam': {
        const t = clamp01(a.t);
        const r = Math.max(0.4, sc * (0.3 + 0.7 * Math.sqrt(t)));
        glow.rgb(NEUTRAL.bone, 2, 1 - t, 1.6).shape(SHAPE_RING, 0.18, 0.5);
        glow.ground(a.x, 0.08, a.z, r, r, 0);
        dark.color(0.02, 0.015, 0.01, 0.6 * (1 - t), 0).shape(SHAPE_DISC, 0.5);
        dark.ground(a.x, 0.03, a.z, r * 0.6, r * 0.6, 0);
        if (t < 0.15) emit(pDust, a.x, 0.2, a.z, rate(3, 60, dtd));
        break;
      }
      case 'hand': {
        const t = clamp01(a.t);
        const up = Math.min(1, t * 4);
        const grip = Math.sin(time * 6 + a.id) * 0.15;
        hands.color(1, 1, 1, 1, 0.1).put(a.x, -0.8 + 0.8 * up, a.z, a.yaw, grip, 0, sc, sc, sc);
        break;
      }
      case 'raven': {
        const diving = a.part === 'dive' || (a.t >= 0.5 && a.t < 1);
        const pitch = diving ? 0.7 : 0;
        const y = a.y > 0 ? a.y : 4;
        const flap = diving ? 0.9 : Math.sin(time * 14 + hash01(a.id) * 10) * 0.7;
        const s = 1.1 * sc;
        ravens.color(1, 1, 1, 1, 0).put(a.x, y, a.z, a.yaw, pitch, 0, s, s, s);
        wings.color(1, 1, 1, 1, 0).put(a.x, y + 0.03, a.z, a.yaw, pitch, flap, s, s, s);
        wings.color(1, 1, 1, 1, 0).put(a.x, y + 0.03, a.z, a.yaw, pitch, -flap, -s, s, s);
        dark.color(0, 0, 0, 0.35, 0).shape(SHAPE_DISC, 0.7);
        dark.ground(a.x, 0.02, a.z, 0.35 * s, 0.5 * s, a.yaw);
        // Black birds at night: a faint moonlit halo behind and a pale eye keep them readable.
        glow.rgb(NEUTRAL.bone, 0.22, 0.45, 0.15).shape(SHAPE_DISC, 0.5);
        glow.bill(b, a.x, y, a.z, 2.2 * s, 1.4 * s);
        glow.rgb(NEUTRAL.bone, 2.5, 1, 1.5).shape(SHAPE_STAR, 0, 1);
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
        glow.rgb(NEUTRAL.bone, 1.8, 0.8, 1.4).shape(SHAPE_FLAME, 0, 0.6);
        glow.upright(b, a.x, Math.max(a.y, 0) + bob, a.z, 0.7 * sc, 1.7 * sc);
        glow
          .rgb(NEUTRAL.bone, 2.4, 0.8 * Math.abs(Math.sin(time * 4 + a.id)), 2)
          .shape(SHAPE_STAR, 0, 1);
        glow.bill(b, a.x, 2.1 * sc + bob, a.z, 0.5, 0.5, time);
        break;
      }
      default: {
        // An unknown part still shows: a glowing shape at the actor.
        const y = a.y > 0 ? a.y : 1;
        glow.rgb(NEUTRAL.silver, 2, 0.8, 1.6).shape(SHAPE_DISC, 0.8);
        glow.bill(b, a.x, y, a.z, 0.9 * sc, 0.9 * sc);
        glow.rgb(NEUTRAL.silver, 2.5, 0.8, 2).shape(SHAPE_STAR, 0, 1);
        glow.bill(b, a.x, y, a.z, 1.2 * sc, 1.2 * sc, time);
      }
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
      shards.rgb(NEUTRAL.shard, 1, 1, 0.6).put(x, y, z, time * 2 + ph * TAU, 0, 0, 1, 1, 1);
      if (s.homing[i]) {
        // A streak behind it toward where it came from (away from the hero).
        const dx = x - hx;
        const dz = z - hz;
        const l = Math.hypot(dx, dz) || 1;
        glow.rgb(NEUTRAL.shard, 1.6, 0.7, 1.2).shape(SHAPE_BEAM, 0.4, 0.5);
        glow.beam(b, x, y, z, x + (dx / l) * 0.9, y, z + (dz / l) * 0.9, 0.12);
      } else {
        glow.rgb(NEUTRAL.shard, 0.8, 0.35, 0.5).shape(SHAPE_DISC, 0.9);
        glow.ground(x, 0.03, z, 0.3, 0.3, 0);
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
      addLight(g.x, 1.1, g.z, STATE_RGB.candlelight, 3.2 * fade * fl, g.r * 1.25 + 1);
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
    onEvents(events, count) {
      for (let i = 0; i < count; i++) onEvent(events[i]!);
    },

    update(dt) {
      time += dt;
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
      glow.begin();
      top.begin();
      dark.begin();
      for (let i = 0; i < solids.length; i++) solids[i]!.begin();
      lightsUsed = 0;

      drawFlashes();
      drawGround(view, dtd);
      for (let i = 0; i < view.actors.length; i++) drawActor(view.actors[i]!, dtd);
      drawEnemyMarks(view);
      drawShards(view);
      candleLights(view);
      applyLights(frame);

      dark.draw(frame);
      for (let i = 0; i < solids.length; i++) solids[i]!.draw(frame);
      glow.draw(frame);
      spadeTrail.draw(frame);
      fireTrail.draw(frame);
      if (particles) frame.drawable(particles);
      top.draw(frame);
    },

    dispose() {
      glow.dispose();
      top.dispose();
      dark.dispose();
      for (let i = 0; i < solids.length; i++) solids[i]!.dispose();
      spadeTrail.destroy();
      fireTrail.destroy();
    },
  };
}

/** For the dev scene and tests: every state, in draw order. */
export const FX_STATES = STATE_IDS;
