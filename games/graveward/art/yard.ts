/**
 * The yard: everything in the night that does not move. Built once.
 *
 * The yard is seven districts (`rules/yard.ts`, C17) and takes most of a minute to cross, so
 * nothing here is one mesh for the whole map:
 *
 * - ground: one plane, its material painted at startup (`yard-ground.ts`);
 * - chunks: every headstone, grave mound, tomb, tree, wall, tuft and railing, sorted into
 *   square cells of `CHUNK` metres and merged to one mesh per cell. All share one material that
 *   gives each kind of surface (stone, earth, bark, leaf, iron) its own grain. The engine culls
 *   each cell against the camera, so a frame draws the handful round the Warden;
 * - flames: the fires of the braziers nearest the Warden, an `InstanceList` re-posed each frame;
 * - mist: a few large additive cards that keep their place and wrap round the Warden.
 *
 * Bearings. The camera never turns, so every district is given its own stones, trees, ground
 * and edge, and one tall thing to steer by:
 *
 * - chapel court (the middle): the crypt, the ringed cross, the dais; each side of it keeps the
 *   first yard's character (kept ground north, new ground east, poor ground south, old west);
 * - gate yard (north): an avenue of yews up to the great gate, which is shut;
 * - the vaults (north-east): streets of house tombs round a marble needle, a high blank wall;
 * - old rows (east): close straight rows of plain stones, yews, railings;
 * - yew wood (south): yews and oaks over leaf litter, few graves, a thorn hedge for an edge;
 * - the mere (south-west): black pools, reeds, mud, a drowned tower leaning by the lake;
 * - bell field (north-west): open hay with a drystone wall and the bell tower in its corner.
 *
 * Nothing may hide the Warden. Stone that stands between him and the camera is cut away in the
 * stone material (`fs_stone`): a dithered hole along the line of sight, above knee height, so
 * he and the dead next to him show through a tomb, a tree or a pier. Round that, anything tall
 * that stands over the fight (within `CLEAR_R` m of him, and of the Bell-Eater while it is up)
 * thins to a sparse ghost of itself, so a tree's crown or a crypt roof never hides the dead he
 * is fighting. Both cost no draw. On the camera's side of any ground the edge is kept low for
 * the same reason.
 *
 * Layout comes from `rules/yard.ts`: buildings, trees, monuments, pools and braziers stand
 * exactly at those spots. Headstones are decoration only: never on an obstacle, a path or a
 * shrine, none near the middle where the fighting starts.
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
import { KIND_STATS } from '../rules/enemies';
import { createRandom, type Random } from '../rules/rng';
import type { EnemyView } from '../rules/types';
import {
  BELL_GRAVE,
  districtAt,
  mapE,
  mapN,
  mapX,
  mapZ,
  YARD_DISTRICTS,
  YARD_OBSTACLES,
  YARD_SHRINES,
  type YardObstacle,
  yardDepth,
} from '../rules/yard';
import { limb, Parts, sheet, trs } from './geo';
import { HERO_LAYER, HERO_LIGHT_OFFSET } from './lights';
import { createOccupancy, fillOccupancy, OCC_BYTES, OCC_WGSL } from './occupancy';
import { FIRE, GLOW, lin, mul, type Rgb, SURFACE } from './palette';
import {
  createGround,
  GATE_ANGLE,
  GATE_NORTH,
  GROUND_SIZE,
  LAKE_REACH,
  pathAt,
  smooth,
} from './yard-ground';

export { bakeGround, GATE_ANGLE, pathAt } from './yard-ground';

/**
 * How brightly a brazier's fire glows (emissive): the tallest tongue, the others, the coals.
 * At 5.5, 4 and 3 (before wave 13) the bloom turned the whole fire into a white disc 60 px
 * across beside the fonts, which read as a blown-out light and hid the dead under it; at these
 * it is a fire, yellow at the heart and orange round it, and the bloom is a glow, not a disc.
 */
export const FLAME_CORE_GLOW = 1.5;
export const FLAME_TONGUE_GLOW = 1.3;
export const FLAME_COAL_GLOW = 0.9;

/** Height of a brazier's fire above the ground. */
export const BRAZIER_FIRE_Y = 1.25;
const FLAME_TONGUES = 3;

const PI = Math.PI;
/** The map's half-span in map metres (east and north), a little past the farthest fence. */
const MAP_HALF = 114;
/** Side of one cell of the yard's meshes, metres. */
const CHUNK = 40;
/** The most brazier fires drawn and lit at once: the nearest to the Warden. */
export const MAX_FIRES = 6;
/** A brazier farther from the Warden than this is far off screen and neither burns nor lights. */
export const FIRE_RANGE = 44;
/** Where the chapel's ruin stands (map metres): the gap between court, vaults and rows. */
const RUIN = [40.5, 8] as const;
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
  /** Cells the yard's meshes are sorted into, and the triangles in all of them. */
  readonly chunks: number;
  readonly triangles: number;
  /**
   * After `draw`: the braziers that burn this frame, nearest the Warden first, as indices into
   * `braziers` (the first `litCount` entries), and how far each is from him.
   */
  readonly lit: Int16Array;
  readonly litDist: Float32Array;
  litCount: number;
  /** Layers to draw, a bitmask of `YARD_LAYER` (dev toggle; all by default). */
  layers: number;
  /**
   * Where the Bell-Eater stands, and whether it is up: the yard opens a clearing round it as it
   * does round the hero (it opens and closes over `CLEAR_FADE_S`). Set before `draw`.
   */
  bossAt(x: number, z: number, up: boolean): void;
  /**
   * Where the dead stand this frame (`occupancy.ts`): tall stone and trees over them thin as the
   * clearing round the hero does. Set before `draw`.
   */
  occupy(e: EnemyView, hx: number, hz: number): void;
  /** How open the Bell-Eater's clearing is, 0..1 (for tests and the dev probe). */
  readonly bossClear: number;
  /** (`fx`, `fz`) is where the Warden stands: fires and mist are drawn round him. */
  draw(frame: Frame, time: number, fx: number, fz: number): void;
  dispose(): void;
}

// ------------------------------------------------------------ stone material --

/**
 * The clearing round the fight (`fs_stone`). A surface is thinned where the line of sight
 * through it lands, at `CLEAR_CHEST` height, within `CLEAR_R` m of the hero (fading out by
 * `CLEAR_R_EDGE`), or within the wider ring round the Bell-Eater while it is up. Only what
 * stands higher than `CLEAR_LOW` thins, fully from `CLEAR_HIGH`, and at most `CLEAR_MAX` of it
 * goes, so a tree over the fight is a faint screen of itself and not a hole in the world.
 * A roof, what stands higher than `CLEAR_ROOF_LOW` (a crypt's or a mausoleum's), goes almost
 * wholly (`CLEAR_ROOF_MAX`), and so does anything tall within `CLEAR_CORE_R` of the hero: a big
 * roof or wall kept at a fifth is a grey lattice over the whole fight on a phone. The ghost is
 * kept in the ring beyond, so the yard still reads. The edge is 2.4 m wide, so walking slowly under a big roof the clearing slides
 * over it as a soft fade, not a hard dithered line; one he stands by never flickers. The dither
 * is cut in CSS pixels, so a phone's dense screen shows the same grain as a laptop's.
 */
export const CLEAR_CHEST = 0.9;
export const CLEAR_LOW = 1.25;
export const CLEAR_HIGH = 2.0;
export const CLEAR_R = 8;
export const CLEAR_R_EDGE = 10.4;
export const CLEAR_BOSS_R = 6.5;
export const CLEAR_BOSS_R_EDGE = 7.7;
export const CLEAR_MAX = 0.8;
export const CLEAR_ROOF_LOW = 2.6;
export const CLEAR_ROOF_HIGH = 3.4;
export const CLEAR_ROOF_MAX = 0.96;
export const CLEAR_CORE_R = 4.5;
/** Seconds the Bell-Eater's clearing takes to open or close. */
export const CLEAR_FADE_S = 0.2;

/** Surface kinds of the stone mesh, carried in each vertex's `uv.x`. */
// `lamp` is grave-light: a pale surface that glows of itself (a landmark's lit top).
const K = { stone: 0, earth: 1, bark: 2, leaf: 3, plain: 4, iron: 5, lamp: 6 } as const;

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
/**
 * The most light one pixel of stone may give back. The cut-away opens the far side of a yew's
 * head or a tomb's inside, whose faces turn away from the eye; the engine's specular term on
 * such a face, with the Warden's light close above it, ran past a thousand, and bloom spread
 * those few pixels into a white disc 120 px across that hid him (9:24, seed 4242). Brazier-lit
 * marble is about 3 at most, so this costs the yard nothing it shows.
 */
export const STONE_LIT_MAX = 4;

export const STONE_WGSL = /* wgsl */ `
${WGSL_PBR}
${OCC_WGSL}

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
  // The draw's own params carry the Bell-Eater's clearing (x, z, strength) and the art clock
  // (w); keep them aside.
  let boss = o.params;
  o.params = hero;
  o.world = boss.xy;
  o.size = vec2f(boss.z, boss.w);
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
  var metal = 0.0;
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
  } else if (kind > 5.5) {
    rough = 0.6;
  } else if (kind > 4.5) {
    metal = 0.7;
    rough = 0.5;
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
  // The clearing: what stands up over the fight thins to a ghost. Follow the line of sight
  // through this surface down to a dead man's chest height; where it lands within a few metres
  // of the hero (or of the Bell-Eater while it is up) the surface stands over the fight, and
  // most of it is let through. Headstones and low walls stay whole: only what rises above a
  // man's chest thins, and it keeps a sparse screen of itself so the yard still reads.
  let eye = camera.camera_pos.xyz;
  let over = P.y - ${CLEAR_CHEST.toFixed(2)};
  let reach = (eye.y - ${CLEAR_CHEST.toFixed(2)}) / max(eye.y - P.y, 1e-3);
  let lands = eye.xz + (P.xz - eye.xz) * reach;
  let tall = smoothstep(${CLEAR_LOW.toFixed(2)}, ${CLEAR_HIGH.toFixed(2)}, P.y) * step(0.0, over);
  let hero_d = length(lands - in.params.xz);
  let near_hero = (1.0 - smoothstep(${CLEAR_R.toFixed(2)}, ${CLEAR_R_EDGE.toFixed(2)}, hero_d))
    * in.params.w;
  let core = (1.0 - smoothstep(${CLEAR_CORE_R.toFixed(2)}, ${CLEAR_R.toFixed(2)}, hero_d))
    * in.params.w;
  let near_boss = (1.0 - smoothstep(${CLEAR_BOSS_R.toFixed(2)}, ${CLEAR_BOSS_R_EDGE.toFixed(2)},
    length(lands - in.world))) * in.size.x;
  let roof = smoothstep(${CLEAR_ROOF_LOW.toFixed(2)}, ${CLEAR_ROOF_HIGH.toFixed(2)}, P.y);
  // And over the dead wherever they stand (occupancy.ts): a far yew or a crypt between the
  // eye and the crowd thins as it does over the hero, so nothing coming is hidden.
  let crowd = gw_occ(lands);
  let clear = max(
    max(near_hero, near_boss) * tall
      * mix(${CLEAR_MAX.toFixed(2)}, ${CLEAR_ROOF_MAX.toFixed(2)}, max(roof, core)),
    crowd * tall * mix(${CLEAR_MAX.toFixed(2)}, ${CLEAR_ROOF_MAX.toFixed(2)}, roof),
  );
  let dpr = max(globals.targetSize.x / max(globals.logicalSize.x, 1.0), 1.0);
  let dith = gw_ign(floor(in.clip.xy / dpr));
  if (open * 1.2 > dith + 0.1 || clear > dith) { discard; }
  // A pale rim round the hole, so it reads as an opening and not as a hole in the picture.
  let rim = smoothstep(0.25, 0.75, open) * (1.0 - smoothstep(0.75, 1.0, open));
  c = mix(c, c * 1.25 + vec3f(0.01), rim * 0.5);

  let v = normalize(camera.camera_pos.xyz - P);
  let sky = 0.58 + 0.42 * n.y;
  let lit = min(
    engine_pbr_layers(c, metal, rough, n, v, P, sky, vec3f(0.0), engine_instance_layers(in.flags)),
    vec3f(${STONE_LIT_MAX.toFixed(1)}),
  );
  var o: FragOut;
  // Grave-light glows of itself, with a slow uneven breath so it reads as a flame behind horn.
  // On the art clock (in.size.y), not the wall clock, so it holds still when the night does.
  let glow = step(5.5, kind) * (1.5 + 0.35 * sin(in.size.y * 1.7 + P.x * 0.9 + P.z * 1.3));
  o.color = vec4f(lit + in.color.rgb * glow * 0.6, 1.0);
  o.emissive = vec4f(in.color.rgb * glow, 1.0);
  engine_write_aux(&o, vec2f(rough, metal), engine_velocity(in));
  return o;
}
`;

/** The Bell-Eater's clearing one step on: toward 1 while it is up, toward 0 once it is gone. */
export function stepClear(open: number, up: boolean, dt: number): number {
  const k = dt / CLEAR_FADE_S;
  return up ? Math.min(1, open + k) : Math.max(0, open - k);
}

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

/** The yard's parts, sorted into square cells so each cell is one mesh the engine can cull. */
class Chunks {
  readonly map = new Map<string, Parts>();

  at(x: number, z: number): Parts {
    const key = `${Math.floor(x / CHUNK)}.${Math.floor(z / CHUNK)}`;
    let p = this.map.get(key);
    if (!p) {
      p = new Parts();
      this.map.set(key, p);
    }
    return p;
  }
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

/** How many plots are taken in each district (the court keeps its four sides' own). */
const PLOTS: Record<string, number> = {
  gate: 0.34,
  vaults: 0.1,
  rows: 0.84,
  wood: 0.2,
  mere: 0.26,
  field: 0.55,
};

/**
 * Plots in rows across the screen, each district at its own density, order and kind of stone.
 * Deterministic from `rng`.
 */
function layHeadstones(stone: Chunks, rng: Random, graves: number[]): number {
  let count = 0;
  const rowGap = 3.7;
  const plotGap = 2.3;
  for (let n = -MAP_HALF; n <= MAP_HALF; n += rowGap) {
    for (let e = -MAP_HALF; e <= MAP_HALF; e += plotGap) {
      const x0 = mapX(e, n);
      const z0 = mapZ(e, n);
      if (yardDepth(x0, z0) < 2) continue;
      const id = YARD_DISTRICTS[districtAt(x0, z0)].id;
      let side = WEST;
      let keep = PLOTS[id] ?? 0;
      if (id === 'court') {
        side = sideOf(x0, z0);
        keep = side === NORTH ? 0.72 : side === EAST ? 0.92 : side === WEST ? 0.78 : 0.5;
      } else if (id === 'gate' || id === 'vaults') side = NORTH;
      else if (id === 'rows') side = EAST;
      else if (id === 'field') side = SOUTH;
      const jitter = side === WEST ? 0.7 : side === SOUTH ? 0.55 : 0.12;
      const x = x0 + rng.range(-jitter, jitter);
      const z = z0 + rng.range(-jitter, jitter);
      const pick = rng.next();
      const depth = yardDepth(x, z);
      if (Math.hypot(x, z) < 9 || depth < 3.2 || pick > keep) continue;
      // The field is open ground: its few graves keep to the wall. The avenue stays clear.
      if (id === 'field' && depth > 11) continue;
      if (id === 'gate' && Math.abs(mapE(x, z)) < 9.5 && mapN(x, z) > 30) continue;
      if (!clearOfObstacles(x, z, 2.2)) continue;
      // Neither the stone nor its grave may lie on a path.
      const gx = x - S2 * 1.3;
      const gz = z + S2 * 1.3;
      if (pathAt(x, z) > 0.02 || pathAt(gx, gz) > 0.02 || pathAt(x - S2 * 2.4, z + S2 * 2.4) > 0.02)
        continue;
      if (!clearOfObstacles(gx, gz, 1.4)) continue;
      let shrine = false;
      for (const s of YARD_SHRINES) if (Math.hypot(x - s.x, z - s.z) < 3.4) shrine = true;
      if (shrine) continue;
      headstone(stone.at(x, z), rng, x, z, side, graves);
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
  // The string course runs through the house as one slab, below `CLEAR_LOW`: with the roof
  // cleared over the fight one looks down onto it whole, a floor, and not into a dark pit or
  // onto a half-thinned shelf.
  c.add(box({ size: [4.6, 0.14, 4.7] }), sl, 0, 1.12, -0.55);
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
function yew(
  p: Parts,
  rng: Random,
  x: number,
  z: number,
  size: number,
  /** The head's half width in metres at size 1, and how many lower masses lean out of it. */
  wide = 1.8,
  sides = 1,
  /** How high the foliage starts, in metres at size 1: the dead walk under a raised crown. */
  skirt = 1.1,
): void {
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
      (skirt + 1.3) * size,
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
  head(x, z, skirt * size, (7.3 - skirt) * size, wide * size, tone(leaf, 0.8));
  for (let k = 0; k < sides; k++) {
    const a = rng.range(0, PI * 2);
    const d = wide * 0.6 * size;
    head(
      x + Math.cos(a) * d,
      z + Math.sin(a) * d,
      0.9 * size,
      rng.range(3.2, 4.2) * size,
      rng.range(0.56, 0.72) * wide * size,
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

// ---------------------------------------------------------- the vaults' tombs --

/**
 * A house tomb of the vaults, in one of two builds so no street is a row of copies: a temple
 * front (four columns under a slate gable) or a round-headed drum under a slate dome. Its door
 * faces `o.yaw`.
 */
function mausoleum(p: Parts, o: YardObstacle, domed: boolean, k: number): void {
  const mb = tone(lin(SURFACE.marble), 0.86 + 0.05 * (k % 3));
  const st = lin(SURFACE.stone);
  const sd = lin(SURFACE.stoneDark);
  const sl = lin(SURFACE.slate);
  const dark = lin(SURFACE.socket);
  const c = new Prop();
  if (!domed) {
    c.add(box({ size: [6.0, 0.35, 6.2] }), sd, 0, 0.175, 0);
    c.add(box({ size: [5.6, 0.3, 5.8] }), st, 0, 0.5, 0);
    c.add(box({ size: [2.8, 0.22, 0.5] }), st, 0, 0.11, 3.3);
    c.add(box({ size: [4.4, 3.3, 4.0] }), tone(mb, 0.92), 0, 2.3, -0.6);
    c.add(box({ size: [1.25, 2.3, 0.1] }), dark, 0, 1.8, 1.42);
    c.add(box({ size: [1.6, 0.18, 0.16] }), mb, 0, 3.04, 1.46);
    for (const x of [-2.15, -0.8, 0.8, 2.15]) {
      c.add(cylinder({ radius: [0.2, 0.26], height: 3.0, segments: [8, 1] }), mb, x, 2.15, 2.35);
      c.add(box({ size: [0.62, 0.15, 0.62] }), mb, x, 3.72, 2.35);
      c.add(box({ size: [0.62, 0.15, 0.62] }), st, x, 0.72, 2.35);
    }
    c.add(box({ size: [5.2, 0.5, 5.7] }), mb, 0, 4.05, 0);
    c.add(box({ size: [5.5, 0.14, 6.0] }), tone(mb, 1.06), 0, 4.37, 0);
    c.add(extrude([-2.85, 0, 2.85, 0, 0, 1.45], { depth: 6.0 }), sl, 0, 4.44, 0);
    c.add(box({ size: [0.16, 0.16, 6.2] }), sd, 0, 5.9, 0);
    c.add(icosphere({ radius: 0.24, subdivisions: 1 }), mb, 0, 6.1, 3.0);
  } else {
    c.add(
      flatShade(cylinder({ radius: [3.25, 3.4], height: 0.45, segments: [8, 1] })),
      sd,
      0,
      0.22,
      0,
      0,
      PI / 8,
    );
    c.add(
      flatShade(cylinder({ radius: 2.8, height: 3.3, segments: [8, 1] })),
      tone(mb, 0.9),
      0,
      2.1,
      0,
      0,
      PI / 8,
    );
    c.add(
      flatShade(cylinder({ radius: 3.05, height: 0.3, segments: [8, 1] })),
      mb,
      0,
      3.9,
      0,
      0,
      PI / 8,
    );
    c.add(
      lathe([2.8, 0, 2.62, 0.7, 2.15, 1.4, 1.35, 1.95, 0.5, 2.25, 0.16, 2.32], { segments: 12 }),
      sl,
      0,
      4.05,
      0,
    );
    c.add(cylinder({ radius: [0.1, 0.2], height: 0.6, segments: [6, 1] }), mb, 0, 6.65, 0);
    c.add(icosphere({ radius: 0.22, subdivisions: 1 }), mb, 0, 7.1, 0);
    c.add(box({ size: [1.25, 2.3, 0.14] }), dark, 0, 1.6, 2.56);
    for (const x of [-0.88, 0.88]) c.add(box({ size: [0.3, 2.7, 0.3] }), mb, x, 1.8, 2.62);
    c.add(box({ size: [2.3, 0.3, 0.4] }), mb, 0, 3.25, 2.62);
    c.add(box({ size: [2.4, 0.2, 0.6] }), st, 0, 0.1, 3.2);
  }
  c.emit(p, trs(o.x, 0, o.z, 0, o.yaw, 0));
}

/** The vaults' needle: a stepped base, a panelled die and a tall tapering shaft. */
function obelisk(p: Parts, o: YardObstacle): void {
  const mb = lin(SURFACE.marble);
  const st = lin(SURFACE.stone);
  const sd = lin(SURFACE.stoneDark);
  const c = new Prop();
  c.add(box({ size: [3.6, 0.35, 3.6] }), sd, 0, 0.175, 0);
  c.add(box({ size: [2.9, 0.35, 2.9] }), st, 0, 0.525, 0);
  c.add(box({ size: [2.1, 1.5, 2.1] }), tone(mb, 0.9), 0, 1.45, 0);
  for (const a of [0, PI / 2, PI, -PI / 2])
    c.add(
      box({ size: [1.3, 0.95, 0.06] }),
      tone(GLOW.graveLight, 0.3),
      Math.sin(a) * 1.05,
      1.45,
      Math.cos(a) * 1.05,
      0,
      a,
      0,
      K.lamp,
    );
  c.add(box({ size: [2.4, 0.2, 2.4] }), mb, 0, 2.3, 0);
  // Short and broad enough to stand whole in the frame from a street away; its cap is lit.
  c.add(pyramid(0.62, 1.1, 3.6), mb, 0, 4.2, 0, 0, PI / 4);
  c.add(pyramid(0, 0.62, 0.9), GLOW.graveLight, 0, 6.45, 0, 0, PI / 4, 0, K.lamp);
  c.emit(p, trs(o.x, 0, o.z, 0, FACE_CAMERA + PI / 4, 0));
}

// ------------------------------------------------------------------- towers --

/** The mere's drowned tower: a round keep, its top broken to a jagged crown, sunk and leaning. */
function drownedTower(p: Parts, rng: Random, o: YardObstacle): void {
  const w = tone(lin(SURFACE.stoneWarm), 0.74);
  const dark = lin(SURFACE.socket);
  const c = new Prop();
  c.add(
    flatShade(cylinder({ radius: [2.9, 3.35], height: 6.4, segments: [12, 1], caps: false })),
    w,
    0,
    3.0,
    0,
  );
  // It is a shell: the roof and floors fell in long ago. A ring of wall top, and the dark inside.
  c.add(torus({ radius: 2.62, tube: 0.3, segments: [4, 12] }), tone(w, 1.1), 0, 6.15, 0);
  c.add(
    cylinder({ radius: 2.5, height: 0.2, segments: [12, 1] }),
    dark,
    0,
    4.4,
    0,
    0,
    0,
    0,
    K.plain,
  );
  c.add(
    flatShade(cylinder({ radius: [2.45, 2.45], height: 2.0, segments: [12, 1], caps: false })),
    tone(w, 0.45),
    0,
    5.3,
    0,
    PI,
  );
  const crown = [2.7, 1.9, 0.6, 0, 0, 0.9, 2.2, 3.1, 1.4, 0.3, 0, 1.2];
  for (let k = 0; k < 12; k++) {
    const h = crown[k];
    if (h <= 0) continue;
    const a = ((k + 0.5) / 12) * PI * 2;
    c.add(
      box({ size: [1.5, h, 0.62] }),
      tone(w, 0.9 + 0.15 * ((k * 7) % 3)),
      Math.sin(a) * 2.62,
      6.2 + h / 2,
      Math.cos(a) * 2.62,
      0,
      a,
    );
  }
  for (const a of [0.5, 2.3, 4.4]) {
    c.add(
      box({ size: [0.24, 1.3, 0.14] }),
      GLOW.graveLight,
      Math.sin(a) * 3.08,
      3.6,
      Math.cos(a) * 3.08,
      0,
      a,
      0,
      K.lamp,
    );
  }
  c.add(box({ size: [1.3, 2.3, 0.2] }), dark, 0, 1.0, 3.25);
  c.emit(p, trs(o.x, -0.35, o.z, 0.05, FACE_CAMERA, 0.045));
  for (let k = 0; k < 9; k++) {
    const a = rng.range(0, PI * 2);
    const r = rng.range(3.4, 4.4);
    rock(p, rng, o.x + Math.cos(a) * r, o.z + Math.sin(a) * r, rng.range(0.35, 0.8), w);
  }
}

/**
 * The bell house: a squat belfry, broad and low so its whole outline stands in the frame from
 * across the field. Open on all four sides, its lantern burning where the bell hung.
 */
function bellTower(p: Parts, o: YardObstacle): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const slate = lin(SURFACE.slate);
  const dark = lin(SURFACE.socket);
  const light = GLOW.graveLight;
  const c = new Prop();
  c.add(box({ size: [6.6, 0.4, 6.6] }), sd, 0, 0.2, 0);
  c.add(box({ size: [5.6, 1.9, 5.6] }), st, 0, 1.35, 0);
  c.add(box({ size: [5.9, 0.18, 5.9] }), sl, 0, 2.39, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Battered corner buttresses and the belfry's piers above them.
      c.add(pyramid(0.5, 0.85, 2.3), tone(st, 0.9), sx * 2.8, 1.15, sz * 2.8, 0, PI / 4);
      c.add(box({ size: [1.0, 1.7, 1.0] }), st, sx * 2.2, 3.33, sz * 2.2);
    }
  }
  c.add(box({ size: [5.6, 0.4, 5.6] }), st, 0, 4.38, 0);
  c.add(box({ size: [6.0, 0.14, 6.0] }), sl, 0, 4.65, 0);
  c.add(pyramid(0.75, 4.2, 1.5), slate, 0, 5.47, 0, 0, PI / 4);
  // The empty yoke where the bell hung.
  c.add(box({ size: [3.6, 0.22, 0.22] }), lin(SURFACE.wood), 0, 4.0, 0, 0, 0, 0, K.bark);
  // The lantern of the dead on the roof: four posts, a cap, and the light between them.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      c.add(box({ size: [0.14, 1.0, 0.14] }), dark, sx * 0.48, 6.7, sz * 0.48, 0, 0, 0, K.plain);
    }
  }
  c.add(box({ size: [0.95, 0.85, 0.95] }), light, 0, 6.68, 0, 0, 0, 0, K.lamp);
  c.add(pyramid(0, 0.95, 0.6), slate, 0, 7.5, 0, 0, PI / 4);
  // Its light falls through the belfry: the floor under the yoke is pale with it.
  c.add(box({ size: [3.3, 0.06, 3.3] }), tone(light, 0.05), 0, 2.52, 0, 0, 0, 0, K.lamp);
  // A door and a slit on the two faces the camera sees.
  c.add(box({ size: [1.3, 1.6, 0.12] }), dark, 0, 1.2, 2.8);
  c.add(box({ size: [0.12, 0.9, 0.22] }), dark, -2.8, 1.5, 0);
  c.emit(p, trs(o.x, 0, o.z, 0, FACE_CAMERA, 0));
}

// ------------------------------------------------------------ the bell field --

/** A standing stone of the bell field's ring: a rough leaning slab, taller than the Warden. */
function standingStone(p: Parts, rng: Random, o: YardObstacle): void {
  const c = tone(lin(SURFACE.stoneDark), rng.range(0.85, 1.1));
  const h = rng.range(2.5, 3.4);
  const m = new Prop();
  m.add(pyramid(0.4, 0.78, h), c, 0, h / 2 - 0.15, 0, 0, PI / 4);
  m.add(pyramid(0.12, 0.42, 0.5), tone(c, 1.12), 0.05, h + 0.08, 0, 0, PI / 4 + 0.3);
  // Packing stones at its foot.
  for (let k = 0; k < 3; k++) {
    const a = rng.range(0, PI * 2);
    rock(p, rng, o.x + Math.cos(a) * 0.9, o.z + Math.sin(a) * 0.9, rng.range(0.25, 0.4), c);
  }
  m.emit(p, trs(o.x, 0, o.z, rng.range(-0.1, 0.1), o.yaw, rng.range(-0.12, 0.12), 1.25, 1, 0.62));
}

/**
 * The great bell, dug out of its grave and left on its side, cracked, half sunk in the field.
 * Its mouth faces the camera.
 */
function greatBell(p: Parts, o: YardObstacle): void {
  const bronze = lin(SURFACE.bronze);
  const dark = lin(SURFACE.socket);
  const c = new Prop();
  c.add(
    lathe([1.75, 0, 1.9, 0.12, 1.35, 0.9, 1.1, 2.1, 0.8, 2.9, 0.1, 3.0], { segments: 14 }),
    bronze,
    0,
    0,
    0,
    0,
    0,
    0,
    K.plain,
  );
  // Its clapper, fallen into the lip.
  c.add(
    icosphere({ radius: 0.42, subdivisions: 1 }),
    tone(bronze, 1.25),
    0.5,
    -0.1,
    -1.2,
    0,
    0,
    0,
    K.plain,
  );
  c.add(box({ size: [0.16, 1.5, 0.16] }), tone(bronze, 0.8), 0.4, 0.6, -0.9, 0.5, 0, 0.1, K.plain);
  // The dark of its mouth and the crack that silenced it.
  c.add(
    cylinder({ radius: 1.6, height: 0.06, segments: [14, 1] }),
    dark,
    0,
    0.05,
    0,
    0,
    0,
    0,
    K.plain,
  );
  c.add(box({ size: [0.13, 2.1, 0.2] }), dark, 0.2, 1.1, 1.45, -0.42, 0, 0.12, K.plain);
  c.emit(p, trs(o.x, 1.1, o.z, -1.9, FACE_CAMERA, 0.14));
}

/**
 * The bell's own grave in the middle of the field: a long pit lined with broken slabs, flat to
 * the ground (it is walked over, never round).
 */
function bellGrave(p: Parts, rng: Random): void {
  const sd = lin(SURFACE.stoneDark);
  const x = mapX(BELL_GRAVE[0], BELL_GRAVE[1]);
  const z = mapZ(BELL_GRAVE[0], BELL_GRAVE[1]);
  const c = new Prop();
  // The stump of its headstone, at the far end.
  c.add(box({ size: [1.7, 0.8, 0.4] }), sd, 0, 0.4, -6.9, 0.06, 0.05, 0.04);
  c.add(box({ size: [1.0, 0.5, 0.36] }), tone(sd, 1.1), -0.3, 0.95, -6.9, 0.06, 0.05, 0.3);
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * PI * 2 + 0.2;
    const w = rng.range(1.3, 2.0);
    c.add(
      box({ size: [w, 0.1, rng.range(0.6, 0.9)] }),
      tone(sd, rng.range(0.75, 1.1)),
      Math.sin(a) * 2.3,
      0.03,
      Math.cos(a) * 6.0,
      rng.range(-0.02, 0.02),
      a + rng.range(-0.2, 0.2),
      rng.range(-0.02, 0.02),
    );
  }
  c.emit(p, trs(x, 0, z, 0, FACE_CAMERA, 0));
}

// ---------------------------------------------------------- grass and reeds --

/** One tuft: a few thin blades that take the ground's light. */
function tuft(
  p: Parts,
  rng: Random,
  x: number,
  z: number,
  blades: number,
  lo: number,
  hi: number,
  c: Rgb,
): void {
  for (let b = 0; b < blades; b++) {
    const h = rng.range(lo, hi);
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
      limb(
        ox,
        0,
        oz,
        ox + rng.range(-0.2, 0.2) * (hi + 0.5),
        h,
        oz + rng.range(-0.2, 0.2) * (hi + 0.5),
      ),
      K.plain,
      0,
    );
  }
}

/** How thick the tufts grow in each district (0..1), and outside the fence. */
const GRASS: Record<string, number> = {
  court: 0.4,
  gate: 0.3,
  vaults: 0.12,
  rows: 0.35,
  wood: 0.2,
  mere: 0.5,
  field: 1,
};

function grass(stone: Chunks, rng: Random): void {
  const dry = lin(SURFACE.grassDry);
  const pale = lin(SURFACE.grassPale);
  const hay = lin(SURFACE.hay);
  const reed = lin(SURFACE.reed);
  const span = MAP_HALF + 8;
  for (let t = 0; t < 9000; t++) {
    const e = rng.range(-span, span);
    const n = rng.range(-span, span);
    const pick = rng.next();
    const x = mapX(e, n);
    const z = mapZ(e, n);
    const depth = yardDepth(x, z);
    if (depth < -9 || Math.abs(depth) < 0.6) continue;
    const id = YARD_DISTRICTS[districtAt(x, z)].id;
    if (pick > (depth < 0 ? 0.3 : (GRASS[id] ?? 0.3))) continue;
    if (Math.hypot(x, z) < 6.5 || pathAt(x, z) > 0.1 || !clearOfObstacles(x, z, 0.4)) continue;
    if (id === 'mere' && depth < -1) continue;
    const p = stone.at(x, z);
    if (id === 'field') tuft(p, rng, x, z, rng.int(5, 8), 0.35, 0.8, rng.chance(0.5) ? hay : pale);
    else if (id === 'mere') tuft(p, rng, x, z, rng.int(4, 6), 0.4, 0.95, reed);
    else tuft(p, rng, x, z, rng.int(4, 7), 0.22, 0.55, rng.chance(0.4) ? pale : dry);
  }
  // The wood's floor: low ferns and bramble between the trees.
  const fern = lin(SURFACE.yew);
  const wood = YARD_DISTRICTS.find((d) => d.id === 'wood');
  if (wood) {
    for (let t = 0; t < 260; t++) {
      const a = rng.range(0, PI * 2);
      const r = Math.sqrt(rng.next()) * (wood.r + 4);
      const x = wood.x + Math.cos(a) * r;
      const z = wood.z + Math.sin(a) * r;
      const s = rng.range(0.35, 0.7);
      const turn = rng.range(0, PI);
      const k = rng.range(0.75, 1.15);
      if (yardDepth(x, z) < 1 || pathAt(x, z) > 0 || !clearOfObstacles(x, z, 0.8)) continue;
      if (YARD_DISTRICTS[districtAt(x, z)].id !== 'wood') continue;
      stone
        .at(x, z)
        .add(
          flatShade(icosphere({ radius: 1, subdivisions: 1 })),
          tone(fern, k),
          trs(x, s * 0.2, z, 0, turn, 0, s * 1.5, s * 0.55, s * 1.1),
          K.leaf,
          0,
        );
    }
  }
  // Reed beds stand round every pool.
  for (const o of YARD_OBSTACLES) {
    if (o.kind !== 'pool') continue;
    for (let k = 0; k < 16; k++) {
      const a = rng.range(0, PI * 2);
      const r = o.r + rng.range(-0.9, 0.5);
      const x = o.x + Math.cos(a) * r;
      const z = o.z + Math.sin(a) * r;
      tuft(stone.at(x, z), rng, x, z, rng.int(5, 8), 0.7, 1.5, reed);
    }
    for (let k = 0; k < 4; k++) {
      const a = rng.range(0, PI * 2);
      rock(
        stone.at(o.x, o.z),
        rng,
        o.x + Math.cos(a) * (o.r - 0.3),
        o.z + Math.sin(a) * (o.r - 0.3),
        rng.range(0.3, 0.6),
        lin(SURFACE.stoneDark),
      );
    }
  }
}

// ------------------------------------------------------------- the yard's edge --

/** Screen axes in the world: up the screen, and to its right. */
const UPX = S2;
const UPZ = -S2;
const RTX = S2;
const RTZ = S2;

/**
 * True when something tall at (x, z) would stand in front of ground the player can walk on:
 * the camera looks north, so that is any yard within `reach` metres up the screen from it.
 */
function hides(x: number, z: number, reach = 10): boolean {
  for (let t = 1.5; t <= reach; t += 2) {
    for (let s = -2; s <= 2; s += 2) {
      if (yardDepth(x + UPX * t + RTX * s, z + UPZ * t + RTZ * s) > 0.5) return true;
    }
  }
  return false;
}

/** One straight piece of the fence line. */
interface Edge {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Its middle and the way out of the yard from there. */
  mx: number;
  mz: number;
  nx: number;
  nz: number;
  /** District index, the piece's number round that district, and whether a run starts/ends here. */
  d: number;
  k: number;
  first: boolean;
  last: boolean;
  /** On the camera's side of its ground: whatever stands here must be low. */
  south: boolean;
}

const EDGE_LEN = 2.6;

/** The fence line: every district's circle, less the parts that lie inside another district. */
function fenceLine(): Edge[] {
  const out: Edge[] = [];
  for (let d = 0; d < YARD_DISTRICTS.length; d++) {
    const c = YARD_DISTRICTS[d];
    const n = Math.round((2 * PI * c.r) / EDGE_LEN);
    const open: boolean[] = [];
    for (let k = 0; k < n; k++) {
      const am = ((k + 0.5) / n) * PI * 2;
      const mx = c.x + Math.cos(am) * c.r;
      const mz = c.z + Math.sin(am) * c.r;
      let inside = false;
      for (let j = 0; j < YARD_DISTRICTS.length; j++) {
        const o = YARD_DISTRICTS[j];
        if (j !== d && Math.hypot(mx - o.x, mz - o.z) < o.r - 0.05) inside = true;
      }
      open.push(!inside);
    }
    for (let k = 0; k < n; k++) {
      if (!open[k]) continue;
      const a0 = (k / n) * PI * 2;
      const a1 = ((k + 1) / n) * PI * 2;
      const am = (a0 + a1) / 2;
      const nx = Math.cos(am);
      const nz = Math.sin(am);
      out.push({
        ax: c.x + Math.cos(a0) * c.r,
        az: c.z + Math.sin(a0) * c.r,
        bx: c.x + Math.cos(a1) * c.r,
        bz: c.z + Math.sin(a1) * c.r,
        mx: c.x + nx * c.r,
        mz: c.z + nz * c.r,
        nx,
        nz,
        d,
        k,
        first: !open[(k + n - 1) % n],
        last: !open[(k + 1) % n],
        south: nx * UPX + nz * UPZ < -0.3,
      });
    }
  }
  return out;
}

const WALL_H = 0.75;
/** Half the great gate's clear opening, metres, before its scale. */
const GATE_W = 2.6;
const GATE_SCALE = 1.35;
const GATE_X = mapX(0, GATE_NORTH);
const GATE_Z = mapZ(0, GATE_NORTH);

/** A square pier with a pointed cap. */
function pier(p: Parts, x: number, z: number, yaw: number, h: number, w: number, c: Rgb): void {
  const sl = lin(SURFACE.stoneLight);
  const q = new Prop();
  q.add(box({ size: [w + 0.17, 0.3, w + 0.17] }), lin(SURFACE.stoneDark), 0, 0.15, 0);
  q.add(box({ size: [w, h, w] }), c, 0, h / 2, 0);
  q.add(box({ size: [w + 0.22, 0.14, w + 0.22] }), sl, 0, h + 0.07, 0);
  q.add(pyramid(0, (w + 0.1) * 0.7, 0.4), sl, 0, h + 0.34, 0, 0, PI / 4);
  q.emit(p, trs(x, 0, z, 0, yaw, 0));
}

/**
 * The kept districts' edge (court, rows, gate yard): a low stone wall with a ridged coping, a
 * pier every few paces and iron railings on top. On the camera's side the piers are short and
 * half the railings are gone, so they never stand in front of the fight.
 */
function railedWall(p: Parts, iron: Parts, e: Edge, stains: number[]): void {
  const st = lin(SURFACE.stone);
  const ir = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const dx = e.bx - e.ax;
  const dz = e.bz - e.az;
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  p.add(
    box({ size: [0.5, WALL_H, len + 0.06] }),
    tone(st, 0.9 + 0.12 * Math.sin(e.k * 2.4)),
    trs(e.mx, WALL_H / 2, e.mz, 0, yaw, 0),
    K.stone,
    0,
  );
  p.add(
    extrude([-0.36, 0, 0.36, 0, 0.36, 0.07, 0, 0.2, -0.36, 0.07], {
      depth: len + 0.06,
      caps: false,
    }),
    st,
    trs(e.mx, WALL_H, e.mz, 0, yaw, 0),
    K.stone,
    0,
  );
  const ph = e.south ? 1.25 : 2.1;
  if (e.k % 3 === 0 || e.first) {
    pier(p, e.ax, e.az, yaw, ph, 0.78, st);
    stains.push(e.ax, e.az, 1.5);
  }
  if (e.last) {
    pier(p, e.bx, e.bz, yaw, ph, 0.78, st);
    stains.push(e.bx, e.bz, 1.5);
  }
  const posts = Math.round(len / 0.62);
  for (let i = 0; i < posts; i++) {
    const t = (i + 0.5) / posts;
    const x = e.ax + dx * t;
    const z = e.az + dz * t;
    const h1 = Math.sin((e.d * 331 + e.k * 17 + i) * 12.9898) * 43758.5453;
    const hash = h1 - Math.floor(h1);
    if (e.south && hash < 0.45) continue;
    const h = e.south ? 0.55 + hash * 0.5 : 1.45;
    const lean = (hash - 0.5) * (e.south ? 0.5 : 0.06);
    iron.add(box({ size: [0.07, h, 0.07] }), ir, trs(x, WALL_H + h / 2, z, lean, yaw, 0));
    iron.add(pyramid(0, 0.09, 0.26), worn, trs(x, WALL_H + h + 0.12, z, lean, yaw + PI / 4, 0));
  }
  for (const y of e.south ? [WALL_H + 0.3] : [WALL_H + 0.3, WALL_H + 1.3]) {
    iron.add(
      cylinder({ radius: 0.04, height: 1, segments: [4, 1], caps: false }),
      worn,
      limb(e.ax, y, e.az, e.bx, y, e.bz),
    );
  }
}

/** The vaults' edge: a high blank wall of pale dressed stone, buttressed. Low toward the camera. */
function highWall(p: Parts, e: Edge, stains: number[]): void {
  const mb = tone(lin(SURFACE.marble), 0.72 + 0.06 * Math.sin(e.k * 1.9));
  const dx = e.bx - e.ax;
  const dz = e.bz - e.az;
  const len = Math.hypot(dx, dz) + 0.08;
  const yaw = Math.atan2(dx, dz);
  const h = e.south ? 0.95 : 2.7;
  p.add(box({ size: [0.7, h, len] }), mb, trs(e.mx, h / 2, e.mz, 0, yaw, 0), K.stone, 0);
  p.add(
    box({ size: [0.95, 0.16, len] }),
    lin(SURFACE.stoneLight),
    trs(e.mx, h + 0.08, e.mz, 0, yaw, 0),
    K.stone,
    0,
  );
  if (e.k % 3 === 0 || e.first) {
    const q = new Prop();
    q.add(box({ size: [1.15, h + 0.35, 1.0] }), tone(mb, 0.92), 0, (h + 0.35) / 2, 0);
    q.add(pyramid(0, 0.85, 0.45), lin(SURFACE.slate), 0, h + 0.57, 0, 0, PI / 4);
    q.emit(p, trs(e.ax, 0, e.az, 0, yaw, 0));
    stains.push(e.ax, e.az, 1.6);
  }
}

/** The wood's edge: a thorn hedge, thick and dark, with stones at its foot. */
function hedge(p: Parts, rng: Random, e: Edge): void {
  const leaf = lin(SURFACE.yew);
  for (let i = 0; i < 2; i++) {
    const t = (i + 0.5) / 2 + rng.range(-0.1, 0.1);
    const x = e.ax + (e.bx - e.ax) * t + e.nx * rng.range(0, 0.5);
    const z = e.az + (e.bz - e.az) * t + e.nz * rng.range(0, 0.5);
    const h = e.south ? rng.range(0.45, 0.75) : rng.range(1.0, 1.7);
    p.add(
      flatShade(icosphere({ radius: 1, subdivisions: 1 })),
      tone(leaf, rng.range(0.8, 1.15)),
      trs(x, h * 0.55, z, 0, rng.range(0, PI), 0, rng.range(0.9, 1.25), h, rng.range(0.8, 1.1)),
      K.leaf,
      0,
    );
  }
  if (rng.chance(0.35))
    rock(p, rng, e.mx - e.nx * 0.5, e.mz - e.nz * 0.5, rng.range(0.3, 0.6), lin(SURFACE.stoneDark));
}

/** The mere's edge: rotten piles driven into the mud at the water line, and reeds. */
function piles(p: Parts, rng: Random, e: Edge): void {
  const wd = lin(SURFACE.wood);
  const reed = lin(SURFACE.reed);
  for (let i = 0; i < 3; i++) {
    if (rng.chance(0.25)) continue;
    const t = (i + 0.5) / 3 + rng.range(-0.1, 0.1);
    const x = e.ax + (e.bx - e.ax) * t + e.nx * 0.3;
    const z = e.az + (e.bz - e.az) * t + e.nz * 0.3;
    const h = e.south ? rng.range(0.3, 0.65) : rng.range(0.6, 1.35);
    const r = rng.range(0.08, 0.13);
    p.add(
      cylinder({ radius: [r * 0.8, r], height: 1, segments: [5, 1] }),
      tone(wd, rng.range(0.7, 1.0)),
      limb(x, -0.1, z, x + rng.range(-0.2, 0.2), h, z + rng.range(-0.2, 0.2)),
      K.bark,
      0,
    );
  }
  if (rng.chance(0.7)) {
    const x = e.mx + e.nx * rng.range(0.6, 1.8);
    const z = e.mz + e.nz * rng.range(0.6, 1.8);
    tuft(p, rng, x, z, rng.int(5, 8), e.south ? 0.4 : 0.7, e.south ? 0.8 : 1.5, reed);
  }
}

/** The field's edge: a drystone wall, laid without mortar, slumped and tumbled in places. */
function drystone(p: Parts, rng: Random, e: Edge): void {
  const warm = lin(SURFACE.stoneWarm);
  const dx = e.bx - e.ax;
  const dz = e.bz - e.az;
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const fallen = rng.chance(0.14);
  for (let i = 0; i < 3; i++) {
    const t = (i + 0.5) / 3;
    const x = e.ax + dx * t;
    const z = e.az + dz * t;
    const h = fallen ? rng.range(0.25, 0.45) : (e.south ? 0.6 : 0.95) * rng.range(0.85, 1.1);
    p.add(
      box({ size: [rng.range(0.55, 0.72), h, len / 3 + 0.08] }),
      tone(warm, rng.range(0.72, 0.95)),
      trs(x, h / 2, z, 0, yaw + rng.range(-0.06, 0.06), rng.range(-0.04, 0.04)),
      K.stone,
      0,
    );
    if (!fallen && rng.chance(0.6)) rock(p, rng, x, z, 0.3, warm);
  }
  if (fallen) {
    for (let k = 0; k < 4; k++)
      rock(
        p,
        rng,
        e.mx + rng.range(-1.2, 1.2) - e.nx * rng.range(0, 1.2),
        e.mz + rng.range(-1.2, 1.2) - e.nz * rng.range(0, 1.2),
        rng.range(0.25, 0.5),
        warm,
      );
  }
}

/** Build the whole fence, each district in its own manner. */
function fence(stone: Chunks, iron: Chunks, rng: Random, stains: number[]): void {
  for (const e of fenceLine()) {
    const id = YARD_DISTRICTS[e.d].id;
    const p = stone.at(e.mx, e.mz);
    if (id === 'vaults') highWall(p, e, stains);
    else if (id === 'wood') hedge(p, rng, e);
    else if (id === 'mere') piles(p, rng, e);
    else if (id === 'field') drystone(p, rng, e);
    else {
      // The wall stops either side of the great gate; its piers stand there.
      if (id === 'gate' && Math.hypot(e.mx - GATE_X, e.mz - GATE_Z) < GATE_W * GATE_SCALE + 3.2)
        continue;
      railedWall(p, iron.at(e.mx, e.mz), e, stains);
    }
  }
}

/**
 * The great gate at the north end of the avenue: two tall panelled piers, an iron arch between
 * them and both leaves shut. Built in its own space: x points out of the yard, z along the wall.
 */
function gate(stone: Parts, ironParts: Parts, stains: number[]): void {
  const st = lin(SURFACE.stone);
  const sl = lin(SURFACE.stoneLight);
  const sd = lin(SURFACE.stoneDark);
  const iron = lin(SURFACE.iron);
  const worn = lin(SURFACE.ironWorn);
  const m = trs(GATE_X, 0, GATE_Z, 0, -GATE_ANGLE, 0, GATE_SCALE);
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
    // A wing of wall runs from each pier to the yard's wall.
    s.add(box({ size: [0.6, 1.5, 2.2] }), st, 0, 0.75, z + side * 1.65);
    s.add(
      extrude([-0.4, 0, 0.4, 0, 0, 0.3], { depth: 2.2, caps: false }),
      sl,
      0,
      1.5,
      z + side * 1.65,
    );
    stains.push(GATE_X + RTX * side * pz * GATE_SCALE, GATE_Z + RTZ * side * pz * GATE_SCALE, 2.6);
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
  // The leaves: hinged on the piers and shut, so the gate reads as the way no one leaves by.
  for (const side of [-1, 1]) {
    const hz = side * GATE_W;
    const swing = 0.05;
    const lx = Math.sin(swing);
    const lz = -side * Math.cos(swing);
    const w = GATE_W - 0.05;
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

// --------------------------------------------------------- beyond the fence --

/**
 * The chapel's ruin: one gable with its window, standing in the gap between the court, the
 * vaults and the rows. It is what the court is named for and can be seen from all three.
 */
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
  c.emit(p, trs(x, 0, z, 0, FACE_CAMERA, 0, 0.72));
  for (let k = 0; k < 6; k++)
    rock(p, rng, x + rng.range(-2.5, 2.5), z + rng.range(-2.5, 2.5), rng.range(0.3, 0.6), warm);
  stains.push(x, z, 4.6);
}

/** How many trees stand outside each district, as a chance per five-metre plot. */
const WILD_TREES: Record<string, number> = {
  court: 0.5,
  gate: 0.2,
  vaults: 0.16,
  rows: 0.14,
  wood: 0.62,
  mere: 0.05,
  field: 0.09,
};

/**
 * What stands outside the fence, so no edge of the yard looks out on nothing: the wood goes on
 * as forest, the gate yard has its lane of yews, far lines of bare trees close the field and
 * the rows, dead trees stand in the lake. Stones and scrub lie everywhere, and they are all
 * there is on the camera's side of any ground, where a tree would stand in front of the fight.
 */
function outside(stone: Chunks, rng: Random, stains: number[]): void {
  // Yews line the lane north of the gate.
  for (const [d, off, size] of [
    [6, 6.4, 1.0],
    [6.5, -6.6, 1.1],
    [15, 6.4, 1.15],
    [16, -6.2, 0.95],
    [25, 6.0, 1.1],
    [26, -6.4, 1.2],
  ]) {
    const x = mapX(off, GATE_NORTH + d);
    const z = mapZ(off, GATE_NORTH + d);
    yew(stone.at(x, z), rng, x, z, size);
    stains.push(x, z, 3.2);
  }
  // The chapel, and an old oak in the gap between the court, the gate yard and the vaults.
  const rx = mapX(RUIN[0], RUIN[1]);
  const rz = mapZ(RUIN[0], RUIN[1]);
  ruin(stone.at(rx, rz), rng, rx, rz, stains);
  const warm = lin(SURFACE.stoneWarm);
  const sd = lin(SURFACE.stoneDark);
  const mere = YARD_DISTRICTS.find((d) => d.id === 'mere');
  const span = MAP_HALF + 34;
  const plot = 5;
  for (let n = -span; n <= span; n += plot) {
    for (let e = -span; e <= span; e += plot) {
      const pe = e + rng.range(-2, 2);
      const pn = n + rng.range(-2, 2);
      const pick = rng.next();
      const what = rng.next();
      const x = mapX(pe, pn);
      const z = mapZ(pe, pn);
      const depth = yardDepth(x, z);
      if (depth > -2.2 || depth < -36) continue;
      if (pathAt(x, z) > 0 || Math.hypot(pe - RUIN[0], pn - RUIN[1]) < 5.5) continue;
      if (Math.hypot(x - GATE_X, z - GATE_Z) < 9) continue;
      const id = YARD_DISTRICTS[districtAt(x, z)].id;
      const p = stone.at(x, z);
      const wet = mere !== undefined && Math.hypot(x - mere.x, z - mere.z) < LAKE_REACH - 8;
      const trees = wet ? 0.05 : (WILD_TREES[id] ?? 0.1);
      if (pick < trees && !hides(x, z)) {
        // Close trees are drawn in full; the far ones are only shapes in the haze.
        const far = depth < -16;
        if (wet) bareTree(p, rng, x, z, rng.range(0, 6), rng.range(0.7, 0.95), 2);
        else if (id === 'wood' || id === 'vaults' || id === 'gate') {
          if (what < 0.6) yew(p, rng, x, z, rng.range(0.9, 1.3));
          else bareTree(p, rng, x, z, rng.range(0, 6), rng.range(1.1, 1.5), far ? 2 : 3);
        } else bareTree(p, rng, x, z, rng.range(0, 6), rng.range(1.1, 1.6), far ? 2 : 3);
        if (!wet) stains.push(x, z, 2.6);
        continue;
      }
      if (wet) {
        // Reeds near the shore, a stone now and then.
        if (what < 0.5 && depth > -14)
          tuft(p, rng, x, z, rng.int(6, 9), 0.6, hides(x, z, 6) ? 0.9 : 1.6, lin(SURFACE.reed));
        else if (what > 0.9) rock(p, rng, x, z, rng.range(0.3, 0.7), sd);
        continue;
      }
      if (depth < -24 || what > 0.55) continue;
      if (what < 0.3) rock(p, rng, x, z, rng.range(0.25, 0.75), what < 0.15 ? warm : sd);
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
}

// -------------------------------------------------------------------- mist --

const MIST_WGSL = /* wgsl */ `
@fragment fn fs_main(in: VSOut) -> FragOut {
  let d = length(in.local - vec2f(0.5)) * 2.0;
  let soft = 1.0 - smoothstep(0.35, 1.0, d);
  let t = in.params.w * 0.03;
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
/** The mist is laid on a square of this size that follows the Warden, wrapping at its edges. */
const MIST_TILE = 76;

// -------------------------------------------------------------------- build --

/**
 * Draw options, built once. The ground also takes the Warden's own light (`HERO_LAYER`). Its
 * params carry the art clock (x): the water and the bell-house beam move with the night and
 * stop when it is paused, so a held frame is the same frame twice (tests/e2e/hero.spec.ts).
 */
const GROUND_PARAMS = new Float32Array(4);
const GROUND_DRAW = {
  castShadow: false,
  layers: 1 | HERO_LAYER,
  params: GROUND_PARAMS as ArrayLike<number>,
} as const;
/** Stone and iron: the clearing round the Bell-Eater (x, z, strength) and the art clock (w). */
const PROP_PARAMS = new Float32Array(4);
/** Each kind's body radius, for the crowd's cells (`occupancy.ts`). */
const OCC_RADIUS: readonly number[] = KIND_STATS.map((k) => k.r);
const PROP_DRAW = { castShadow: true, params: PROP_PARAMS as ArrayLike<number> };

/** Which tree stands at each of the rules' tree spots, by district. */
function plantTree(p: Parts, rng: Random, o: YardObstacle, n: number): void {
  const id = YARD_DISTRICTS[districtAt(o.x, o.z)].id;
  if (id === 'court') {
    // Each side of the court keeps its own: yews east, a pollard south, bare oaks elsewhere.
    const side = sideOf(o.x, o.z);
    if (side === EAST) yew(p, rng, o.x, o.z, 0.95, 1.5, 1);
    else if (side === SOUTH) pollard(p, rng, o.x, o.z);
    else bareTree(p, rng, o.x, o.z, o.yaw, 1.15, 4);
  } else if (id === 'gate') {
    // The avenue: dark columns, narrow enough that nothing hides behind one for long.
    yew(p, rng, o.x, o.z, 0.8, 1.15, 0, 3.0);
  } else if (id === 'rows') yew(p, rng, o.x, o.z, 0.9, 1.4, 1);
  else if (id === 'wood') {
    if (n % 2 === 1) bareTree(p, rng, o.x, o.z, o.yaw, 1.3, 3);
    else yew(p, rng, o.x, o.z, rng.range(0.95, 1.15), 1.6, 1);
  } else if (id === 'mere') bareTree(p, rng, o.x, o.z, o.yaw, 0.9, 3);
  else bareTree(p, rng, o.x, o.z, o.yaw, 1.35, 4);
}

export function createYard(renderer: Renderer): Yard {
  const rng = createRandom('graveward-yard');
  const graves: number[] = [];
  const stains: number[] = [];

  // Stone, earth, bark, leaf and iron, sorted into the chunk each thing stands in.
  const stone = new Chunks();
  const iron = new Chunks();
  let monuments = 0;
  let trees = 0;
  let tombs = 0;
  for (const o of YARD_OBSTACLES) {
    const p = stone.at(o.x, o.z);
    if (o.kind === 'crypt') crypt(p, o);
    else if (o.kind === 'monument') monument(p, o, monuments++ % 2 === 0);
    else if (o.kind === 'tree') plantTree(p, rng.fork(`tree-${trees}`), o, trees++);
    else if (o.kind === 'mausoleum') {
      mausoleum(p, o, tombs % 3 === 1, tombs);
      tombs++;
    } else if (o.kind === 'obelisk') obelisk(p, o);
    else if (o.kind === 'tower') {
      if (YARD_DISTRICTS[districtAt(o.x, o.z)].id === 'mere') drownedTower(p, rng.fork('tower'), o);
      else bellTower(p, o);
    } else if (o.kind === 'stone') standingStone(p, rng.fork(`stone-${o.yaw}`), o);
    else if (o.kind === 'bell') greatBell(p, o);
  }
  {
    const x = mapX(BELL_GRAVE[0], BELL_GRAVE[1]);
    const z = mapZ(BELL_GRAVE[0], BELL_GRAVE[1]);
    bellGrave(stone.at(x, z), rng.fork('bell-grave'));
  }
  const headstones = layHeadstones(stone, rng.fork('headstones'), graves);
  fence(stone, iron, rng.fork('fence'), stains);
  gate(stone.at(GATE_X, GATE_Z), iron.at(GATE_X, GATE_Z), stains);
  outside(stone, rng.fork('outside'), stains);
  grass(stone, rng.fork('grass'));
  const braziers = YARD_OBSTACLES.filter((o) => o.kind === 'brazier');
  for (const o of braziers) brazierStand(iron.at(o.x, o.z), stone.at(o.x, o.z), o);

  // Ground.
  const ground = createGround(renderer, graves, stains);
  const groundMesh = renderer.createMesh({
    ...plane({ size: GROUND_SIZE, segments: 1 }),
    label: 'gw-ground',
  });
  const groundT = new Transform();

  // One mesh per chunk: the iron rides in the stone mesh as a surface kind of its own, so a
  // chunk is one draw, and the engine culls each by its own bounds.
  let triangles = 0;
  const chunkMeshes: Mesh[] = [];
  for (const [key, parts] of stone.map) {
    const metal = iron.map.get(key);
    if (metal) {
      const g = metal.build();
      for (let i = 6; i < g.vertices.length; i += 12) g.vertices[i] = K.iron;
      parts.raw(g);
    }
    const geo = parts.build();
    triangles += geo.indices.length / 3;
    chunkMeshes.push(renderer.createMesh({ ...geo, label: `gw-yard-${key}` }));
  }
  const stoneMat = renderer.createMaterial({
    label: 'gw-stone',
    wgsl: STONE_WGSL,
    vertexEntry: 'vs_stone',
    fragmentEntry: 'fs_stone',
    blend: 'opaque',
    aux: true,
    textures: 2,
    sampler: 'linear-mip-repeat',
    uniformBytes: OCC_BYTES,
  });
  const occ = createOccupancy();
  stoneMat.setUniforms(occ.buffer);
  stoneMat.setTexture(0, ground.soil);
  stoneMat.setTexture(1, ground.soilNormal);

  // Fire: only the braziers near the Warden burn on screen, so the pool is small.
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
    MAX_FIRES * (FLAME_TONGUES + 1),
  );
  flames.castShadow = false;
  const flameM = new Float32Array(12);
  const fireTint = new Float32Array([...FIRE.brazier, 1]);
  const coreTint = new Float32Array([...FIRE.brazierCore, 1]);
  const coalTint = new Float32Array([...mul(FIRE.brazier, 0.6), 1]);
  const flameParams = { tint: fireTint as ArrayLike<number>, emissive: 5, castShadow: false };
  const lit = new Int16Array(MAX_FIRES);
  const litDist = new Float32Array(MAX_FIRES);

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
    mistBase[i * 4] = mistRng.range(0, MIST_TILE);
    mistBase[i * 4 + 1] = mistRng.range(0, MIST_TILE);
    mistBase[i * 4 + 2] = mistRng.range(9, 16);
    mistBase[i * 4 + 3] = mistRng.range(0.15, 0.9);
  }
  const mistM = new Float32Array(12);
  const mistParams = new Float32Array(4);
  const mistInst = { tint: mistTint as ArrayLike<number>, params: mistParams as ArrayLike<number> };

  let bossUp = false;
  let bossClear = 0;
  let lastTime = Number.NaN;

  const yard: Yard = {
    braziers,
    headstones,
    groundPaintMs: ground.paintMs,
    chunks: chunkMeshes.length,
    triangles,
    lit,
    litDist,
    litCount: 0,
    layers: YARD_LAYER.all,
    get bossClear() {
      return bossClear;
    },
    occupy(e, hx, hz) {
      fillOccupancy(occ, e, OCC_RADIUS, hx, hz, true);
      stoneMat.setUniforms(occ.buffer);
    },
    bossAt(x, z, up) {
      bossUp = up;
      if (up) {
        PROP_PARAMS[0] = x;
        PROP_PARAMS[1] = z;
      }
    },
    draw(frame, time, fx, fz) {
      const layers = yard.layers;
      const dt = Number.isNaN(lastTime) ? 0 : Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      bossClear = stepClear(bossClear, bossUp, dt);
      PROP_PARAMS[2] = bossClear;
      PROP_PARAMS[3] = time;
      GROUND_PARAMS[0] = time;
      if (layers & YARD_LAYER.ground) {
        frame.mesh(groundMesh, ground.material, groundT, GROUND_DRAW);
      }
      if (layers & (YARD_LAYER.stone | YARD_LAYER.iron)) {
        for (let i = 0; i < chunkMeshes.length; i++)
          frame.mesh(chunkMeshes[i], stoneMat, groundT, PROP_DRAW);
      }
      // The braziers near enough to be seen, nearest first.
      let count = 0;
      for (let b = 0; b < braziers.length; b++) {
        const o = braziers[b];
        const d = Math.hypot(o.x - fx, o.z - fz);
        if (d > FIRE_RANGE) continue;
        let at = count < MAX_FIRES ? count++ : MAX_FIRES - 1;
        if (at === MAX_FIRES - 1 && count === MAX_FIRES && litDist[at] <= d && lit[at] !== -1)
          continue;
        while (at > 0 && litDist[at - 1] > d) {
          lit[at] = lit[at - 1];
          litDist[at] = litDist[at - 1];
          at--;
        }
        lit[at] = b;
        litDist[at] = d;
      }
      for (let i = count; i < MAX_FIRES; i++) lit[i] = -1;
      yard.litCount = count;
      // Fire: three tongues and a bed of coals per brazier, each flickering on its own.
      let n = 0;
      for (let s = 0; s < MAX_FIRES; s++) {
        const b = lit[s];
        if (b < 0) {
          // An unused slot: nothing to draw.
          trs(0, -50, 0, 0, 0, 0, 0, 0, 0, flameM);
          for (let k = 0; k <= FLAME_TONGUES; k++) flames.set(n++, flameM, flameParams);
          continue;
        }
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
          flameParams.emissive = (k === 0 ? FLAME_CORE_GLOW : FLAME_TONGUE_GLOW) * f;
          flames.set(n++, flameM, flameParams);
        }
        trs(o.x, BRAZIER_FIRE_Y - 0.05, o.z, 0, seed, 0, 0.95, 0.12, 0.95, flameM);
        flameParams.tint = coalTint;
        flameParams.emissive = FLAME_COAL_GLOW * (1 + 0.3 * Math.sin(time * 2.1 + seed));
        flames.set(n++, flameM, flameParams);
      }
      if (layers & YARD_LAYER.fire) frame.list(flames);
      if (!(layers & YARD_LAYER.mist)) return;
      // Mist cards drift slowly and lie flat just above the ground. They keep their place in
      // the world and wrap round the Warden, thinning to nothing before the wrap.
      const half = MIST_TILE / 2;
      for (let i = 0; i < MIST_CARDS; i++) {
        const bx = mistBase[i * 4] + Math.sin(time * 0.05 + i) * 2.5;
        const bz = mistBase[i * 4 + 1] + Math.cos(time * 0.04 + i * 1.3) * 2.5;
        const size = mistBase[i * 4 + 2];
        const rx = bx - fx;
        const rz = bz - fz;
        const x = fx + rx - Math.floor((rx + half) / MIST_TILE) * MIST_TILE;
        const z = fz + rz - Math.floor((rz + half) / MIST_TILE) * MIST_TILE;
        const edge = Math.max(Math.abs(x - fx), Math.abs(z - fz)) / half;
        const fade = edge < 0.75 ? 1 : Math.max(0, (1 - edge) * 4);
        trs(x, 0.25 + mistBase[i * 4 + 3], z, 0, i * 0.7, 0, size, 1, size, mistM);
        mistParams[0] = i * 3.1;
        mistParams[1] = i * 1.7;
        mistParams[2] = (0.7 + 0.3 * Math.sin(time * 0.1 + i)) * fade;
        mistParams[3] = time;
        mist.set(i, mistM, mistInst);
      }
      frame.list(mist);
    },
    dispose() {
      flames.destroy();
      mist.destroy();
      ground.dispose();
      for (const m of [groundMesh, flameMesh, mistMesh, ...chunkMeshes]) m.destroy();
      for (const m of [stoneMat, flameMat, mistMat]) m.destroy();
    },
  };
  return yard;
}
