/**
 * The yard: everything in the night that does not move. Built once; drawn in five calls.
 *
 * - ground: one big plane shaded in WGSL (earth, turf and moss; cobbled paths from the dais to
 *   the gate, the crypt, the cross and the south brazier, joined by a ring walk; a flagstone
 *   dais), sharp at any zoom, so the fog and not the clear colour meets the edge of the screen;
 * - stone: every headstone, grave mound, the crypt, the monuments, the low wall, the trees and
 *   the grass, merged into one vertex-coloured mesh;
 * - iron: the railings on the wall, the gate and the brazier stands, one metallic mesh;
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
  WGSL_PBR,
} from '@thunderclap-engine/engine/render';
import { createRandom, type Random } from '../rules/rng';
import { ARENA_RADIUS, YARD_OBSTACLES, type YardObstacle } from '../rules/yard';
import { limb, Parts, shade, trs } from './geo';
import { HERO_LAYER } from './lights';
import { FIRE, lin, mul, type Rgb, SURFACE } from './palette';

/** Ground plane size (metres). */
const GROUND_SIZE = 160;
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

/**
 * The cobbled paths, as spokes from the dais: `[x, z, half width]` of each far end. They give
 * the player bearings: any path leads back to the middle, and each ends at a landmark (the gate,
 * the crypt door, the ringed cross, the south brazier).
 */
const PATH_ENDS: readonly (readonly [number, number, number])[] = [
  [Math.cos(GATE_ANGLE) * (ARENA_RADIUS + 3), Math.sin(GATE_ANGLE) * (ARENA_RADIUS + 3), 1.7],
  [0, -12.4, 1.5],
  [-16.6, 9.2, 1.2],
  [5.4, 19.6, 1.2],
];
/** The ring walk inside the fence: radius and half width. */
const RING_WALK = [22.5, 1.0] as const;
/** Radius of the flagstone dais at the centre. */
const DAIS_RADIUS = 5.2;

/** 0 off a path, 1 on it. The shader draws the same shapes (`GROUND_WGSL`), with a wobble. */
export function pathAt(x: number, z: number): number {
  let m = 0;
  for (const [bx, bz, w] of PATH_ENDS)
    m = Math.max(m, 1 - smooth(w, w + 0.9, segDist(x, z, 0, 0, bx, bz)));
  const ring = Math.abs(Math.hypot(x, z) - RING_WALK[0]);
  return Math.max(m, 1 - smooth(RING_WALK[1], RING_WALK[1] + 0.9, ring));
}

// The slow, broad terms of the ground are worked out once on the CPU and kept in a texture:
// red the earth/turf patches, green the moss, blue the paths, alpha the dark earth round every
// solid thing (dug graves, the crypt's foot, tree roots, scorched ground under the fires).
const BAKE_SIZE = 512;

function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x, z) * amp;
    norm += amp;
    amp *= 0.5;
    x = x * 2.03 + 17.1;
    z = z * 2.03 + 9.7;
  }
  return sum / norm;
}

/** Darken the bake's alpha in an ellipse: 1 at the rim, `depth` inside `inner` (0..1 of it). */
function stain(
  a: Float32Array,
  x: number,
  z: number,
  rx: number,
  rz: number,
  yaw: number,
  inner: number,
  depth: number,
): void {
  const k = BAKE_SIZE / GROUND_SIZE;
  const reach = Math.max(rx, rz);
  const i0 = Math.max(0, Math.floor((x - reach + GROUND_SIZE / 2) * k));
  const i1 = Math.min(BAKE_SIZE - 1, Math.ceil((x + reach + GROUND_SIZE / 2) * k));
  const j0 = Math.max(0, Math.floor((z - reach + GROUND_SIZE / 2) * k));
  const j1 = Math.min(BAKE_SIZE - 1, Math.ceil((z + reach + GROUND_SIZE / 2) * k));
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) / k - GROUND_SIZE / 2 - x;
      const dz = (j + 0.5) / k - GROUND_SIZE / 2 - z;
      const lx = (dx * cs - dz * sn) / rx;
      const lz = (dx * sn + dz * cs) / rz;
      const d = Math.hypot(lx, lz);
      const m = depth + (1 - depth) * smooth(inner, 1, d);
      const at = j * BAKE_SIZE + i;
      a[at] = Math.min(a[at], m);
    }
  }
}

/** `graves` is `[x, z, yaw]` per mound. Exported for the test that times it. */
export function bakeGround(graves: readonly number[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(BAKE_SIZE * BAKE_SIZE * 4);
  const dark = new Float32Array(BAKE_SIZE * BAKE_SIZE).fill(1);
  for (const o of YARD_OBSTACLES) {
    if (o.kind === 'crypt') stain(dark, o.x, o.z, o.r + 2.4, o.r + 2.4, 0, 0.6, 0.5);
    else if (o.kind === 'tree') stain(dark, o.x, o.z, o.r + 2.6, o.r + 2.6, 0, 0.2, 0.55);
    else if (o.kind === 'monument') stain(dark, o.x, o.z, o.r + 1.3, o.r + 1.3, 0, 0.5, 0.55);
    else stain(dark, o.x, o.z, o.r + 1.1, o.r + 1.1, 0, 0.35, 0.5);
  }
  for (let g = 0; g < graves.length; g += 3)
    stain(dark, graves[g], graves[g + 1], 1.1, 1.8, graves[g + 2], 0.5, 0.68);
  const half = GROUND_SIZE / 2;
  for (let j = 0; j < BAKE_SIZE; j++) {
    const z = ((j + 0.5) / BAKE_SIZE) * GROUND_SIZE - half;
    for (let i = 0; i < BAKE_SIZE; i++) {
      const x = ((i + 0.5) / BAKE_SIZE) * GROUND_SIZE - half;
      const at = (j * BAKE_SIZE + i) * 4;
      const r = Math.hypot(x, z);
      out[at] = fbm(x * 0.11, z * 0.11, 4) * 255;
      out[at + 1] = fbm(x * 0.42 + 17, z * 0.42 + 3, 2) * 255;
      let path = 0;
      if (r < RING_WALK[0] + 6) {
        const wob = (valueNoise(x * 0.35 + 5, z * 0.35 + 9) - 0.5) * 1.1;
        for (const [bx, bz, w] of PATH_ENDS)
          path = Math.max(path, 1 - smooth(w, w + 0.9, segDist(x, z, 0, 0, bx, bz) + wob));
        const ring = Math.abs(r - RING_WALK[0]) + wob;
        path = Math.max(path, 1 - smooth(RING_WALK[1], RING_WALK[1] + 0.9, ring));
      }
      out[at + 2] = path * 255;
      out[at + 3] = dark[j * BAKE_SIZE + i] * 255;
    }
  }
  return out;
}

function v3(c: Rgb): string {
  return `vec3f(${c[0].toFixed(5)}, ${c[1].toFixed(5)}, ${c[2].toFixed(5)})`;
}

/**
 * The ground is painted in the fragment shader from world position, so it is sharp at any zoom:
 * earth and turf in broad patches, round cobbles on the paths (thinning to scattered stones at
 * their edges), ringed flagstones on the dais, darker wild ground outside the fence. The broad
 * terms come from one sample of the startup bake (`bakeGround`); only the fine grain, and the
 * cobbles where there is a path, are worked out per pixel. Colours come from the palette;
 * nothing here is saturated.
 */
const GROUND_WGSL = /* wgsl */ `
${WGSL_PBR}

@group(1) @binding(1) var gwSamp: sampler;
@group(1) @binding(2) var gwBake: texture_2d<f32>;

// Rounded stones: x the distance to the nearest joint, y and z two hashes of the stone.
fn gw_stones(p: vec2f) -> vec3f {
  let ip = floor(p);
  let fp = fract(p);
  var f1 = 8.0;
  var f2 = 8.0;
  var id = vec2f(0.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j));
      let o = engine_hash22(ip + g) * 0.7 + 0.15;
      let d = length(g + o - fp);
      if (d < f1) { f2 = f1; f1 = d; id = ip + g; } else if (d < f2) { f2 = d; }
    }
  }
  return vec3f(f2 - f1, engine_hash21(id + 3.7), engine_hash21(id * 1.7 + 11.3));
}

@fragment fn fs_ground(in: VSOut) -> FragOut {
  let p = in.worldPos.xz;
  let r = length(p);
  let bk = textureSampleLevel(gwBake, gwSamp, p / ${GROUND_SIZE.toFixed(1)} + 0.5, 0.0);
  // Earth, turf and moss in broad soft patches, with fine dry-grass strokes on top.
  let n2 = bk.g;
  var c = mix(${v3(lin(SURFACE.soil))}, ${v3(lin(SURFACE.turf))}, smoothstep(0.36, 0.62, bk.r));
  c = mix(c, ${v3(lin(SURFACE.moss))}, smoothstep(0.5, 0.78, n2) * 0.75);
  let q = vec2f(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6);
  let blades = engine_noise(q * vec2f(9.0, 4.5));
  c *= 0.9 + 0.18 * blades;
  // Dug, trodden and scorched earth round every solid thing: it sits them on the ground.
  c *= bk.a;

  // Cobbles on the paths: packed earth below, stones thinning out toward the verge.
  let path = bk.b;
  let dais = ${DAIS_RADIUS.toFixed(2)};
  var fine = 0.5;
  if (path > 0.02 || r < dais + 0.6) { fine = engine_noise(p * 11.0); }
  if (path > 0.02) {
    let st = gw_stones(p * 2.1);
    c = mix(c, ${v3(lin(SURFACE.grout))}, path * 0.7);
    let present = step(st.z, path * 1.5 - 0.12);
    let stone = smoothstep(0.03, 0.12, st.x) * present;
    var sc = mix(${v3(lin(SURFACE.cobbleDark))}, ${v3(lin(SURFACE.cobble))}, st.y);
    sc *= (0.8 + 0.3 * smoothstep(0.05, 0.4, st.x)) * (0.92 + 0.16 * fine);
    c = mix(c, sc, stone);
  }

  // The dais: rings of flagstones round the middle, their outer edge worn into the earth.
  if (r < dais + 0.6) {
    let wear = smoothstep(dais - 0.12, dais + 0.12, r + (n2 - 0.5) * 0.9);
    let ringI = floor(r / 1.3);
    let segs = 6.0 + ringI * 6.0;
    let ang = (atan2(p.y, p.x) + ENGINE_PI) / (2.0 * ENGINE_PI) * segs + ringI * 0.37;
    let h = engine_hash21(vec2f(ringI, floor(ang) % segs) + 21.0);
    let fr = fract(r / 1.3);
    let fa = fract(ang);
    let arc = r * 2.0 * ENGINE_PI / segs;
    let edge = min(min(fr, 1.0 - fr) * 1.3, min(fa, 1.0 - fa) * arc);
    var fc = ${v3(lin(SURFACE.flag))} * (0.8 + 0.26 * h) * (0.94 + 0.12 * fine);
    if (r > 1.3) {
      fc = mix(${v3(lin(SURFACE.grout))}, fc, smoothstep(0.015, 0.05, edge));
    } else {
      // The hub: one round stone with a carved ring.
      fc = ${v3(lin(SURFACE.flag))} * (0.9 + 0.1 * fine);
      fc = mix(fc, ${v3(lin(SURFACE.grout))}, (1.0 - smoothstep(0.03, 0.08, abs(r - 1.25))) * 0.9);
      fc = mix(fc, ${v3(lin(SURFACE.cobbleDark))}, (1.0 - smoothstep(0.02, 0.06, abs(r - 0.7))) * 0.8);
    }
    c = mix(fc, c, wear);
  }

  // Beyond the fence: wild and darker, so the yard reads as the lit place.
  c = mix(c, ${v3(lin(SURFACE.wild))} * (0.8 + 0.4 * blades), smoothstep(${(ARENA_RADIUS + 0.3).toFixed(1)}, ${(ARENA_RADIUS + 3.5).toFixed(1)}, r) * 0.85);

  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  let lit = engine_pbr_layers(
    c, 0.0, 0.96, vec3f(0.0, 1.0, 0.0), v, in.worldPos, 1.0, vec3f(0.0),
    engine_instance_layers(in.flags),
  );
  var o: FragOut;
  o.color = vec4f(lit, 1.0);
  o.emissive = vec4f(0.0, 0.0, 0.0, 1.0);
  engine_write_aux(&o, vec2f(0.96, 0.0), engine_velocity(in));
  return o;
}
`;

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
  const s = rng.range(1.15, 1.55);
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
  // It is heaped high enough for the moon to light one flank and leave the other dark, and the
  // ground bake puts dug earth round its foot.
  const fx = Math.sin(yaw) * 1.05;
  const fz = Math.cos(yaw) * 1.05;
  const mound = icosphere({ radius: 1, subdivisions: 2 });
  const mc = rng.chance(0.5) ? lin(SURFACE.mound) : lin(SURFACE.soil);
  const mh = rng.range(0.2, 0.28);
  p.add(mound, mul(mc, 0.62), trs(x + fx, -0.04, z + fz, 0, yaw, 0, 0.56, mh, 1.02));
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

function scatterHeadstones(p: Parts, rng: Random, graves: number[]): number {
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
    graves.push(x + Math.sin(yaw) * 1.05, z + Math.cos(yaw) * 1.05, yaw);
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

/** Chords of the fence circle between stone piers, and the pier spacing in chords. */
const FENCE_CHORDS = 96;
const PIER_EVERY = 6;
const WALL_H = 0.75;
const GATE_HALF = 2.2 / ARENA_RADIUS; // radians either side of the gate centre

function inGate(a: number): boolean {
  const d = Math.atan2(Math.sin(a - GATE_ANGLE), Math.cos(a - GATE_ANGLE));
  return Math.abs(d) < GATE_HALF;
}

/**
 * The yard's edge in stone: a low wall with a pale coping and a pier every few paces. From the
 * night camera a thin iron fence is a black line on dark ground; the wall top catches the moon,
 * so the edge of the yard reads as a pale band.
 */
function wall(p: Parts): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const R = ARENA_RADIUS;
  for (let i = 0; i < FENCE_CHORDS; i++) {
    const a0 = (i / FENCE_CHORDS) * PI * 2;
    const a1 = ((i + 1) / FENCE_CHORDS) * PI * 2;
    const am = (a0 + a1) / 2;
    if (!inGate(am)) {
      const len = 2 * R * Math.sin(PI / FENCE_CHORDS) + 0.06;
      const x = Math.cos(am) * R;
      const z = Math.sin(am) * R;
      // The chord runs along the tangent; a box's length is its z.
      const yaw = Math.atan2(-Math.sin(am), Math.cos(am));
      const body = box({ size: [0.5, WALL_H, len] });
      p.add(body, i % 2 ? st : sd, trs(x, WALL_H / 2, z, 0, yaw, 0));
      shade(body, 0, WALL_H, 0.6, i);
      p.add(box({ size: [0.66, 0.12, len] }), sl, trs(x, WALL_H + 0.06, z, 0, yaw, 0));
    }
    if (i % PIER_EVERY === 0 && !inGate(a0)) {
      const x = Math.cos(a0) * R;
      const z = Math.sin(a0) * R;
      const pier = box({ size: [0.8, 2.5, 0.8] });
      p.add(pier, st, trs(x, 1.25, z, 0, -a0, 0));
      shade(pier, 0, 2.5, 0.6, i);
      p.add(box({ size: [1.0, 0.2, 1.0] }), sl, trs(x, 2.6, z, 0, -a0, 0));
      p.add(
        cylinder({ radius: [0, 0.5], height: 0.45, segments: [4, 1] }),
        sl,
        trs(x, 2.92, z, 0, -a0 + PI / 4, 0),
      );
    }
  }
}

function fence(p: Parts): void {
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const R = ARENA_RADIUS;
  const gateHalf = GATE_HALF;
  // Railings stand on the wall: stout bars with spear heads.
  const posts = Math.round((2 * PI * R) / 0.62);
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * PI * 2;
    if (inGate(a)) continue;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const lean = Math.sin(i * 12.9898) * 0.03;
    p.add(box({ size: [0.07, 1.45, 0.07] }), iron, trs(x, WALL_H + 0.72, z, lean, -a, 0));
    p.add(
      cylinder({ radius: [0, 0.09], height: 0.26, segments: [4, 1] }),
      worn,
      trs(x, WALL_H + 1.57, z, lean, -a + PI / 4, 0),
    );
  }
  for (let i = 0; i < FENCE_CHORDS; i++) {
    const a0 = (i / FENCE_CHORDS) * PI * 2;
    const a1 = ((i + 1) / FENCE_CHORDS) * PI * 2;
    if (inGate((a0 + a1) / 2)) continue;
    for (const y of [WALL_H + 0.3, WALL_H + 1.3]) {
      p.add(
        cylinder({ radius: 0.04, height: 1, segments: [4, 1], caps: false }),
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
    const w = 2.0;
    for (let b = 0; b <= 6; b++) {
      const f = (b / 6) * w;
      const bx = hx + lx * f;
      const bz = hz + lz * f;
      const h = 2.3 + Math.sin((b / 6) * PI) * 0.35;
      p.add(box({ size: [0.07, h, 0.07] }), iron, trs(bx, h / 2 + 0.05, bz));
      p.add(
        cylinder({ radius: [0, 0.05], height: 0.18, segments: [4, 1] }),
        worn,
        trs(bx, h + 0.12, bz),
      );
    }
    for (const y of [0.5, 1.4, 2.1]) {
      p.add(
        cylinder({ radius: 0.045, height: 1, segments: [4, 1], caps: false }),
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
  const gateHalf = GATE_HALF;
  for (const side of [-1, 1]) {
    const a = GATE_ANGLE + side * (gateHalf + 0.012);
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const parts = [
      placed(box({ size: [1.1, 3.6, 1.1] }), 0, 1.8, 0),
      placed(box({ size: [1.35, 0.26, 1.35] }), 0, 3.72, 0),
      placed(icosphere({ radius: 0.45, subdivisions: 1 }), 0, 4.25, 0),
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

/** Draw options, built once. The ground also takes the Warden's own light (`HERO_LAYER`). */
const GROUND_DRAW = { castShadow: false, layers: 1 | HERO_LAYER } as const;
const PROP_DRAW = { castShadow: true } as const;

export function createYard(renderer: Renderer): Yard {
  const rng = createRandom('graveward-yard');
  // Ground.
  const groundMat = renderer.createMaterial({
    label: 'gw-ground',
    wgsl: GROUND_WGSL,
    fragmentEntry: 'fs_ground',
    // Opaque: the engine's default is alpha, which writes no depth.
    blend: 'opaque',
    aux: true,
    textures: 1,
    sampler: 'linear-clamp',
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
  const graves: number[] = [];
  const headstones = scatterHeadstones(stone, rng.fork('headstones'), graves);
  const bake = renderer.textureFromPixels({
    width: BAKE_SIZE,
    height: BAKE_SIZE,
    data: bakeGround(graves),
    label: 'gw-ground-bake',
  });
  groundMat.setTexture(0, bake);
  gatePillars(stone);
  wall(stone);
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
  const fireTint = new Float32Array([...FIRE.brazier, 1]);
  const coreTint = new Float32Array([...FIRE.brazierCore, 1]);
  const coalTint = new Float32Array([...mul(FIRE.brazier, 0.6), 1]);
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
        frame.mesh(groundMesh, groundMat, groundT, GROUND_DRAW);
      }
      if (on & YARD_LAYER.stone) frame.mesh(stoneMesh, stoneMat, groundT, PROP_DRAW);
      if (on & YARD_LAYER.iron) frame.mesh(ironMesh, ironMat, groundT, PROP_DRAW);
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
    },
  };
  return yard;
}
