/**
 * The yard: everything in the night that does not move. Built once; drawn in five calls.
 *
 * - ground: a 1024² procedural texture (soil, moss, turf, a flagstone dais and two worn paths)
 *   on one big plane, so the fog and not the clear colour meets the edge of the screen;
 * - stone: every headstone, grave mound, the crypt, the monuments, the trees and the grass,
 *   merged into one vertex-coloured mesh;
 * - iron: the fence, its gate and the brazier stands, one metallic mesh;
 * - flames: the brazier fires, an `InstanceList` re-posed every frame for the flicker;
 * - mist: a few large additive cards drifting low over the ground.
 *
 * Layout comes from `rules/yard.ts` (C17): the crypt, trees, monuments and braziers stand exactly
 * at those spots. Headstones are seeded and decoration only: never on an obstacle, never on a
 * path, sparse near the middle where the fighting is.
 */
import {
  box,
  cylinder,
  extrude,
  type Geometry,
  icosphere,
  lathe,
  plane,
  torus,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import {
  createStandardMaterial,
  type Frame,
  type InstanceList,
  type Material,
  type Mesh,
  type Renderer,
  Transform,
} from '@thunderclap-engine/engine/render';
import { createRandom, type Random } from '../rules/rng';
import { ARENA_RADIUS, YARD_OBSTACLES, type YardObstacle } from '../rules/yard';
import { limb, Parts, shade, trs } from './geo';
import { cell, fbm2, noise2 } from './noise';
import { GLOW, lin, mul, type Rgb, SURFACE } from './palette';

/** Ground plane size (metres); the texture covers all of it. */
const GROUND_SIZE = 140;
const GROUND_TEX = 1024;
/** Where the fence gate stands: the far side of the yard from the default camera. */
export const GATE_ANGLE = -Math.PI / 4;
/** Height of a brazier's fire above the ground. */
export const BRAZIER_FIRE_Y = 1.25;
const FLAME_TONGUES = 3;

const PI = Math.PI;

/** The yard's layers, for the dev scene's toggles. */
export const YARD_LAYER = { ground: 1, stone: 2, iron: 4, fire: 8, mist: 16, all: 31 } as const;

export interface Yard {
  /** Brazier spots (x, z) in `YARD_OBSTACLES` order. */
  readonly braziers: readonly YardObstacle[];
  /** Headstones placed (for tests and the doc). */
  readonly headstones: number;
  /** Layers to draw, a bitmask of `YARD_LAYER` (dev toggle; all by default). */
  layers: number;
  draw(frame: Frame, time: number): void;
  dispose(): void;
}

// ------------------------------------------------------------------- ground --

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Distance from (x, z) to the segment a-b. */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** The worn paths: centre to the gate, centre to the crypt door. 0 off a path, 1 on it. */
export function pathAt(x: number, z: number): number {
  const gx = Math.cos(GATE_ANGLE) * (ARENA_RADIUS + 2);
  const gz = Math.sin(GATE_ANGLE) * (ARENA_RADIUS + 2);
  const wobble = (noise2(x * 0.3, z * 0.3, 5) - 0.5) * 0.8;
  const a = segDist(x, z, 0, 0, gx, gz) + wobble;
  const b = segDist(x, z, 0, 0, 0, -12.5) + wobble;
  return 1 - smooth(1.0, 1.6, Math.min(a, b));
}

function paintGround(): Uint8Array<ArrayBuffer> {
  const N = GROUND_TEX;
  const px = new Uint8Array(N * N * 4);
  const soil = [0x40, 0x3d, 0x35];
  const dark = [0x2b, 0x29, 0x24];
  const moss = [0x3d, 0x3f, 0x33];
  const turf = [0x4b, 0x4a, 0x3c];
  const stone = [0x5c, 0x5b, 0x53];
  const grout = [0x2a, 0x29, 0x25];
  const out = [0x28, 0x2a, 0x25];
  const c = [0, 0, 0];
  const mix = (a: number[], t: number): void => {
    c[0] += (a[0] - c[0]) * t;
    c[1] += (a[1] - c[1]) * t;
    c[2] += (a[2] - c[2]) * t;
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * GROUND_SIZE;
      const z = ((j + 0.5) / N - 0.5) * GROUND_SIZE;
      const r = Math.hypot(x, z);
      c[0] = soil[0];
      c[1] = soil[1];
      c[2] = soil[2];
      const n1 = fbm2(x * 0.12, z * 0.12, 4, 1);
      const n2 = fbm2(x * 0.6, z * 0.6, 3, 2);
      const grain = noise2(x * 6, z * 6, 3);
      mix(moss, smooth(0.45, 0.7, n1));
      mix(turf, smooth(0.55, 0.8, fbm2(x * 0.25 + 9, z * 0.25, 3, 4)) * 0.8);
      mix(dark, smooth(0.5, 0.75, n2) * 0.5);
      // Dry grass strokes.
      const stroke = noise2(x * 2.5, z * 14, 6) * noise2(x * 14, z * 2.5, 7);
      mix(turf, smooth(0.35, 0.6, stroke) * 0.5);
      // Paths: packed earth with a few sunk stones.
      const p = pathAt(x, z);
      if (p > 0) {
        mix([0x4a, 0x47, 0x3f], p * 0.8);
        const s = noise2(x * 1.7, z * 1.7, 11);
        mix(stone, smooth(0.62, 0.68, s) * p * 0.8);
      }
      // The dais: a ring of flagstones round the middle.
      if (r < 5.2) {
        const ang = Math.atan2(z, x);
        const ring = Math.floor(r / 1.3);
        const seg = Math.floor(((ang + PI) / (2 * PI)) * (6 + ring * 6));
        const h = cell(ring, seg, 21);
        const fr = (r / 1.3) % 1;
        const fa = (((ang + PI) / (2 * PI)) * (6 + ring * 6)) % 1;
        const edge = Math.min(fr, 1 - fr, fa * (1 + ring), (1 - fa) * (1 + ring));
        const inner = r < 1.0;
        const wear = smooth(4.6, 5.2, r + (n2 - 0.5) * 1.2);
        mix(stone, (1 - wear) * 0.95);
        c[0] *= 0.85 + h * 0.3;
        c[1] *= 0.85 + h * 0.3;
        c[2] *= 0.85 + h * 0.28;
        if (!inner) mix(grout, (1 - smooth(0.02, 0.07, edge)) * (1 - wear) * 0.9);
      }
      // Beyond the fence: wild, darker.
      mix(out, smooth(ARENA_RADIUS + 0.5, ARENA_RADIUS + 4, r) * 0.7);
      const k = 0.95 + grain * 0.1;
      const o = (j * N + i) * 4;
      px[o] = Math.min(255, c[0] * k);
      px[o + 1] = Math.min(255, c[1] * k);
      px[o + 2] = Math.min(255, c[2] * k);
      px[o + 3] = 255;
    }
  }
  return px;
}

// ---------------------------------------------------------------- headstones --

function stoneColor(rng: Random): Rgb {
  const pick = rng.int(0, 3);
  const hex = [SURFACE.stone, SURFACE.stoneLight, SURFACE.stoneDark, SURFACE.lichen][pick];
  const c = lin(hex);
  const k = rng.range(0.85, 1.1);
  return [c[0] * k, c[1] * k, c[2] * k];
}

function headstone(p: Parts, rng: Random, x: number, z: number, yaw: number): void {
  const lean = rng.range(-0.14, 0.14);
  const roll = rng.range(-0.1, 0.1);
  const c = stoneColor(rng);
  const shape = rng.int(0, 9);
  const s = rng.range(0.85, 1.2);
  const parts: Geometry[] = [];
  if (shape <= 3) {
    // A slab with a rounded top.
    const h = 0.8 * s;
    parts.push(placed(box({ size: [0.62 * s, h, 0.13] }), 0, h / 2, 0));
    parts.push(
      placed(cylinder({ radius: 0.31 * s, height: 0.13, segments: [12, 1] }), 0, h, 0, PI / 2),
    );
  } else if (shape <= 5) {
    // A cross.
    const h = 1.15 * s;
    parts.push(placed(box({ size: [0.13, h, 0.12] }), 0, h / 2, 0));
    parts.push(placed(box({ size: [0.56 * s, 0.13, 0.12] }), 0, h * 0.74, 0));
  } else if (shape <= 7) {
    // A small obelisk.
    const h = 1.25 * s;
    parts.push(
      placed(
        cylinder({ radius: [0.1, 0.17], height: h, segments: [4, 1] }),
        0,
        h / 2 + 0.18,
        0,
        0,
        PI / 4,
      ),
    );
    parts.push(
      placed(
        cylinder({ radius: [0, 0.1], height: 0.18, segments: [4, 1] }),
        0,
        h + 0.27,
        0,
        0,
        PI / 4,
      ),
    );
    parts.push(placed(box({ size: [0.46, 0.2, 0.46] }), 0, 0.1, 0));
  } else {
    // A broken slab, sunk and tipped.
    const h = 0.55 * s;
    parts.push(placed(box({ size: [0.58 * s, h, 0.12] }), 0, h / 2 - 0.05, 0, 0.25));
  }
  if (shape <= 5) parts.push(placed(box({ size: [0.78 * s, 0.12, 0.32] }), 0, 0.06, 0));
  const m = trs(x, -0.02, z, lean, yaw, roll);
  for (const g of parts) {
    p.add(g, c, m);
    shade(g, 0, 1.2, 0.55, x * 3 + z);
  }
  // The grave in front of it: a low mound of earth and turf.
  const fx = Math.sin(yaw) * 1.0;
  const fz = Math.cos(yaw) * 1.0;
  const mound = icosphere({ radius: 1, subdivisions: 1 });
  const mc = rng.chance(0.5) ? lin(SURFACE.soilDark) : lin(SURFACE.moss);
  p.add(mound, mc, trs(x + fx, -0.05, z + fz, 0, yaw, 0, 0.42, 0.16, 0.95));
}

function placed(g: Geometry, x: number, y: number, z: number, pitch = 0, yaw = 0): Geometry {
  // Local placement within a prop, before the prop's own matrix.
  return transformGeometry(g, trs(x, y, z, pitch, yaw, 0));
}

/** True when (x, z) is clear of every obstacle by `pad`. */
function clearOfObstacles(x: number, z: number, pad: number): boolean {
  for (const o of YARD_OBSTACLES) {
    if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return false;
  }
  return true;
}

function scatterHeadstones(p: Parts, rng: Random): number {
  const placedAt: number[] = [];
  let count = 0;
  for (let attempt = 0; attempt < 260 && count < 84; attempt++) {
    const a = rng.range(0, PI * 2);
    const r = Math.sqrt(rng.range(0.04, 1)) * (ARENA_RADIUS - 2.2);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Sparse in the middle, where the fight is.
    if (rng.next() > smooth(6, 15, r)) continue;
    if (!clearOfObstacles(x, z, 1.6)) continue;
    if (pathAt(x, z) > 0.05) continue;
    let near = false;
    for (let i = 0; i < placedAt.length; i += 2) {
      if (Math.hypot(x - placedAt[i], z - placedAt[i + 1]) < 2.0) {
        near = true;
        break;
      }
    }
    if (near) continue;
    placedAt.push(x, z);
    // Faces toward the default camera (south-west), give or take.
    const yaw = -PI / 4 + rng.range(-0.35, 0.35);
    headstone(p, rng, x, z, yaw);
    count++;
  }
  return count;
}

// ------------------------------------------------------------------- crypt --

function crypt(p: Parts, o: YardObstacle): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const local: [Geometry, Rgb][] = [];
  const add = (g: Geometry, c: Rgb, x: number, y: number, z: number, pitch = 0, yaw = 0): void => {
    local.push([placed(g, x, y, z, pitch, yaw), c]);
  };
  // Steps up to the door, a plinth, the house.
  for (let i = 0; i < 3; i++)
    add(box({ size: [2.6 - i * 0.2, 0.18, 0.5] }), sd, 0, 0.09 + i * 0.18, 3.5 - i * 0.4);
  add(box({ size: [5.6, 0.55, 6.2] }), sd, 0, 0.27, 0);
  add(box({ size: [4.6, 3.1, 4.6] }), st, 0, 2.1, -0.5);
  // Portico: four columns, bases, capitals.
  for (const cx of [-1.95, -0.85, 0.85, 1.95]) {
    add(cylinder({ radius: [0.18, 0.22], height: 2.8, segments: [10, 1] }), sl, cx, 1.95, 2.45);
    add(box({ size: [0.55, 0.2, 0.55] }), sd, cx, 0.65, 2.45);
    add(box({ size: [0.55, 0.18, 0.55] }), sl, cx, 3.4, 2.45);
  }
  add(box({ size: [5.2, 0.45, 1.3] }), sl, 0, 3.72, 2.3);
  add(box({ size: [5.0, 0.35, 5.6] }), sd, 0, 3.72, -0.2);
  // Gable roof: a triangular prism.
  const roof = extrude([-2.85, 0, 2.85, 0, 0, 1.55], { depth: 6.4 });
  add(roof, sd, 0, 3.9, -0.15);
  // A cross on the gable.
  add(box({ size: [0.16, 1.0, 0.16] }), sl, 0, 5.75, 2.9);
  add(box({ size: [0.6, 0.15, 0.16] }), sl, 0, 5.95, 2.9);
  // The door: a dark iron-bound slab in a stone frame.
  add(box({ size: [1.7, 2.5, 0.12] }), sl, 0, 1.8, 1.82);
  add(box({ size: [1.3, 2.2, 0.12] }), lin(SURFACE.iron), 0, 1.65, 1.86);
  add(box({ size: [1.32, 0.06, 0.16] }), lin(SURFACE.ironWorn), 0, 1.3, 1.9);
  add(box({ size: [1.32, 0.06, 0.16] }), lin(SURFACE.ironWorn), 0, 2.1, 1.9);
  // Urns at the corners.
  for (const ux of [-2.5, 2.5]) {
    add(
      lathe([0, 0, 0.18, 0.05, 0.25, 0.3, 0.16, 0.5, 0.2, 0.6, 0, 0.62], { segments: 10 }),
      sl,
      ux,
      3.9,
      2.6,
    );
  }
  const m = trs(o.x, 0, o.z, 0, o.yaw, 0);
  for (const [g, c] of local) {
    p.add(g, c, m);
    shade(g, 0, 4.5, 0.55, 3);
  }
}

// ------------------------------------------------------------------- trees --

function tree(p: Parts, rng: Random, o: YardObstacle): void {
  const bark = lin(SURFACE.bark);
  const barkDark = lin(SURFACE.barkDark);
  const branch = (
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    len: number,
    r: number,
    depth: number,
  ): void => {
    const ex = x + dx * len;
    const ey = y + dy * len;
    const ez = z + dz * len;
    const g = cylinder({ radius: [r * 0.62, r], height: 1, segments: [depth > 2 ? 7 : 4, 1] });
    p.add(g, depth > 2 ? barkDark : bark, limb(x, y, z, ex, ey, ez));
    if (depth === 0) return;
    const kids = depth > 3 ? 2 : rng.int(2, 3);
    for (let k = 0; k < kids; k++) {
      const spread = rng.range(0.45, 0.95);
      const turn = rng.range(0, PI * 2);
      // Tilt the direction by `spread` toward a random side, then lift it a little.
      const sx = Math.cos(turn);
      const sz = Math.sin(turn);
      let nx = dx + sx * spread;
      let ny = dy * Math.cos(spread) + 0.15;
      let nz = dz + sz * spread;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      branch(ex, ey, ez, nx, ny, nz, len * rng.range(0.62, 0.8), r * 0.62, depth - 1);
    }
  };
  const lean = 0.12;
  const dx = Math.sin(o.yaw) * lean;
  const dz = Math.cos(o.yaw) * lean;
  branch(o.x, -0.2, o.z, dx, 1, dz, 3.0, 0.42, 5);
  // Roots flaring into the ground.
  for (let k = 0; k < 5; k++) {
    const a = o.yaw + (k / 5) * PI * 2 + rng.range(-0.3, 0.3);
    const g = cylinder({ radius: [0.05, 0.16], height: 1, segments: [4, 1] });
    p.add(
      g,
      barkDark,
      limb(o.x, 0.45, o.z, o.x + Math.cos(a) * 1.2, -0.05, o.z + Math.sin(a) * 1.2),
    );
  }
}

// --------------------------------------------------------------- monuments --

function monument(p: Parts, o: YardObstacle, tall: boolean): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const local: [Geometry, Rgb][] = [];
  const add = (g: Geometry, c: Rgb, x: number, y: number, z: number, pitch = 0, yaw = 0): void => {
    local.push([placed(g, x, y, z, pitch, yaw), c]);
  };
  add(box({ size: [2.6, 0.35, 2.6] }), sd, 0, 0.17, 0);
  add(box({ size: [2.0, 0.4, 2.0] }), sd, 0, 0.55, 0);
  if (tall) {
    // An obelisk on a die.
    add(box({ size: [1.3, 1.1, 1.3] }), st, 0, 1.3, 0);
    add(box({ size: [1.5, 0.18, 1.5] }), sl, 0, 1.92, 0);
    add(
      cylinder({ radius: [0.36, 0.56], height: 4.6, segments: [4, 1] }),
      st,
      0,
      4.3,
      0,
      0,
      PI / 4,
    );
    add(cylinder({ radius: [0, 0.36], height: 0.55, segments: [4, 1] }), sl, 0, 6.87, 0, 0, PI / 4);
  } else {
    // A ringed cross.
    add(box({ size: [1.1, 0.9, 0.7] }), st, 0, 1.2, 0);
    add(box({ size: [0.4, 3.3, 0.32] }), st, 0, 3.3, 0);
    add(box({ size: [1.9, 0.38, 0.32] }), st, 0, 3.95, 0);
    add(torus({ radius: 0.62, tube: 0.1, segments: [6, 20] }), sl, 0, 3.95, 0, PI / 2);
  }
  const m = trs(o.x, 0, o.z, 0, o.yaw, 0);
  for (const [g, c] of local) {
    p.add(g, c, m);
    shade(g, 0, 5, 0.5, o.x);
  }
}

// ------------------------------------------------------------------- grass --

function grass(p: Parts, rng: Random): void {
  const dry = lin(SURFACE.grassDry);
  const pale = lin(SURFACE.grassPale);
  for (let t = 0; t < 520; t++) {
    const a = rng.range(0, PI * 2);
    const r = Math.sqrt(rng.next()) * (ARENA_RADIUS + 6);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (r < 5.5 || pathAt(x, z) > 0.1 || !clearOfObstacles(x, z, 0.4)) continue;
    if (Math.abs(r - ARENA_RADIUS) < 0.5) continue;
    const blades = rng.int(4, 7);
    const c = rng.chance(0.4) ? pale : dry;
    for (let b = 0; b < blades; b++) {
      const h = rng.range(0.2, 0.5);
      const ox = x + rng.range(-0.15, 0.15);
      const oz = z + rng.range(-0.15, 0.15);
      const g = cylinder({ radius: [0, 0.025], height: 1, segments: [3, 1], caps: false });
      p.add(g, c, limb(ox, 0, oz, ox + rng.range(-0.18, 0.18), h, oz + rng.range(-0.18, 0.18)));
      shade(g, 0, h, 0.4, b);
    }
  }
}

// -------------------------------------------------------------- fence, iron --

function fence(p: Parts): void {
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const R = ARENA_RADIUS;
  const gateHalf = 1.9 / R; // radians either side of the gate centre
  const inGate = (a: number): boolean => {
    let d = a - GATE_ANGLE;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) < gateHalf;
  };
  const posts = Math.round((2 * PI * R) / 0.42);
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * PI * 2;
    if (inGate(a)) continue;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const lean = Math.sin(i * 12.9898) * 0.03;
    p.add(box({ size: [0.045, 1.95, 0.045] }), iron, trs(x, 1.27, z, lean, -a, 0));
    p.add(
      cylinder({ radius: [0, 0.055], height: 0.2, segments: [4, 1] }),
      worn,
      trs(x, 2.33, z, lean, -a + PI / 4, 0),
    );
  }
  // Rails, in chords between pillars.
  const chords = 96;
  for (let i = 0; i < chords; i++) {
    const a0 = (i / chords) * PI * 2;
    const a1 = ((i + 1) / chords) * PI * 2;
    if (inGate(a0) || inGate(a1)) continue;
    for (const y of [0.62, 1.95]) {
      p.add(
        cylinder({ radius: 0.028, height: 1, segments: [4, 1], caps: false }),
        worn,
        limb(Math.cos(a0) * R, y, Math.sin(a0) * R, Math.cos(a1) * R, y, Math.sin(a1) * R),
      );
    }
  }
  // The gate: two leaves of bars, standing a little open.
  for (const side of [-1, 1]) {
    const ha = GATE_ANGLE + side * gateHalf;
    const hx = Math.cos(ha) * R;
    const hz = Math.sin(ha) * R;
    // Tangent toward the gate centre.
    const tx = -Math.sin(ha) * -side;
    const tz = Math.cos(ha) * -side;
    // Swing the leaf inward (toward the centre) by 0.5 rad.
    const inx = -Math.cos(ha);
    const inz = -Math.sin(ha);
    const sw = 0.55;
    const lx = tx * Math.cos(sw) + inx * Math.sin(sw);
    const lz = tz * Math.cos(sw) + inz * Math.sin(sw);
    const w = 1.75;
    for (let b = 0; b <= 6; b++) {
      const f = (b / 6) * w;
      const bx = hx + lx * f;
      const bz = hz + lz * f;
      const h = 2.3 + Math.sin((b / 6) * PI) * 0.35;
      p.add(box({ size: [0.04, h, 0.04] }), iron, trs(bx, h / 2 + 0.05, bz));
      p.add(
        cylinder({ radius: [0, 0.05], height: 0.18, segments: [4, 1] }),
        worn,
        trs(bx, h + 0.12, bz),
      );
    }
    for (const y of [0.5, 1.4, 2.1]) {
      p.add(
        cylinder({ radius: 0.03, height: 1, segments: [4, 1], caps: false }),
        worn,
        limb(hx, y, hz, hx + lx * w, y, hz + lz * w),
      );
    }
  }
}

function gatePillars(p: Parts): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const R = ARENA_RADIUS;
  const gateHalf = 1.9 / R;
  for (const side of [-1, 1]) {
    const a = GATE_ANGLE + side * (gateHalf + 0.012);
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const parts = [
      placed(box({ size: [0.75, 3.1, 0.75] }), 0, 1.55, 0),
      placed(box({ size: [0.95, 0.22, 0.95] }), 0, 3.18, 0),
      placed(icosphere({ radius: 0.32, subdivisions: 1 }), 0, 3.6, 0),
    ];
    const m = trs(x, 0, z, 0, -a, 0);
    for (let i = 0; i < parts.length; i++) {
      p.add(parts[i], i === 0 ? st : sl, m);
      shade(parts[i], 0, 3.5, 0.55, side);
    }
  }
}

function brazierStand(p: Parts, o: YardObstacle): void {
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const sd = lin(SURFACE.stoneDark);
  const top = BRAZIER_FIRE_Y - 0.25;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2 + 0.3;
    p.add(
      cylinder({ radius: [0.03, 0.04], height: 1, segments: [4, 1] }),
      iron,
      limb(
        o.x + Math.cos(a) * 0.45,
        0,
        o.z + Math.sin(a) * 0.45,
        o.x + Math.cos(a) * 0.14,
        top,
        o.z + Math.sin(a) * 0.14,
      ),
    );
  }
  const bowl = lathe([0.05, 0, 0.3, 0.08, 0.46, 0.26, 0.5, 0.34], { segments: 14 });
  p.add(bowl, worn, trs(o.x, top - 0.02, o.z));
  p.add(torus({ radius: 0.5, tube: 0.03, segments: [4, 16] }), iron, trs(o.x, top + 0.33, o.z));
  // A low stone base so the fire is grounded.
  p.add(
    cylinder({ radius: [0.55, 0.62], height: 0.14, segments: [8, 1] }),
    sd,
    trs(o.x, 0.05, o.z),
  );
}

// -------------------------------------------------------------------- mist --

const MIST_WGSL = /* wgsl */ `
@fragment fn fs_main(in: VSOut) -> FragOut {
  let d = length(in.local - vec2f(0.5)) * 2.0;
  let soft = 1.0 - smoothstep(0.35, 1.0, d);
  let t = globals.time * 0.03;
  let n = engine_fbm(in.worldPos.xz * 0.12 + vec2f(t, -t * 0.7) + in.params.xy, 4);
  let a = soft * smoothstep(0.3, 0.75, n) * in.params.z;
  let c = engine_fog(in.color.rgb * a, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos);
  var o: FragOut;
  o.color = vec4f(max(c, vec3f(0.0)), a);
  o.emissive = vec4f(0.0);
  return o;
}
`;

const MIST_CARDS = 14;

// -------------------------------------------------------------------- build --

export function createYard(renderer: Renderer): Yard {
  const rng = createRandom('graveward-yard');
  // Ground.
  const groundTex = renderer.textureFromPixels({
    width: GROUND_TEX,
    height: GROUND_TEX,
    data: paintGround(),
    format: 'rgba8unorm-srgb',
    label: 'gw-ground',
  });
  const groundMat = createStandardMaterial(renderer, {
    label: 'gw-ground',
    baseColor: groundTex,
    roughness: 0.95,
    metallic: 0,
  });
  const groundGeo = plane({ size: GROUND_SIZE, segments: 1 });
  const groundMesh = renderer.createMesh({ ...groundGeo, label: 'gw-ground' });
  const groundT = new Transform();

  // Stone, bark, turf.
  const stone = new Parts();
  let monuments = 0;
  for (const o of YARD_OBSTACLES) {
    if (o.kind === 'crypt') crypt(stone, o);
    else if (o.kind === 'tree') tree(stone, rng.fork(`tree-${o.x}`), o);
    else if (o.kind === 'monument') monument(stone, o, monuments++ % 2 === 0);
  }
  const headstones = scatterHeadstones(stone, rng.fork('headstones'));
  gatePillars(stone);
  grass(stone, rng.fork('grass'));
  const stoneMesh = renderer.createMesh({ ...stone.build(), label: 'gw-stone' });
  const stoneMat = createStandardMaterial(renderer, {
    label: 'gw-stone',
    roughness: 0.92,
    metallic: 0,
  });

  // Iron.
  const iron = new Parts();
  fence(iron);
  const braziers = YARD_OBSTACLES.filter((o) => o.kind === 'brazier');
  for (const o of braziers) brazierStand(iron, o);
  const ironMesh = renderer.createMesh({ ...iron.build(), label: 'gw-iron' });
  const ironMat = createStandardMaterial(renderer, {
    label: 'gw-iron',
    roughness: 0.5,
    metallic: 0.7,
  });

  // Fire.
  const flameGeo = lathe([0, -0.5, 0.32, -0.38, 0.42, -0.1, 0.3, 0.2, 0.12, 0.45, 0, 0.6], {
    segments: 8,
  });
  const flameMesh = renderer.createMesh({ ...flameGeo, label: 'gw-flame' });
  const flameMat = createStandardMaterial(renderer, {
    label: 'gw-flame',
    roughness: 1,
    metallic: 0,
  });
  const flames: InstanceList = renderer.createInstanceList(
    flameMesh,
    flameMat,
    braziers.length * (FLAME_TONGUES + 1),
  );
  flames.castShadow = false;
  const flameM = new Float32Array(12);
  const fireTint = new Float32Array([...GLOW.brazier, 1]);
  const coreTint = new Float32Array([...GLOW.brazierCore, 1]);
  const coalTint = new Float32Array([...mul(GLOW.brazier, 0.6), 1]);
  const flameParams = { tint: fireTint as ArrayLike<number>, emissive: 5, castShadow: false };

  // Mist.
  const mistMat: Material = renderer.createMaterial({
    label: 'gw-mist',
    wgsl: MIST_WGSL,
    blend: 'additive',
  });
  const mistMesh: Mesh = renderer.createMesh({ ...plane({ size: 1 }), label: 'gw-mist' });
  const mist = renderer.createInstanceList(mistMesh, mistMat, MIST_CARDS);
  mist.castShadow = false;
  const mistRng = rng.fork('mist');
  const mistTint = new Float32Array([...mul(lin(SURFACE.mist), 0.55), 1]);
  const mistBase = new Float32Array(MIST_CARDS * 4);
  for (let i = 0; i < MIST_CARDS; i++) {
    const a = mistRng.range(0, PI * 2);
    const r = Math.sqrt(mistRng.next()) * (ARENA_RADIUS + 4);
    mistBase[i * 4] = Math.cos(a) * r;
    mistBase[i * 4 + 1] = Math.sin(a) * r;
    mistBase[i * 4 + 2] = mistRng.range(9, 16);
    mistBase[i * 4 + 3] = mistRng.range(0.15, 0.9);
  }
  const mistM = new Float32Array(12);
  const mistParams = new Float32Array(4);
  const mistInst = { tint: mistTint as ArrayLike<number>, params: mistParams as ArrayLike<number> };

  const yard: Yard = {
    braziers,
    headstones,
    layers: YARD_LAYER.all,
    draw(frame, time) {
      const on = yard.layers;
      if (on & YARD_LAYER.ground) {
        frame.mesh(groundMesh, groundMat, groundT, { castShadow: false });
      }
      if (on & YARD_LAYER.stone) frame.mesh(stoneMesh, stoneMat, groundT, { castShadow: true });
      if (on & YARD_LAYER.iron) frame.mesh(ironMesh, ironMat, groundT, { castShadow: true });
      // Fire: three tongues and a bed of coals per brazier, each flickering on its own.
      let n = 0;
      for (let b = 0; b < braziers.length; b++) {
        const o = braziers[b];
        const seed = b * 3.7;
        for (let k = 0; k < FLAME_TONGUES; k++) {
          const ph = time * (7 + k * 2.3) + seed + k * 1.9;
          const f = 0.8 + 0.2 * Math.sin(ph) * Math.sin(ph * 0.53 + 1.3);
          const ang = k * 2.1 + seed;
          const off = k === 0 ? 0 : 0.17;
          const h = (k === 0 ? 0.75 : 0.5) * f;
          const w = (k === 0 ? 0.42 : 0.3) * (1.1 - 0.2 * f);
          trs(
            o.x + Math.cos(ang) * off,
            BRAZIER_FIRE_Y + h * 0.5 - 0.02,
            o.z + Math.sin(ang) * off,
            0.12 * Math.sin(ph * 0.7),
            ang,
            0.12 * Math.sin(ph * 0.9 + 1),
            w,
            h,
            w,
            flameM,
          );
          flameParams.tint = k === 0 ? coreTint : fireTint;
          flameParams.emissive = k === 0 ? 5.5 * f : 4 * f;
          flames.set(n++, flameM, flameParams);
        }
        trs(o.x, BRAZIER_FIRE_Y - 0.05, o.z, 0, seed, 0, 0.95, 0.12, 0.95, flameM);
        flameParams.tint = coalTint;
        flameParams.emissive = 3 + Math.sin(time * 2.1 + seed);
        flames.set(n++, flameM, flameParams);
      }
      if (on & YARD_LAYER.fire) frame.list(flames);
      if (!(on & YARD_LAYER.mist)) return;
      // Mist cards drift slowly and lie flat just above the ground.
      for (let i = 0; i < MIST_CARDS; i++) {
        const bx = mistBase[i * 4];
        const bz = mistBase[i * 4 + 1];
        const size = mistBase[i * 4 + 2];
        const x = bx + Math.sin(time * 0.05 + i) * 2.5;
        const z = bz + Math.cos(time * 0.04 + i * 1.3) * 2.5;
        trs(x, 0.25 + mistBase[i * 4 + 3], z, 0, i * 0.7, 0, size, 1, size, mistM);
        mistParams[0] = i * 3.1;
        mistParams[1] = i * 1.7;
        mistParams[2] = 0.7 + 0.3 * Math.sin(time * 0.1 + i);
        mist.set(i, mistM, mistInst);
      }
      frame.list(mist);
    },
    dispose() {
      flames.destroy();
      mist.destroy();
      for (const m of [groundMesh, stoneMesh, ironMesh, flameMesh, mistMesh]) m.destroy();
      for (const m of [groundMat, stoneMat, ironMat, flameMat, mistMat]) m.destroy();
      groundTex.destroy();
    },
  };
  return yard;
}
