/**
 * The yard: everything in the night that does not move. Built once; drawn in five calls.
 *
 * - ground: one plane, its material painted at startup (`yard-ground.ts`);
 * - stone: every headstone, grave mound, the crypt, the monuments, the wall, the gate piers, the
 *   trees, the ruin and the grass, merged into one mesh with one material that gives each kind
 *   of surface (stone, earth, bark, leaf) its own grain from the ground's sheets;
 * - iron: the railings, the gate and its arch, and the brazier stands, one metallic mesh;
 * - flames: the brazier fires, an `InstanceList` re-posed every frame for the flicker;
 * - mist: a few large additive cards drifting low over the ground.
 *
 * Bearings. The camera never turns, so each side of the yard is given its own character and a
 * player can tell where he is from any one screen:
 *
 * - north (up the screen): the gate, tall piers under an iron arch, a cobbled lane running out
 *   between yews; the kept ground, chest tombs and tall pale stones in straight rows;
 * - west (left): the crypt and the old ground, leaning crosses and broken slabs, moss, the oak;
 * - east (right): the new ground, plain round-headed stones in close rows, the yew, and over
 *   the wall the ruined chapel gable;
 * - south (down, toward the camera): the poor ground, wooden crosses and bare earth, the wall
 *   low and its railings broken, a pollard stump. Nothing tall stands here, because anything
 *   tall on the camera's side would stand in front of the fight.
 *
 * Nothing may hide the Warden. Stone that stands between him and the camera is cut away in the
 * stone material (`fs_stone`): a dithered hole along the line of sight, above knee height, so
 * he and the dead next to him show through the crypt, a tree or a pier. It costs no draw.
 *
 * Layout comes from `rules/yard.ts` (C17): the crypt, trees, monuments and braziers stand exactly
 * at those spots. Headstones are decoration only: never on an obstacle, never on a path, none
 * near the middle where the fighting starts.
 */
import {
  arch,
  box,
  cylinder,
  extrude,
  flatShade,
  type Geometry,
  icosphere,
  lathe,
  plane,
  torus,
  transformGeometry,
  tube,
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
import { limb, Parts, sheet, trs } from './geo';
import { HERO_LAYER, HERO_LIGHT_OFFSET } from './lights';
import { FIRE, lin, mul, type Rgb, SURFACE } from './palette';
import { createGround, GATE_ANGLE, GROUND_SIZE, pathAt, smooth } from './yard-ground';

export { bakeGround, GATE_ANGLE, pathAt } from './yard-ground';

/** Height of a brazier's fire above the ground. */
export const BRAZIER_FIRE_Y = 1.25;
const FLAME_TONGUES = 3;

const PI = Math.PI;
const R = ARENA_RADIUS;
const S2 = Math.SQRT1_2;
/** Headstones face the camera. A model faces +z; this yaw turns it to (-x, +z). */
const FACE_CAMERA = -PI / 4;

/** The yard's layers, for the dev scene's toggles. */
export const YARD_LAYER = { ground: 1, stone: 2, iron: 4, fire: 8, mist: 16, all: 31 } as const;

export interface Yard {
  /** Brazier spots (x, z) in `YARD_OBSTACLES` order. */
  readonly braziers: readonly YardObstacle[];
  /** Headstones placed (for tests and the doc). */
  readonly headstones: number;
  /** Milliseconds the CPU spent painting the ground's sheets at startup. */
  readonly groundPaintMs: number;
  /** Layers to draw, a bitmask of `YARD_LAYER` (dev toggle; all by default). */
  layers: number;
  draw(frame: Frame, time: number): void;
  dispose(): void;
}

// ------------------------------------------------------------ stone material --

/** Surface kinds of the stone mesh, carried in each vertex's `uv.x`. */
const K = { stone: 0, earth: 1, bark: 2, leaf: 3, plain: 4 } as const;

function v3(c: Rgb): string {
  return `vec3f(${c[0].toFixed(5)}, ${c[1].toFixed(5)}, ${c[2].toFixed(5)})`;
}

/**
 * One material for everything that stands in the yard. Vertex colour is the base; the grain
 * comes from the ground's soil sheet, projected from the side or from above, so a wall, a
 * headstone and a tree trunk each carry texture at the same density as the ground they stand
 * on. Stone gets rain streaks, lichen on what faces the sky and a damp dark foot. The ambient
 * term is weighted by how much sky a face sees, so a shadowed prop keeps its form.
 */
const STONE_WGSL = /* wgsl */ `
${WGSL_PBR}

@group(1) @binding(1) var gwSamp: sampler;
@group(1) @binding(2) var gwSoil: texture_2d<f32>;
@group(1) @binding(3) var gwSoilN: texture_2d<f32>;

// Where the Warden stands, found from the light he carries: the one point light that reaches
// only his own layer. xyz his chest, w 1 while he is in the yard. Worked out per vertex, so it
// costs the frame no upload and is never a frame late.
@vertex fn vs_stone(v: VertexIn) -> VSOut {
  var o = engine_vertex(v);
  var hero = vec4f(0.0);
  for (var i = 0u; i < lights.point_count; i++) {
    if (lights.point_layers[i >> 2u][i & 3u] == ${HERO_LAYER}u) {
      let lp = lights.points[i].position;
      hero = vec4f(lp.x - (${HERO_LIGHT_OFFSET[0].toFixed(2)}), 1.0, lp.z - (${HERO_LIGHT_OFFSET[2].toFixed(2)}), 1.0);
    }
  }
  o.params = hero;
  return o;
}

fn gw_pick(q: vec3f, top: bool, along_x: bool) -> vec2f {
  let su = select(q.z, q.x, along_x);
  return select(vec2f(su, q.y), q.xz, top);
}

fn gw_ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

@fragment fn fs_stone(in: VSOut) -> FragOut {
  let P = in.worldPos;
  let n0 = normalize(in.normal);
  let an = abs(n0);
  let kind = in.uv.x;
  let top = an.y > 0.72;
  let along_x = an.z >= an.x;
  let is_earth = kind > 0.5 && kind < 1.5;
  let is_bark = kind > 1.5 && kind < 2.5;
  var sc = vec2f(0.55);
  if (is_earth) { sc = vec2f(0.25); }
  if (is_bark) { sc = vec2f(0.8, 0.14); }
  let uv = gw_pick(P, top, along_x) * sc;
  let gx = gw_pick(dpdx(P), top, along_x) * sc;
  let gy = gw_pick(dpdy(P), top, along_x) * sc;
  let s = textureSampleGrad(gwSoil, gwSamp, uv, gx, gy);
  let sn = textureSampleGrad(gwSoilN, gwSamp, uv, gx, gy);
  // A broad, tall read of the same sheet: streaks down a face, blotches across a top.
  let wsc = vec2f(0.19, 0.045);
  let wide = textureSampleGrad(
    gwSoil, gwSamp, gw_pick(P, top, along_x) * wsc + vec2f(0.37, 0.11),
    gw_pick(dpdx(P), top, along_x) * wsc, gw_pick(dpdy(P), top, along_x) * wsc);

  var c = in.color.rgb;
  var rough = 0.9;
  var bump = vec2f(0.0);
  if (kind < 0.5) {
    c *= 0.6 + 0.44 * s.b * 2.0;
    c *= 0.74 + 0.52 * wide.a;
    let lichen = smoothstep(0.5, 0.72, wide.g + n0.y * 0.2 + (s.a - 0.5) * 0.3);
    c = mix(c, ${v3(lin(SURFACE.lichen))} * (0.7 + 0.6 * s.b), lichen * 0.5);
    let mossy = smoothstep(0.55, 0.8, wide.b + n0.y * 0.25) * smoothstep(1.6, 0.2, P.y);
    c = mix(c, ${v3(lin(SURFACE.moss))} * s.r * 2.0, mossy * 0.6);
    c *= mix(0.6, 1.0, smoothstep(0.0, 0.6, P.y));
    bump = (sn.zw * 2.0 - 1.0) * 0.6;
    rough = 0.8 + 0.14 * s.a;
  } else if (is_earth) {
    let g = saturate(((s.g - s.a) * 0.6 - 0.2) * 5.0 + 0.5);
    c = mix(c * s.b * 1.7, ${v3(lin(SURFACE.turf))} * s.r * 2.0, g);
    bump = mix(sn.zw, sn.xy, g) * 2.0 - 1.0;
    rough = 0.93;
  } else if (is_bark) {
    c *= 0.5 + 1.0 * s.a;
    c *= 0.8 + 0.4 * wide.a;
    bump = (sn.zw * 2.0 - 1.0) * vec2f(1.2, 0.3);
    rough = 0.95;
  } else if (kind < 3.5) {
    c *= 0.55 + 1.1 * s.g;
    bump = (sn.xy * 2.0 - 1.0) * 0.9;
    rough = 1.0;
  }

  var tu = vec3f(0.0, 0.0, 1.0);
  var tv = vec3f(0.0, 1.0, 0.0);
  if (along_x) { tu = vec3f(1.0, 0.0, 0.0); }
  if (top) { tu = vec3f(1.0, 0.0, 0.0); tv = vec3f(0.0, 0.0, 1.0); }
  let n = normalize(n0 + tu * bump.x + tv * bump.y);

  // The cut-away: open what stands between the Warden and the camera.
  let to_cam = camera.camera_pos.xyz - in.params.xyz;
  let dir = to_cam / max(length(to_cam), 1e-3);
  let rel = P - in.params.xyz;
  let t = dot(rel, dir);
  let d = length(rel - dir * t);
  // How far the surface stands toward the camera from him, on the ground. The hole is narrow
  // for what he brushes against and wide for what stands well in front of him.
  let tf = dot(rel.xz, normalize(to_cam.xz));
  let wide_hole = smoothstep(0.5, 3.0, tf);
  let open = (1.0 - smoothstep(mix(0.85, 1.15, wide_hole), mix(1.2, 1.6, wide_hole), d))
    * smoothstep(-0.1, 0.12, tf) * smoothstep(0.3, 0.8, P.y) * in.params.w;
  if (open * 1.2 > gw_ign(floor(in.clip.xy)) + 0.1) { discard; }
  // A pale rim round the hole, so it reads as an opening and not as a hole in the picture.
  let rim = smoothstep(0.25, 0.75, open) * (1.0 - smoothstep(0.75, 1.0, open));
  c = mix(c, c * 1.25 + vec3f(0.01), rim * 0.5);

  let v = normalize(camera.camera_pos.xyz - P);
  let sky = 0.58 + 0.42 * n.y;
  let lit = engine_pbr_layers(
    c, 0.0, rough, n, v, P, sky, vec3f(0.0), engine_instance_layers(in.flags),
  );
  var o: FragOut;
  o.color = vec4f(lit, 1.0);
  o.emissive = vec4f(0.0, 0.0, 0.0, 1.0);
  engine_write_aux(&o, vec2f(rough, 0.0), engine_velocity(in));
  return o;
}
`;

// ------------------------------------------------------------------ helpers --

/** A prop under construction in its own space: parts with a colour and a surface kind. */
class Prop {
  private readonly items: [Geometry, Rgb, number][] = [];

  add(
    g: Geometry,
    c: Rgb,
    x = 0,
    y = 0,
    z = 0,
    pitch = 0,
    yaw = 0,
    roll = 0,
    kind: number = K.stone,
  ): this {
    this.items.push([transformGeometry(g, trs(x, y, z, pitch, yaw, roll)), c, kind]);
    return this;
  }

  /** Place the whole prop in the world with `m` and hand its parts to `p`. */
  emit(p: Parts, m: ArrayLike<number>): void {
    for (const [g, c, kind] of this.items) p.add(g, c, m, kind, 0);
  }
}

function tone(c: Rgb, k: number): Rgb {
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** A four-sided spire or cap with flat faces (a `cylinder` of four sides shades as a cone). */
function pyramid(rTop: number, rBottom: number, h: number): Geometry {
  return flatShade(cylinder({ radius: [rTop, rBottom], height: h, segments: [4, 1] }));
}

/** A rough stone: a squashed, faceted lump. */
function rock(p: Parts, rng: Random, x: number, z: number, s: number, c: Rgb): void {
  const g = flatShade(icosphere({ radius: 1, subdivisions: 1 }));
  p.add(
    g,
    tone(c, rng.range(0.8, 1.05)),
    trs(
      x,
      s * 0.12,
      z,
      rng.range(-0.3, 0.3),
      rng.range(0, PI),
      0,
      s * rng.range(0.7, 1.2),
      s * 0.5,
      s,
    ),
    K.stone,
    0,
  );
}

/** True when (x, z) is clear of every obstacle by `pad`. */
function clearOfObstacles(x: number, z: number, pad: number): boolean {
  for (const o of YARD_OBSTACLES) {
    if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return false;
  }
  return true;
}

// ---------------------------------------------------------------- headstones --

const ARC = 9;

/** Slab outlines in x, y (counter-clockwise, foot at y = 0), for `extrude`. */
function roundHead(w: number, h: number): number[] {
  const r = w / 2;
  const hs = h - r;
  const pts = [-r, 0, r, 0];
  for (let i = 0; i <= ARC; i++) {
    const a = (i / ARC) * PI;
    pts.push(r * Math.cos(a), hs + r * Math.sin(a));
  }
  return pts;
}

function pointedHead(w: number, h: number): number[] {
  const r = w / 2;
  const c = r * 0.9;
  const rr = r + c;
  const top = Math.acos(c / rr);
  const hs = h - rr * Math.sin(top);
  const pts = [-r, 0, r, 0];
  for (let i = 0; i <= ARC; i++) {
    const a = (i / ARC) * top;
    pts.push(-c + rr * Math.cos(a), hs + rr * Math.sin(a));
  }
  for (let i = ARC - 1; i >= 0; i--) {
    const a = (i / ARC) * top;
    pts.push(c - rr * Math.cos(a), hs + rr * Math.sin(a));
  }
  return pts;
}

function shoulderedHead(w: number, h: number): number[] {
  const r = w / 2;
  const s = w * 0.16;
  const rr = r - s;
  const neck = s * 0.6;
  const hs = h - rr - neck;
  const pts = [-r, 0, r, 0, r, hs, rr, hs];
  for (let i = 0; i <= ARC; i++) {
    const a = (i / ARC) * PI;
    pts.push(rr * Math.cos(a), hs + neck + rr * Math.sin(a));
  }
  pts.push(-rr, hs, -r, hs);
  return pts;
}

function crossOutline(w: number, h: number): number[] {
  const t = w * 0.13;
  const f = t * 1.5;
  const r = w / 2;
  const ay = h * 0.72;
  return [
    -f,
    0,
    f,
    0,
    t,
    ay - t,
    r,
    ay - t * 1.25,
    r,
    ay + t * 1.25,
    t,
    ay + t,
    t * 1.25,
    h,
    -t * 1.25,
    h,
    -t,
    ay + t,
    -r,
    ay + t * 1.25,
    -r,
    ay - t * 1.25,
    -t,
    ay - t,
  ];
}

function brokenHead(w: number, h: number): number[] {
  const r = w / 2;
  return [
    -r,
    0,
    r,
    0,
    r,
    h * 0.55,
    r * 0.45,
    h * 0.72,
    r * 0.1,
    h * 0.5,
    -r * 0.35,
    h * 0.95,
    -r,
    h * 0.8,
  ];
}

/** The four sides of the yard, by where a spot lies on the screen. */
const NORTH = 0;
const EAST = 1;
const SOUTH = 2;
const WEST = 3;

function sideOf(x: number, z: number): number {
  const up = (x - z) * S2;
  const right = (x + z) * S2;
  if (Math.abs(up) >= Math.abs(right)) return up > 0 ? NORTH : SOUTH;
  return right > 0 ? EAST : WEST;
}

/** A grave's heap of earth: a low, lumpy, long mound that fades into the ground at its skirt. */
function mound(p: Parts, rng: Random, x: number, z: number, yaw: number, c: Rgb): void {
  const h = rng.range(0.05, 0.1);
  const wide = rng.range(0.85, 1.15);
  const long = rng.range(0.8, 1.1);
  const seed = rng.range(0, 50);
  const g = sheet(
    6,
    9,
    (u, v, out) => {
      const lx = (u - 0.5) * 1.5 * wide;
      const lz = (v - 0.5) * 2.5 * long;
      const r = Math.hypot(lx / (0.75 * wide), lz / (1.25 * long));
      const lump = Math.sin(lx * 2.6 + seed) * Math.cos(lz * 1.9 + seed * 1.7) * 0.3;
      out[0] = lx;
      out[1] = h * (1 - smooth(0.0, 1, r)) * (1 + lump) - 0.01;
      out[2] = lz;
    },
    () => 0,
  );
  p.add(g, c, trs(x, 0, z, 0, yaw, 0), K.earth, 0);
}

function headstone(
  p: Parts,
  rng: Random,
  x: number,
  z: number,
  side: number,
  graves: number[],
): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const warm = lin(SURFACE.stoneWarm);
  const lichen = lin(SURFACE.lichen);
  const woodC = lin(SURFACE.wood);
  const prop = new Prop();
  // How far each ground has settled.
  const wild = side === WEST ? 0.22 : side === SOUTH ? 0.16 : side === EAST ? 0.07 : 0.04;
  const yaw = FACE_CAMERA + rng.range(-1, 1) * (0.12 + wild);
  const lean = rng.range(-1, 1) * wild;
  const roll = rng.range(-1, 1) * wild * 0.8;
  const s = rng.range(0.9, 1.15);
  let sink = 0.05;
  const bevel = 0.022;
  if (side === NORTH) {
    const c = tone(rng.chance(0.6) ? sl : st, rng.range(0.9, 1.05));
    if (rng.chance(0.4)) {
      // A chest tomb: a long stone box with a heavy lid, lying along the grave.
      prop.add(box({ size: [1.25, 0.16, 2.35] }), tone(sd, 0.95), 0, 0.08, 1.15);
      prop.add(box({ size: [0.95, 0.56, 2.0] }), c, 0, 0.44, 1.15);
      const lid = extrude([-0.6, 0, 0.6, 0, 0.6, 0.1, 0.42, 0.2, -0.42, 0.2, -0.6, 0.1], {
        depth: 2.25,
        bevel: 0.04,
      });
      prop.add(lid, tone(sl, 0.98), 0, 0.72, 1.15);
      sink = 0;
    } else {
      // A tall pointed stone on a stepped foot.
      const w = 0.72 * s;
      const h = 1.55 * s;
      prop.add(extrude(pointedHead(w, h), { depth: 0.17, bevel }), c, 0, 0.2, 0);
      prop.add(box({ size: [w + 0.3, 0.12, 0.46] }), tone(sd, 1.05), 0, 0.06, 0);
      prop.add(box({ size: [w + 0.14, 0.1, 0.32] }), c, 0, 0.17, 0);
      sink = 0;
    }
  } else if (side === EAST) {
    // Plain stones, all of a kind: round or shouldered heads.
    const c = tone(rng.chance(0.5) ? st : sd, rng.range(0.92, 1.12));
    const w = 0.66 * s;
    const h = rng.range(0.95, 1.2) * s;
    const outline = rng.chance(0.55) ? roundHead(w, h) : shoulderedHead(w, h);
    prop.add(extrude(outline, { depth: 0.15, bevel }), c, 0, 0, 0);
    prop.add(box({ size: [w + 0.2, 0.1, 0.34] }), tone(sd, 0.95), 0, 0.06, 0);
  } else if (side === WEST) {
    // The old ground: crosses, broken slabs and stubs, weathered warm and green.
    const c = tone(rng.chance(0.5) ? lichen : rng.chance(0.5) ? warm : sd, rng.range(0.85, 1.05));
    const pick = rng.int(0, 5);
    if (pick <= 2) {
      const h = rng.range(1.25, 1.6) * s;
      prop.add(extrude(crossOutline(0.74 * s, h), { depth: 0.16, bevel }), c, 0, 0.14, 0);
      prop.add(box({ size: [0.62, 0.2, 0.44] }), tone(c, 0.85), 0, 0.08, 0);
    } else if (pick <= 4) {
      const h = rng.range(0.6, 0.95) * s;
      prop.add(extrude(brokenHead(0.68 * s, h), { depth: 0.15, bevel }), c, 0, 0, 0);
      // The piece that broke off lies beside it.
      prop.add(
        extrude(roundHead(0.5, 0.5), { depth: 0.14, bevel }),
        tone(c, 0.9),
        rng.range(-0.7, 0.7),
        0.06,
        0.55,
        -1.45,
        rng.range(0, 3),
      );
    } else {
      const h = rng.range(1.0, 1.3) * s;
      prop.add(extrude(pointedHead(0.6 * s, h), { depth: 0.16, bevel }), c, 0, 0, 0);
    }
    sink = 0.1;
  } else {
    // The poor ground: a wooden cross, or a stub of field stone.
    if (rng.chance(0.7)) {
      const h = rng.range(1.15, 1.5);
      const c = tone(woodC, rng.range(0.85, 1.1));
      prop.add(box({ size: [0.15, h, 0.1] }), c, 0, h / 2, 0, 0, 0, 0, K.bark);
      prop.add(box({ size: [0.7, 0.14, 0.09] }), c, 0, h * 0.72, 0.04, 0, 0, 0.06, K.bark);
    } else {
      const c = tone(warm, rng.range(0.8, 1.0));
      prop.add(extrude(brokenHead(0.5, 0.45), { depth: 0.2, bevel: 0.03 }), c, 0, 0, 0);
    }
  }
  prop.emit(p, trs(x, -sink, z, lean, yaw, roll));
  // The grave lies in front of its stone, toward the camera.
  const gx = x + Math.sin(yaw) * 1.3;
  const gz = z + Math.cos(yaw) * 1.3;
  const fresh = side === SOUTH || rng.chance(0.3);
  // Only a new grave still has its heap; an old one has sunk back to a stain in the turf.
  if (fresh && rng.chance(0.7))
    mound(p, rng, gx, gz, yaw, tone(lin(SURFACE.mound), rng.range(0.8, 1.0)));
  graves.push(gx, gz, yaw);
}

/**
 * Plots in rows across the screen, each side of the yard at its own density and order.
 * Deterministic from `rng`.
 */
function layHeadstones(p: Parts, rng: Random, graves: number[]): number {
  let count = 0;
  const rowGap = 3.7;
  const plotGap = 2.3;
  for (let b = -R; b <= R; b += rowGap) {
    for (let a = -R; a <= R; a += plotGap) {
      // (a, b) are metres right and up the screen.
      const x0 = (a + b) * S2;
      const z0 = (a - b) * S2;
      const side = sideOf(x0, z0);
      const jitter = side === WEST ? 0.7 : side === SOUTH ? 0.55 : 0.12;
      const keep = side === NORTH ? 0.72 : side === EAST ? 0.92 : side === WEST ? 0.78 : 0.5;
      const x = x0 + rng.range(-jitter, jitter);
      const z = z0 + rng.range(-jitter, jitter);
      const pick = rng.next();
      const r = Math.hypot(x, z);
      if (r < 9 || r > R - 3.2 || pick > keep) continue;
      if (!clearOfObstacles(x, z, 2.2)) continue;
      // Neither the stone nor its grave may lie on a path.
      const gx = x - S2 * 1.3;
      const gz = z + S2 * 1.3;
      if (pathAt(x, z) > 0.02 || pathAt(gx, gz) > 0.02 || pathAt(x - S2 * 2.4, z + S2 * 2.4) > 0.02)
        continue;
      if (!clearOfObstacles(gx, gz, 1.4)) continue;
      headstone(p, rng, x, z, side, graves);
      count++;
    }
  }
  return count;
}

// ------------------------------------------------------------------- crypt --

function crypt(p: Parts, o: YardObstacle): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const dark = lin(SURFACE.socket);
  const c = new Prop();
  // Three worn steps, a plinth with a chamfered course, the house.
  for (let i = 0; i < 3; i++) {
    const step = extrude(
      [-1.5 + i * 0.12, 0, 1.5 - i * 0.12, 0, 1.5 - i * 0.12, 0.17, -1.5 + i * 0.12, 0.17],
      {
        depth: 0.55,
        bevel: 0.03,
      },
    );
    c.add(step, i % 2 ? st : sd, 0, i * 0.17, 3.55 - i * 0.42);
  }
  c.add(box({ size: [5.7, 0.5, 6.3] }), sd, 0, 0.25, 0);
  c.add(box({ size: [5.45, 0.14, 6.05] }), st, 0, 0.57, 0);
  c.add(box({ size: [4.4, 3.1, 4.5] }), st, 0, 2.19, -0.55);
  // Pilasters at the corners and a string course round the walls.
  for (const px of [-2.2, 2.2]) {
    for (const pz of [-2.8, 1.7]) c.add(box({ size: [0.5, 3.1, 0.5] }), sl, px, 2.19, pz);
  }
  c.add(box({ size: [4.6, 0.14, 4.7] }), sl, 0, 1.5, -0.55);
  // Buttresses on the side walls: stepped, leaning into the house.
  const buttress = (): Geometry =>
    extrude([0, 0, 0.85, 0, 0.85, 1.3, 0.5, 2.0, 0.5, 2.5, 0, 3.0], { depth: 0.5, bevel: 0.03 });
  for (const bz of [-1.9, 0.2]) {
    c.add(buttress(), st, 2.2, 0.64, bz);
    c.add(buttress(), st, -2.2, 0.64, bz, 0, PI);
  }
  // The portico: four turned columns under an entablature.
  const column = [
    0.3, 0, 0.3, 0.1, 0.24, 0.16, 0.27, 0.22, 0.21, 0.3, 0.2, 1.6, 0.175, 2.6, 0.24, 2.68, 0.27,
    2.74, 0.27, 2.86,
  ];
  for (const cx of [-2.05, -0.95, 0.95, 2.05]) {
    c.add(box({ size: [0.7, 0.14, 0.7] }), sd, cx, 0.71, 2.5);
    c.add(lathe(column, { segments: 12 }), sl, cx, 0.78, 2.5);
    c.add(box({ size: [0.66, 0.12, 0.66] }), sl, cx, 3.7, 2.5);
  }
  c.add(box({ size: [5.1, 0.34, 1.2] }), st, 0, 3.93, 2.4);
  c.add(box({ size: [5.3, 0.12, 1.4] }), sl, 0, 4.16, 2.4);
  c.add(box({ size: [4.8, 0.48, 5.0] }), st, 0, 3.98, -0.5);
  // The roof: a gable with eaves, and a pediment with a round boss over the door.
  c.add(
    extrude([-3.0, 0, 3.0, 0, 3.0, 0.12, 0, 1.75, -3.0, 0.12], { depth: 6.7, bevel: 0.06 }),
    sd,
    0,
    4.22,
    -0.2,
  );
  c.add(extrude([-2.2, 0, 2.2, 0, 0, 1.12], { depth: 0.12, bevel: 0.03 }), sl, 0, 4.42, 3.14);
  c.add(cylinder({ radius: 0.3, height: 0.1, segments: [14, 1] }), sd, 0, 4.82, 3.22, PI / 2);
  // A cross on the ridge.
  c.add(extrude(crossOutline(0.62, 1.15), { depth: 0.14, bevel: 0.02 }), sl, 0, 5.9, 2.9);
  // The door: a round-headed frame, a black recess, an iron-bound leaf standing ajar.
  c.add(
    arch({ width: 2.2, height: 2.95, depth: 0.42, thickness: 0.36, segments: 12 }),
    sl,
    0,
    2.11,
    1.78,
  );
  c.add(box({ size: [1.5, 2.6, 0.1] }), dark, 0, 1.94, 1.72, 0, 0, 0, K.plain);
  c.add(box({ size: [0.78, 2.35, 0.08] }), lin(SURFACE.iron), 0.36, 1.82, 1.83, 0, 0, 0, K.plain);
  c.add(box({ size: [0.8, 0.07, 0.11] }), lin(SURFACE.ironWorn), 0.36, 1.3, 1.85, 0, 0, 0, K.plain);
  c.add(box({ size: [0.8, 0.07, 0.11] }), lin(SURFACE.ironWorn), 0.36, 2.4, 1.85, 0, 0, 0, K.plain);
  // Urns on the portico's corners.
  const urn = [0, 0, 0.17, 0.04, 0.1, 0.1, 0.26, 0.3, 0.24, 0.46, 0.13, 0.54, 0.19, 0.62, 0, 0.64];
  for (const ux of [-2.4, 2.4]) c.add(lathe(urn, { segments: 10 }), sl, ux, 4.22, 2.75);
  c.emit(p, trs(o.x, 0, o.z, 0, o.yaw, 0));
}

// ------------------------------------------------------------------- trees --

/** One length of trunk or branch. */
function wood(
  p: Parts,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r0: number,
  r1: number,
  c: Rgb,
): void {
  const sides = r0 > 0.2 ? 8 : r0 > 0.07 ? 5 : 3;
  const g = cylinder({ radius: [r1, r0], height: 1, segments: [sides, 1], caps: false });
  p.add(g, c, limb(ax, ay, az, bx, by, bz), K.bark, 0);
}

/**
 * A bare tree: every branch is two lengths with a bend between them, so nothing is straight,
 * and it forks until the twigs. `depth` is how many times it forks.
 */
function bareTree(
  p: Parts,
  rng: Random,
  x: number,
  z: number,
  yaw: number,
  size: number,
  depth: number,
): void {
  const bark = lin(SURFACE.bark);
  const barkDark = lin(SURFACE.barkDark);
  const grow = (
    px: number,
    py: number,
    pz: number,
    dx: number,
    dy: number,
    dz: number,
    len: number,
    r: number,
    d: number,
  ): void => {
    const turn = rng.range(0, PI * 2);
    const kx = Math.cos(turn) * 0.2;
    const kz = Math.sin(turn) * 0.2;
    const mx = px + (dx + kx) * len * 0.5;
    const my = py + dy * len * 0.5;
    const mz = pz + (dz + kz) * len * 0.5;
    const ex = mx + (dx - kx * 0.7) * len * 0.5;
    const ey = my + (dy + 0.06) * len * 0.5;
    const ez = mz + (dz - kz * 0.7) * len * 0.5;
    const c = tone(d >= depth - 1 ? bark : barkDark, d >= depth - 1 ? 1 : 1.1);
    wood(p, px, py, pz, mx, my, mz, r, r * 0.84, c);
    wood(p, mx, my, mz, ex, ey, ez, r * 0.84, r * 0.66, c);
    if (d === 0) return;
    const kids = d >= depth - 1 ? 3 : rng.int(2, 3);
    const base = rng.range(0, PI * 2);
    for (let k = 0; k < kids; k++) {
      const spread = rng.range(0.5, 0.95);
      const a = base + (k / kids) * PI * 2 + rng.range(-0.4, 0.4);
      let nx = dx * Math.cos(spread) + Math.cos(a) * Math.sin(spread);
      let ny = dy * Math.cos(spread) + 0.16;
      let nz = dz * Math.cos(spread) + Math.sin(a) * Math.sin(spread);
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      grow(ex, ey, ez, nx, ny, nz, len * rng.range(0.66, 0.82), r * 0.55, d - 1);
    }
  };
  const lx = Math.sin(yaw) * 0.1;
  const lz = Math.cos(yaw) * 0.1;
  const r = 0.4 * size;
  // The foot flares into the ground, and roots run out from it.
  p.add(
    cylinder({ radius: [r * 1.02, r * 1.7], height: 0.7, segments: [8, 1], caps: false }),
    barkDark,
    trs(x, 0.3, z),
    K.bark,
    0,
  );
  for (let k = 0; k < 5; k++) {
    const a = yaw + (k / 5) * PI * 2 + rng.range(-0.3, 0.3);
    const reach = rng.range(1.0, 1.6) * size;
    wood(
      p,
      x,
      0.5,
      z,
      x + Math.cos(a) * reach,
      -0.06,
      z + Math.sin(a) * reach,
      r * 0.42,
      0.04,
      barkDark,
    );
  }
  grow(x, 0.5, z, lx, 1, lz, 2.5 * size, r, depth);
}

/** A yew: a short many-stemmed trunk under a dark, heavy, rounded head. The one evergreen. */
function yew(p: Parts, rng: Random, x: number, z: number, size: number): void {
  const barkDark = lin(SURFACE.barkDark);
  const leaf = lin(SURFACE.yew);
  const leafLight = lin(SURFACE.yewLight);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * PI * 2 + rng.range(-0.4, 0.4);
    const out = 0.25 * size;
    wood(
      p,
      x + Math.cos(a) * out,
      -0.05,
      z + Math.sin(a) * out,
      x + Math.cos(a) * out * 2.2,
      2.4 * size,
      z + Math.sin(a) * out * 2.2,
      0.26 * size,
      0.14 * size,
      barkDark,
    );
  }
  // The head: a broad flame of foliage, pointed at the top and hanging low, cut into upswept
  // folds; two lower masses lean out of it so the outline is never a cone.
  const head = (cx: number, cz: number, base: number, h: number, w: number, c: Rgb): void => {
    const seed = rng.range(0, 30);
    const folds = 5 + rng.int(0, 2);
    const g = sheet(
      28,
      12,
      (u, v, out) => {
        const a = u * PI * 2;
        // Widest a third of the way up, drawn in underneath, a blunt point on top.
        const prof = Math.sin(PI * v ** 0.62) ** 0.75 * (1 - 0.35 * v);
        const fold =
          1 + 0.09 * Math.sin(a * folds + v * 4 + seed) + 0.05 * Math.sin(a * 13 - v * 11 + seed);
        const r = w * prof * fold;
        const lean = v * v * 0.25 * w;
        out[0] = Math.cos(a) * r + Math.cos(seed) * lean;
        out[1] = v * h;
        out[2] = Math.sin(a) * r + Math.sin(seed) * lean;
      },
      () => 0,
    );
    p.add(g, c, trs(cx, base, cz), K.leaf, 0);
  };
  head(x, z, 1.1 * size, 6.2 * size, 2.5 * size, tone(leaf, 0.8));
  for (let k = 0; k < 2; k++) {
    const a = rng.range(0, PI * 2);
    const d = 1.5 * size;
    head(
      x + Math.cos(a) * d,
      z + Math.sin(a) * d,
      0.9 * size,
      rng.range(3.2, 4.2) * size,
      rng.range(1.4, 1.8) * size,
      tone(k === 0 ? leafLight : leaf, rng.range(0.7, 0.85)),
    );
  }
}

/** A pollard: an old trunk cut off at head height, a knuckled crown, a few thin shoots. */
function pollard(p: Parts, rng: Random, x: number, z: number): void {
  const bark = lin(SURFACE.bark);
  const barkDark = lin(SURFACE.barkDark);
  p.add(
    cylinder({ radius: [0.5, 0.9], height: 0.6, segments: [8, 1], caps: false }),
    barkDark,
    trs(x, 0.25, z),
    K.bark,
    0,
  );
  wood(p, x, 0.4, z, x + 0.12, 1.5, z - 0.08, 0.52, 0.44, barkDark);
  wood(p, x + 0.12, 1.5, z - 0.08, x + 0.05, 2.3, z + 0.05, 0.44, 0.5, barkDark);
  p.add(
    flatShade(icosphere({ radius: 1, subdivisions: 1 })),
    bark,
    trs(x + 0.05, 2.45, z + 0.05, 0.2, 0.4, 0, 0.66, 0.42, 0.62),
    K.bark,
    0,
  );
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * PI * 2 + rng.range(-0.3, 0.3);
    const len = rng.range(1.0, 1.7);
    const sx = x + 0.05 + Math.cos(a) * 0.4;
    const sz = z + 0.05 + Math.sin(a) * 0.4;
    wood(
      p,
      sx,
      2.5,
      sz,
      sx + Math.cos(a) * len * 0.5,
      2.5 + len,
      sz + Math.sin(a) * len * 0.5,
      0.06,
      0.012,
      bark,
    );
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * PI * 2 + 0.5;
    wood(p, x, 0.45, z, x + Math.cos(a) * 1.4, -0.06, z + Math.sin(a) * 1.4, 0.2, 0.04, barkDark);
  }
}

// --------------------------------------------------------------- monuments --

function monument(p: Parts, o: YardObstacle, tall: boolean): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const m = new Prop();
  m.add(box({ size: [2.7, 0.3, 2.7] }), sd, 0, 0.15, 0);
  m.add(box({ size: [2.2, 0.3, 2.2] }), st, 0, 0.45, 0);
  if (tall) {
    // An obelisk on a panelled die.
    m.add(box({ size: [1.45, 0.16, 1.45] }), sl, 0, 0.68, 0);
    m.add(box({ size: [1.25, 1.1, 1.25] }), st, 0, 1.31, 0);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * PI * 2;
      m.add(
        box({ size: [0.8, 0.7, 0.05] }),
        sd,
        Math.sin(a) * 0.63,
        1.31,
        Math.cos(a) * 0.63,
        0,
        a,
      );
    }
    m.add(box({ size: [1.5, 0.14, 1.5] }), sl, 0, 1.93, 0);
    m.add(box({ size: [1.3, 0.1, 1.3] }), st, 0, 2.05, 0);
    m.add(pyramid(0.38, 0.6, 4.5), st, 0, 4.35, 0, 0, PI / 4);
    m.add(pyramid(0, 0.38, 0.6), sl, 0, 6.9, 0, 0, PI / 4);
  } else {
    // A ringed cross on a tapered shaft.
    m.add(pyramid(0.52, 0.72, 0.9), st, 0, 1.05, 0, 0, PI / 4);
    m.add(
      extrude([-0.26, 0, 0.26, 0, 0.19, 2.4, -0.19, 2.4], { depth: 0.3, bevel: 0.04 }),
      st,
      0,
      1.5,
      0,
    );
    m.add(extrude(crossOutline(1.75, 2.2), { depth: 0.3, bevel: 0.04 }), sl, 0, 2.6, 0);
    m.add(torus({ radius: 0.62, tube: 0.09, segments: [6, 22] }), sl, 0, 4.18, 0, PI / 2);
  }
  m.emit(p, trs(o.x, 0, o.z, 0, tall ? o.yaw : FACE_CAMERA, 0));
}

// ------------------------------------------------------------------- grass --

function grass(p: Parts, rng: Random): void {
  const dry = lin(SURFACE.grassDry);
  const pale = lin(SURFACE.grassPale);
  for (let t = 0; t < 560; t++) {
    const a = rng.range(0, PI * 2);
    const r = Math.sqrt(rng.next()) * (R + 12);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (r < 6.5 || pathAt(x, z) > 0.1 || !clearOfObstacles(x, z, 0.4)) continue;
    if (Math.abs(r - R) < 0.6) continue;
    const blades = rng.int(4, 7);
    const c = rng.chance(0.4) ? pale : dry;
    for (let b = 0; b < blades; b++) {
      const h = rng.range(0.22, 0.55);
      const ox = x + rng.range(-0.16, 0.16);
      const oz = z + rng.range(-0.16, 0.16);
      const g = cylinder({ radius: [0, 0.028], height: 1, segments: [3, 1], caps: false });
      // Blades take the ground's light: their normals point up.
      const gv = g.vertices;
      for (let i = 0; i < gv.length; i += 12) {
        gv[i + 3] = 0;
        gv[i + 4] = 1;
        gv[i + 5] = 0;
      }
      p.add(
        g,
        tone(c, rng.range(0.75, 1.05)),
        limb(ox, 0, oz, ox + rng.range(-0.2, 0.2), h, oz + rng.range(-0.2, 0.2)),
        K.plain,
        0,
      );
    }
  }
}

// ---------------------------------------------------------- wall, gate, iron --

/** Chords of the wall's circle, and the spacing of its piers in chords. */
const FENCE_CHORDS = Math.round((ARENA_RADIUS * 16) / 5 / 6) * 6;
const PIER_EVERY = 6;
const WALL_H = 0.75;
/** Half the gate's clear opening, metres. */
const GATE_W = 2.6;
/** Radians either side of the gate's centre that the wall leaves open (the piers stand there). */
const GATE_HALF = (GATE_W + 1.25) / R;

function inGate(a: number): boolean {
  const d = Math.atan2(Math.sin(a - GATE_ANGLE), Math.cos(a - GATE_ANGLE));
  return Math.abs(d) < GATE_HALF;
}

/** 1 at the gate, -1 on the camera's side of the yard. */
function northness(a: number): number {
  return Math.cos(a - GATE_ANGLE);
}

/**
 * The yard's edge: a low stone wall with a ridged coping and a pier every few paces. On the
 * camera's side the piers are short, so they never stand in front of the fight.
 */
function wall(p: Parts, stains: number[]): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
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
      p.add(
        box({ size: [0.5, WALL_H, len] }),
        tone(st, 0.9 + 0.12 * Math.sin(i * 2.4)),
        trs(x, WALL_H / 2, z, 0, yaw, 0),
        K.stone,
        0,
      );
      p.add(
        extrude([-0.36, 0, 0.36, 0, 0.36, 0.07, 0, 0.2, -0.36, 0.07], { depth: len, caps: false }),
        st,
        trs(x, WALL_H, z, 0, yaw, 0),
        K.stone,
        0,
      );
    }
    if (i % PIER_EVERY === 0 && !inGate(a0)) {
      const x = Math.cos(a0) * R;
      const z = Math.sin(a0) * R;
      const h = northness(a0) < -0.3 ? 1.25 : 2.1;
      const pier = new Prop();
      pier.add(box({ size: [0.95, 0.3, 0.95] }), sd, 0, 0.15, 0);
      pier.add(box({ size: [0.78, h, 0.78] }), st, 0, h / 2, 0);
      pier.add(box({ size: [1.0, 0.14, 1.0] }), sl, 0, h + 0.07, 0);
      pier.add(pyramid(0, 0.62, 0.4), sl, 0, h + 0.34, 0, 0, PI / 4);
      pier.emit(p, trs(x, 0, z, 0, -a0, 0));
      stains.push(x, z, 1.5);
    }
  }
}

function railings(p: Parts): void {
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const posts = Math.round((2 * PI * R) / 0.62);
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * PI * 2;
    if (inGate(a)) continue;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const h1 = Math.sin(i * 12.9898) * 43758.5453;
    const hash = h1 - Math.floor(h1);
    // On the camera's side the railings are short and half of them are gone.
    const south = northness(a) < -0.3;
    if (south && hash < 0.45) continue;
    const h = south ? 0.55 + hash * 0.5 : 1.45;
    const lean = (hash - 0.5) * (south ? 0.5 : 0.06);
    p.add(box({ size: [0.07, h, 0.07] }), iron, trs(x, WALL_H + h / 2, z, lean, -a, 0));
    p.add(pyramid(0, 0.09, 0.26), worn, trs(x, WALL_H + h + 0.12, z, lean, -a + PI / 4, 0));
  }
  for (let i = 0; i < FENCE_CHORDS; i++) {
    const a0 = (i / FENCE_CHORDS) * PI * 2;
    const a1 = ((i + 1) / FENCE_CHORDS) * PI * 2;
    const am = (a0 + a1) / 2;
    if (inGate(am)) continue;
    const south = northness(am) < -0.3;
    for (const y of south ? [WALL_H + 0.3] : [WALL_H + 0.3, WALL_H + 1.3]) {
      p.add(
        cylinder({ radius: 0.04, height: 1, segments: [4, 1], caps: false }),
        worn,
        limb(Math.cos(a0) * R, y, Math.sin(a0) * R, Math.cos(a1) * R, y, Math.sin(a1) * R),
      );
    }
  }
}

/**
 * The gate, the yard's north: two tall panelled piers, an iron arch between them and both
 * leaves swung open outward. Built in its own space: x points out of the yard, z along the wall.
 */
function gate(stone: Parts, ironParts: Parts, stains: number[]): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const gx = Math.cos(GATE_ANGLE) * R;
  const gz = Math.sin(GATE_ANGLE) * R;
  const m = trs(gx, 0, gz, 0, -GATE_ANGLE, 0);
  const pz = GATE_W + 0.62;
  const s = new Prop();
  for (const side of [-1, 1]) {
    const z = side * pz;
    s.add(box({ size: [1.65, 0.5, 1.65] }), sd, 0, 0.25, z);
    s.add(box({ size: [1.4, 0.16, 1.4] }), sl, 0, 0.58, z);
    s.add(box({ size: [1.2, 3.6, 1.2] }), st, 0, 2.46, z);
    // A sunk panel on the faces the yard and the lane see.
    for (const fx of [-0.61, 0.61]) s.add(box({ size: [0.05, 2.5, 0.72] }), sd, fx, 2.5, z);
    s.add(box({ size: [1.45, 0.16, 1.45] }), sl, 0, 4.34, z);
    s.add(box({ size: [1.7, 0.2, 1.7] }), st, 0, 4.52, z);
    s.add(pyramid(0, 1.1, 0.75), sl, 0, 4.99, z, 0, PI / 4);
    s.add(icosphere({ radius: 0.3, subdivisions: 2 }), sl, 0, 5.56, z);
    // A short wing of wall runs from each pier to the yard's wall.
    s.add(box({ size: [0.6, 1.5, 1.0] }), st, 0, 0.75, z + side * 1.05);
    s.add(
      extrude([-0.4, 0, 0.4, 0, 0, 0.3], { depth: 1.0, caps: false }),
      sl,
      0,
      1.5,
      z + side * 1.05,
    );
    const wa = GATE_ANGLE + (side * pz) / R;
    stains.push(Math.cos(wa) * R, Math.sin(wa) * R, 2.2);
  }
  s.emit(stone, m);

  const fe = new Prop();
  // The arch: two bows from pier to pier, bars between them, a cross at the crown.
  const bow = (rise: number, y0: number): number[] => {
    const path: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const f = i / 16;
      path.push(0, y0 + Math.sin(f * PI) * rise, (f * 2 - 1) * (pz - 0.5));
    }
    return path;
  };
  fe.add(tube(bow(1.7, 4.45), { radius: 0.055, segments: 5 }), iron);
  fe.add(tube(bow(1.05, 4.45), { radius: 0.045, segments: 5 }), worn);
  for (let i = 1; i < 12; i++) {
    const f = i / 12;
    const z = (f * 2 - 1) * (pz - 0.5);
    const lo = 4.45 + Math.sin(f * PI) * 1.05;
    const hi = 4.45 + Math.sin(f * PI) * 1.7;
    fe.add(box({ size: [0.045, hi - lo, 0.045] }), iron, 0, (lo + hi) / 2, z);
  }
  fe.add(box({ size: [0.07, 0.95, 0.07] }), iron, 0, 6.6, 0);
  fe.add(box({ size: [0.07, 0.07, 0.5] }), iron, 0, 6.75, 0);
  // The leaves: hinged on the piers, swung out along the lane.
  for (const side of [-1, 1]) {
    const hz = side * GATE_W;
    const swing = 1.2;
    const lx = Math.sin(swing);
    const lz = -side * Math.cos(swing);
    const w = GATE_W - 0.1;
    for (let b = 0; b <= 8; b++) {
      const f = b / 8;
      const h = 2.5 + f * f * 0.7;
      const bx = lx * f * w;
      const bz = hz + lz * f * w;
      fe.add(box({ size: [0.065, h, 0.065] }), iron, bx, h / 2 + 0.08, bz);
      fe.add(pyramid(0, 0.07, 0.22), worn, bx, h + 0.19, bz);
    }
    for (const y of [0.45, 1.5, 2.35]) {
      fe.add(
        transformGeometry(
          cylinder({ radius: 0.045, height: 1, segments: [4, 1], caps: false }),
          limb(0, y, hz, lx * w, y, hz + lz * w),
        ),
        worn,
      );
    }
  }
  const items = new Parts();
  fe.emit(items, m);
  ironParts.raw(items.build());
}

function brazierStand(p: Parts, stone: Parts, o: YardObstacle): void {
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const top = BRAZIER_FIRE_Y - 0.25;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2 + 0.3;
    p.add(
      cylinder({ radius: [0.03, 0.045], height: 1, segments: [4, 1] }),
      iron,
      limb(
        o.x + Math.cos(a) * 0.48,
        0.1,
        o.z + Math.sin(a) * 0.48,
        o.x + Math.cos(a) * 0.14,
        top,
        o.z + Math.sin(a) * 0.14,
      ),
    );
  }
  p.add(torus({ radius: 0.3, tube: 0.022, segments: [4, 14] }), iron, trs(o.x, 0.55, o.z));
  const bowl = lathe([0.05, 0, 0.3, 0.08, 0.46, 0.26, 0.5, 0.34, 0.46, 0.36], { segments: 14 });
  p.add(bowl, worn, trs(o.x, top - 0.02, o.z));
  p.add(torus({ radius: 0.5, tube: 0.035, segments: [5, 16] }), iron, trs(o.x, top + 0.33, o.z));
  // A stepped stone foot, so the fire stands on something.
  stone.add(
    cylinder({ radius: [0.7, 0.78], height: 0.12, segments: [8, 1] }),
    lin(SURFACE.stoneDark),
    trs(o.x, 0.05, o.z),
    K.stone,
    0,
  );
  stone.add(
    cylinder({ radius: [0.56, 0.6], height: 0.1, segments: [8, 1] }),
    lin(SURFACE.stone),
    trs(o.x, 0.15, o.z),
    K.stone,
    0,
  );
}

// --------------------------------------------------------- beyond the wall --

/** The ruined chapel east of the yard: one gable with its window, and the stubs of two walls. */
function ruin(p: Parts, rng: Random, x: number, z: number, stains: number[]): void {
  const warm = tone(lin(SURFACE.stoneWarm), 0.8);
  const sd = lin(SURFACE.stoneDark);
  const c = new Prop();
  c.add(
    arch({ width: 8.4, height: 5.4, depth: 0.9, thickness: 2.7, segments: 10 }),
    warm,
    0,
    2.7,
    0,
  );
  c.add(
    extrude(
      [
        -4.2, 0, 4.2, 0, 4.2, 0.7, 2.7, 2.1, 2.0, 1.6, 0.9, 3.5, -0.2, 4.3, -1.3, 3.0, -2.1, 3.3,
        -4.2, 0.8,
      ],
      { depth: 0.9, bevel: 0.05 },
    ),
    tone(warm, 0.95),
    0,
    5.4,
    0,
  );
  c.add(box({ size: [0.24, 3.6, 0.3] }), tone(warm, 1.05), 0, 1.8, 0);
  for (const bx of [-4.5, 4.5]) {
    c.add(
      extrude([-0.6, 0, 0.6, 0, 0.6, 3.2, 0.3, 4.3, -0.6, 4.3], { depth: 1.7, bevel: 0.05 }),
      sd,
      bx,
      0,
      0.3,
    );
  }
  c.add(box({ size: [0.8, 2.6, 6.5] }), warm, -3.9, 1.3, -3.6);
  c.add(box({ size: [0.8, 1.2, 3.6] }), tone(warm, 0.9), -3.9, 0.6, -8.4);
  c.add(box({ size: [0.8, 1.5, 3.8] }), warm, 3.9, 0.75, -2.3);
  c.emit(p, trs(x, 0, z, 0, FACE_CAMERA, 0));
  for (let k = 0; k < 7; k++)
    rock(p, rng, x + rng.range(-6, 4), z + rng.range(-3, 6), rng.range(0.3, 0.7), warm);
  stains.push(x, z, 6.5);
}

/** What stands outside the wall: the far trees, the lane's yews, the ruin, field stones. */
function outside(p: Parts, rng: Random, stains: number[]): void {
  // Screen axes in the world: up the screen and to its right.
  const ux = S2;
  const uz = -S2;
  const rx = S2;
  const rz = S2;
  // Yews line the lane north of the gate.
  for (const [d, off, size] of [
    [R + 6, 5.5, 1.0],
    [R + 6.5, -5.8, 1.1],
    [R + 15, 6.2, 1.15],
    [R + 16, -6.0, 0.95],
    [R + 25, 5.6, 1.1],
    [R + 26, -6.4, 1.2],
  ]) {
    const x = ux * d + rx * off;
    const z = uz * d + rz * off;
    yew(p, rng, x, z, size);
    stains.push(x, z, 3.2);
  }
  // The ruin, east.
  ruin(p, rng, rx * (R + 11), rz * (R + 11), stains);
  // Bare trees: a copse west, a few east and north, a far line that only the haze shows.
  const trees: number[] = [];
  for (let k = 0; k < 6; k++)
    trees.push(-3 * PI * 0.25 + (k - 2.5) * 0.2, R + 5 + (k % 3) * 4.5, 1.15, 3);
  for (let k = 0; k < 16; k++) {
    const a = rng.range(0, PI * 2);
    trees.push(a, rng.range(R + 16, R + 32), rng.range(1.2, 1.6), 3);
  }
  trees.push(GATE_ANGLE + 0.5, R + 7, 1.2, 3, GATE_ANGLE - 0.55, R + 8, 1.1, 3);
  trees.push(PI * 0.25 - 0.42, R + 6, 1.0, 3, PI * 0.25 + 0.5, R + 7.5, 1.2, 3);
  for (let i = 0; i < trees.length; i += 4) {
    const a = trees[i];
    const r = trees[i + 1];
    // Nothing tall on the camera's side.
    if (northness(a) < -0.45) continue;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (pathAt(x, z) > 0 || Math.hypot(x - rx * 41, z - rz * 41) < 8) continue;
    bareTree(p, rng, x, z, rng.range(0, 6), trees[i + 2], trees[i + 3]);
    stains.push(x, z, 2.6);
  }
  // Field stones and low scrub all round, the only things south.
  const warm = lin(SURFACE.stoneWarm);
  const sd = lin(SURFACE.stoneDark);
  for (let k = 0; k < 70; k++) {
    const a = rng.range(0, PI * 2);
    const r = rng.range(R + 1.6, R + 24);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (pathAt(x, z) > 0) continue;
    if (rng.chance(0.6)) rock(p, rng, x, z, rng.range(0.25, 0.75), rng.chance(0.5) ? warm : sd);
    else {
      const s = rng.range(0.45, 0.9);
      p.add(
        icosphere({ radius: 1, subdivisions: 1 }),
        tone(lin(SURFACE.yew), rng.range(0.9, 1.2)),
        trs(x, s * 0.35, z, 0, rng.range(0, PI), 0, s * 1.3, s * 0.7, s),
        K.leaf,
        0,
      );
    }
  }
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
  const graves: number[] = [];
  const stains: number[] = [];

  // Stone, earth, bark, leaf.
  const stone = new Parts();
  const iron = new Parts();
  let monuments = 0;
  let trees = 0;
  for (const o of YARD_OBSTACLES) {
    if (o.kind === 'crypt') crypt(stone, o);
    else if (o.kind === 'monument') monument(stone, o, monuments++ % 2 === 0);
    else if (o.kind === 'tree') {
      // Each of the three is its own tree: the oak west, the yew east, the pollard south.
      const side = sideOf(o.x, o.z);
      const r = rng.fork(`tree-${trees++}`);
      if (side === EAST) yew(stone, r, o.x, o.z, 1.0);
      else if (side === SOUTH) pollard(stone, r, o.x, o.z);
      else bareTree(stone, r, o.x, o.z, o.yaw, 1.15, 4);
    }
  }
  const headstones = layHeadstones(stone, rng.fork('headstones'), graves);
  wall(stone, stains);
  gate(stone, iron, stains);
  outside(stone, rng.fork('outside'), stains);
  grass(stone, rng.fork('grass'));
  railings(iron);
  const braziers = YARD_OBSTACLES.filter((o) => o.kind === 'brazier');
  for (const o of braziers) brazierStand(iron, stone, o);

  // Ground.
  const ground = createGround(renderer, graves, stains);
  const groundMesh = renderer.createMesh({
    ...plane({ size: GROUND_SIZE, segments: 1 }),
    label: 'gw-ground',
  });
  const groundT = new Transform();

  const stoneMesh = renderer.createMesh({ ...stone.build(), label: 'gw-stone' });
  const stoneMat = renderer.createMaterial({
    label: 'gw-stone',
    wgsl: STONE_WGSL,
    vertexEntry: 'vs_stone',
    fragmentEntry: 'fs_stone',
    blend: 'opaque',
    aux: true,
    textures: 2,
    sampler: 'linear-mip-repeat',
  });
  stoneMat.setTexture(0, ground.soil);
  stoneMat.setTexture(1, ground.soilNormal);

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
    const r = Math.sqrt(mistRng.next()) * (R + 4);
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
    groundPaintMs: ground.paintMs,
    layers: YARD_LAYER.all,
    draw(frame, time) {
      const layers = yard.layers;
      if (layers & YARD_LAYER.ground) {
        frame.mesh(groundMesh, ground.material, groundT, GROUND_DRAW);
      }
      if (layers & YARD_LAYER.stone) frame.mesh(stoneMesh, stoneMat, groundT, PROP_DRAW);
      if (layers & YARD_LAYER.iron) frame.mesh(ironMesh, ironMat, groundT, PROP_DRAW);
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
      if (layers & YARD_LAYER.fire) frame.list(flames);
      if (!(layers & YARD_LAYER.mist)) return;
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
      ground.dispose();
      for (const m of [groundMesh, stoneMesh, ironMesh, flameMesh, mistMesh]) m.destroy();
      for (const m of [stoneMat, ironMat, flameMat, mistMat]) m.destroy();
    },
  };
  return yard;
}
