/**
 * The yard's ground: what the camera looks at most of the night.
 *
 * It is one plane and one draw, however big the yard is. The material is put together from
 * small textures painted in code at startup, so the frame pays a handful of texture reads:
 *
 * - the bake (`bakeGround`), one texel every 17 cm over the whole map (1536 texels a side, laid
 *   along the screen's axes so none is wasted on corners): red where turf gives way to bare
 *   earth, green the moss, blue the paths, alpha the dark dug earth round solid things. 9.4 MB;
 * - three tiling detail sheets with mips, 128 texels a metre: cobbles (normal, tone, height),
 *   soil (grass and earth tone and height) and the soil's normals. These carry all the sharp
 *   detail, so the picture is as crisp in the far districts as at the dais;
 * - the dais, a sheet of its own: ringed flagstones round a carved hub whose long point shows
 *   the way to the gate.
 *
 * The bake says where each material lies; the detail sheets' heights decide the edge between
 * two of them, so cobbles thin out stone by stone into the verge and grass grows into the mud
 * blade by blade. Low spots in bare earth hold water.
 *
 * The yard's edge, the pools and each district's cast (the field's pale grass, the wood's dark
 * litter, the mere's standing water and the lake beyond it) are worked out in the shader from
 * the rules' own circles, so they are exact at any distance and cost no memory.
 *
 * Everything is near-grey (D-010): tone comes from the sheets, hue from the palette.
 */
import {
  loadTexture,
  type Material,
  type Renderer,
  type Texture,
  WGSL_PBR,
} from '@thunderclap-engine/engine/render';
import {
  ARENA_RADIUS,
  BELL_GRAVE,
  BELL_HOUSE,
  mapE,
  mapN,
  mapX,
  mapZ,
  SCORCH_RING,
  YARD_DISTRICTS,
  YARD_OBSTACLES,
} from '../rules/yard';
import { takePaintedGround } from './ground-painted';
import { GLOW, lin, type Rgb, SURFACE } from './palette';

/** Ground plane size (metres): the map, and the haze's reach past it on every side. */
export const GROUND_SIZE = 2 * (ARENA_RADIUS + 130);
/** Where the great gate stands from the dais: up the screen (the camera looks north). */
export const GATE_ANGLE = -Math.PI / 4;
/** The great gate, in map metres north of the dais, at the far end of the gate yard. */
export const GATE_NORTH = 108;
/** Radius of the flagstone dais at the centre. */
export const DAIS_RADIUS = 5.2;

/** The bake: texels a side, and the map metres it covers (east and north, centred). */
export const BAKE_SIZE = 1536;
export const BAKE_SPAN = 256;
/** Detail sheets: texels a side, and the metres one repeat covers. */
const DETAIL_SIZE = 512;
const DETAIL_TILE = 4;
/** The dais sheet: texels a side, and the metres it covers (centred on the origin). */
const DAIS_SIZE = 1024;
const DAIS_SPAN = 13;

const S2 = Math.SQRT1_2;

export function smooth(e0: number, e1: number, x: number): number {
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

/** Index of the bake's texel (its red channel) under a point of the world. */
export function bakeIndex(x: number, z: number): number {
  const i = Math.floor((mapE(x, z) / BAKE_SPAN + 0.5) * BAKE_SIZE);
  const j = Math.floor((mapN(x, z) / BAKE_SPAN + 0.5) * BAKE_SIZE);
  return (j * BAKE_SIZE + i) * 4;
}

/**
 * The cobbled paths, in map metres (east, north): half width, then the points each runs
 * through. They are the player's bearings. Every district's road leads to the dais, the avenue
 * runs from the dais to the great gate, and an outer round joins the districts to each other
 * through the gaps between them. In the vaults the streets run square between the tombs.
 */
const ROADS: readonly (readonly [number, ...(readonly [number, number])[]])[] = [
  // The avenue: narrow between the court's cross and its brazier, then wide to the gate.
  [1.6, [0, 3], [-1.7, 12.7], [0, 22]],
  [2.4, [0, 22], [0, GATE_NORTH + 34]],
  // The court's roads out: to the rows, the wood, the mere and the field.
  [1.5, [3, -1], [22, -4.5], [33.5, -10.8], [46, -20], [66, -29]],
  [1.5, [0.5, -4], [1, -33.9], [-3, -42], [-3, -55], [1.5, -63]],
  [1.5, [-4, -1], [-18, -11], [-31.2, -16.1], [-41, -23.5], [-51, -35]],
  [1.5, [-3, 3], [-17, 2], [-30.3, 16.1], [-48, 25], [-64, 37]],
  // The round: gate to vaults to rows to wood to mere to field and back to the gate.
  [1.2, [3, 66], [20, 62], [33.9, 54.6], [40, 48.5]],
  [1.2, [57.5, 14], [67.8, 8.3], [73, -10], [69, -24], [66, -29]],
  [1.2, [66, -29], [50, -46], [34.3, -51], [30, -64], [14, -58], [1.5, -63]],
  [1.2, [1.5, -63], [-8, -58], [-20, -56], [-31.1, -51.8], [-45, -47], [-51, -35]],
  [1.2, [-51, -35], [-54, -22], [-66, -19.5], [-66.9, -1.4], [-70, 20], [-64, 37]],
  [1.2, [-64, 37], [-31.1, 54.4], [-18, 67.5], [-3, 66]],
  // The vaults' streets.
  [1.3, [57.5, 14], [57.5, 66]],
  [1.3, [74.5, 14], [74.5, 66]],
  [1.3, [40, 29.5], [92, 29.5]],
  [1.3, [40, 48.5], [92, 48.5]],
  // The court's own short walks: to the crypt door and to the ringed cross.
  [1.2, [-3.5, 3.5], [-8.6, 8.6]],
  [1.1, [-1, -4], [-5, -17.6]],
];

/** Every straight piece of road, in world metres: `[ax, az, bx, bz, half width]`. */
export const PATH_SEGMENTS: readonly (readonly [number, number, number, number, number])[] =
  ROADS.flatMap(([w, ...pts]) =>
    pts.slice(1).map((b, i) => {
      const a = pts[i] as readonly [number, number];
      return [mapX(a[0], a[1]), mapZ(a[0], a[1]), mapX(b[0], b[1]), mapZ(b[0], b[1]), w] as const;
    }),
  );

/** The paved round at the foot of the vaults' needle: map centre and radius. */
const PLAZA = [66, 40, 7.5] as const;
const PLAZA_X = mapX(PLAZA[0], PLAZA[1]);
const PLAZA_Z = mapZ(PLAZA[0], PLAZA[1]);

/** 0 off a path, 1 on it. The bake holds the same shapes, with a wobble. */
export function pathAt(x: number, z: number): number {
  let m = 1 - smooth(PLAZA[2], PLAZA[2] + 0.9, Math.hypot(x - PLAZA_X, z - PLAZA_Z));
  for (const s of PATH_SEGMENTS) {
    const d = segDist(x, z, s[0], s[1], s[2], s[3]);
    if (d < s[4] + 0.9) m = Math.max(m, 1 - smooth(s[4], s[4] + 0.9, d));
  }
  return m;
}

// -------------------------------------------------------------------- noise --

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

/** Value noise that repeats every `per` lattice cells (an integer), for the tiling sheets. */
function tileNoise(x: number, z: number, per: number, seed: number): number {
  const fx0 = Math.floor(x);
  const fz0 = Math.floor(z);
  const fx = x - fx0;
  const fz = z - fz0;
  const ix = ((fx0 % per) + per) % per;
  const iz = ((fz0 % per) + per) % per;
  const jx = (ix + 1) % per;
  const jz = (iz + 1) % per;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix + seed, iz - seed);
  const b = hash2(jx + seed, iz - seed);
  const c = hash2(ix + seed, jz - seed);
  const d = hash2(jx + seed, jz - seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Tiling fbm over `u, v` in 0..1; the first octave has `per` cells across the tile. */
function tileFbm(u: number, v: number, per: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u * per, v * per, per, seed + o * 37) * amp;
    norm += amp;
    amp *= 0.5;
    per *= 2;
  }
  return sum / norm;
}

// --------------------------------------------------------------------- bake --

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
  const k = BAKE_SIZE / BAKE_SPAN;
  const half = BAKE_SPAN / 2;
  const reach = Math.max(rx, rz);
  const e = mapE(x, z);
  const n = mapN(x, z);
  const i0 = Math.max(0, Math.floor((e - reach + half) * k));
  const i1 = Math.min(BAKE_SIZE - 1, Math.ceil((e + reach + half) * k));
  const j0 = Math.max(0, Math.floor((n - reach + half) * k));
  const j1 = Math.min(BAKE_SIZE - 1, Math.ceil((n + reach + half) * k));
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const de = (i + 0.5) / k - half - e;
      const dn = (j + 0.5) / k - half - n;
      const dx = (de + dn) * S2;
      const dz = (de - dn) * S2;
      const lx = (dx * cs - dz * sn) / rx;
      const lz = (dx * sn + dz * cs) / rz;
      const d = Math.hypot(lx, lz);
      const m = depth + (1 - depth) * smooth(inner, 1, d);
      const at = j * BAKE_SIZE + i;
      a[at] = Math.min(a[at], m);
    }
  }
}

/** Lay one stretch of road into the bake's path channel (only the texels near it). */
function road(
  out: Uint8Array,
  ae: number,
  an: number,
  be: number,
  bn: number,
  w: number,
  round: boolean,
): void {
  const k = BAKE_SIZE / BAKE_SPAN;
  const half = BAKE_SPAN / 2;
  const pad = w + 1.6;
  const i0 = Math.max(0, Math.floor((Math.min(ae, be) - pad + half) * k));
  const i1 = Math.min(BAKE_SIZE - 1, Math.ceil((Math.max(ae, be) + pad + half) * k));
  const j0 = Math.max(0, Math.floor((Math.min(an, bn) - pad + half) * k));
  const j1 = Math.min(BAKE_SIZE - 1, Math.ceil((Math.max(an, bn) + pad + half) * k));
  for (let j = j0; j <= j1; j++) {
    const n = (j + 0.5) / k - half;
    for (let i = i0; i <= i1; i++) {
      const e = (i + 0.5) / k - half;
      const wob = (valueNoise(e * 0.35 + 5, n * 0.35 + 9) - 0.5) * 1.1;
      const d = round ? Math.hypot(e - ae, n - an) : segDist(e, n, ae, an, be, bn);
      const v = (1 - smooth(w, w + 0.9, d + wob)) * 255;
      const at = (j * BAKE_SIZE + i) * 4 + 2;
      if (v > out[at]) out[at] = v;
    }
  }
}

/**
 * How kept each district's ground is: `[turf, moss]` added to the noise. The court and the gate
 * yard are mown; the rows are worn between the stones; the wood is bare earth under the trees
 * and mossy; the mere is mud; the field is all grass.
 */
const GROUND_CAST: Record<string, readonly [number, number]> = {
  court: [0.03, 0],
  gate: [0.12, -0.05],
  vaults: [0.02, -0.12],
  rows: [-0.06, 0.02],
  wood: [-0.2, 0.2],
  mere: [-0.17, 0.16],
  field: [0.16, -0.16],
};

/**
 * Where each material lies. `graves` is `[x, z, yaw]` per plot; `stains` is `[x, z, radius]` per
 * other thing that stands on the ground (the wall's piers, the ruin, the trees outside).
 */
export function bakeGround(
  graves: readonly number[],
  stains: readonly number[] = [],
): Uint8Array<ArrayBuffer> {
  const out = bakeGroundBase();
  stainGround(out, graves, stains);
  return out;
}

/**
 * The bake's alpha (the dark dug earth round what stands on the ground), written into a bake
 * from `bakeGroundBase`. Its own step because only it needs the yard's graves: the rest of the
 * bake can be painted before the yard is laid out (in a worker, `art/ground-bake.ts`).
 */
export function stainGround(
  out: Uint8Array,
  graves: readonly number[],
  stains: readonly number[] = [],
): void {
  const dark = new Float32Array(BAKE_SIZE * BAKE_SIZE).fill(1);
  for (const o of YARD_OBSTACLES) {
    if (o.kind === 'pool') continue;
    if (o.kind === 'tree') stain(dark, o.x, o.z, o.r + 2.6, o.r + 2.6, 0, 0.2, 0.55);
    else if (o.kind === 'monument') stain(dark, o.x, o.z, o.r + 1.3, o.r + 1.3, 0, 0.5, 0.55);
    else if (o.kind === 'brazier') stain(dark, o.x, o.z, o.r + 1.1, o.r + 1.1, 0, 0.35, 0.5);
    else stain(dark, o.x, o.z, o.r + 2.4, o.r + 2.4, 0, 0.6, 0.5);
  }
  for (let g = 0; g < graves.length; g += 3)
    stain(dark, graves[g], graves[g + 1], 1.1, 1.8, graves[g + 2], 0.3, 0.55);
  for (let s = 0; s < stains.length; s += 3)
    stain(dark, stains[s], stains[s + 1], stains[s + 2], stains[s + 2], 0, 0.3, 0.6);
  for (let i = 0, n = BAKE_SIZE * BAKE_SIZE; i < n; i++) out[i * 4 + 3] = dark[i] * 255;
}

/** The bake's turf (R), moss (G) and paths (B): everything but the graves' dark earth (A). */
export function bakeGroundBase(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(BAKE_SIZE * BAKE_SIZE * 4);
  const half = BAKE_SPAN / 2;
  const cast = YARD_DISTRICTS.map((d) => GROUND_CAST[d.id] ?? [0, 0]);
  for (let j = 0; j < BAKE_SIZE; j++) {
    const n = ((j + 0.5) / BAKE_SIZE) * BAKE_SPAN - half;
    for (let i = 0; i < BAKE_SIZE; i++) {
      const e = ((i + 0.5) / BAKE_SIZE) * BAKE_SPAN - half;
      const at = (j * BAKE_SIZE + i) * 4;
      // Each district's cast, blended where two meet.
      let turfBias = 0;
      let mossBias = 0;
      let sum = 0;
      for (let d = 0; d < YARD_DISTRICTS.length; d++) {
        const yd = YARD_DISTRICTS[d];
        const de = e - yd.e;
        const dn = n - yd.n;
        const q = de * de + dn * dn;
        const far = yd.r + 10;
        if (q >= far * far) continue;
        const w = 1 - smooth(yd.r - 8, far, Math.sqrt(q));
        turfBias += cast[d][0] * w;
        mossBias += cast[d][1] * w;
        sum += w;
      }
      if (sum > 1) {
        turfBias /= sum;
        mossBias /= sum;
      }
      const turf = fbm(e * 0.11, n * 0.11, 3) + turfBias;
      const moss = fbm(e * 0.42 + 17, n * 0.42 + 3, 2) + mossBias;
      out[at] = Math.min(1, Math.max(0, turf)) * 255;
      out[at + 1] = Math.min(1, Math.max(0, moss)) * 255;
    }
  }
  for (const [w, ...pts] of ROADS) {
    for (let p = 1; p < pts.length; p++) {
      const a = pts[p - 1] as readonly [number, number];
      const b = pts[p] as readonly [number, number];
      road(out, a[0], a[1], b[0], b[1], w, false);
    }
  }
  road(out, PLAZA[0], PLAZA[1], PLAZA[0], PLAZA[1], PLAZA[2], true);
  return out;
}

// ------------------------------------------------------------ detail sheets --

/** Write the slope of a tiling height field as a normal's x and y into two channels. */
function packNormal(
  h: Float32Array,
  size: number,
  strength: number,
  out: Uint8Array,
  ch: number,
  wrap: boolean,
): void {
  for (let j = 0; j < size; j++) {
    const jm = j === 0 ? (wrap ? size - 1 : 0) : j - 1;
    const jp = j === size - 1 ? (wrap ? 0 : j) : j + 1;
    for (let i = 0; i < size; i++) {
      const im = i === 0 ? (wrap ? size - 1 : 0) : i - 1;
      const ip = i === size - 1 ? (wrap ? 0 : i) : i + 1;
      const dx = (h[j * size + ip] - h[j * size + im]) * strength;
      const dz = (h[jp * size + i] - h[jm * size + i]) * strength;
      const l = 1 / Math.hypot(dx, dz, 1);
      const at = (j * size + i) * 4 + ch;
      out[at] = (-dx * l * 0.5 + 0.5) * 255;
      out[at + 1] = (-dz * l * 0.5 + 0.5) * 255;
    }
  }
}

const u8 = (v: number): number => Math.min(255, Math.max(0, v * 255));

/** Cobbles: rounded stones packed in earth. RG normal, B tone (0.5 is the palette colour), A height. */
function bakeCobble(): Uint8Array<ArrayBuffer> {
  const S = DETAIL_SIZE;
  const N = 11;
  const out = new Uint8Array(S * S * 4);
  const h = new Float32Array(S * S);
  for (let j = 0; j < S; j++) {
    const v = (j + 0.5) / S;
    for (let i = 0; i < S; i++) {
      const u = (i + 0.5) / S;
      const px = u * N;
      const pz = v * N;
      const cx = Math.floor(px);
      const cz = Math.floor(pz);
      let f1 = 9;
      let f2 = 9;
      let id1 = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const gx = cx + a;
          const gz = cz + b;
          const wx = ((gx % N) + N) % N;
          const wz = ((gz % N) + N) % N;
          const ox = gx + 0.16 + 0.68 * hash2(wx + 31, wz + 7);
          const oz = gz + 0.16 + 0.68 * hash2(wx + 5, wz + 53);
          const d = Math.hypot(ox - px, oz - pz);
          if (d < f1) {
            f2 = f1;
            f1 = d;
            id1 = wx * 57 + wz;
          } else if (d < f2) {
            f2 = d;
          }
        }
      }
      const edge = f2 - f1;
      const tone1 = hash2(id1, 911);
      const tone2 = hash2(id1, 77);
      const grain = tileFbm(u, v, 24, 3, 3);
      const coarse = tileFbm(u, v, 5, 2, 19);
      // A stone is a low dome with a worn, pitted top; some sit deeper than others.
      const up = smooth(0.015, 0.2, edge);
      const dome = 1 - (1 - up) * (1 - up);
      const sunk = 0.72 + 0.28 * tone2;
      h[j * S + i] = dome * sunk + (grain - 0.5) * 0.1 * up;
      const joint = smooth(0.01, 0.09, edge);
      const stone = (0.4 + 0.2 * tone1) * (0.84 + 0.32 * grain) * (0.9 + 0.2 * coarse);
      const at = (j * S + i) * 4;
      out[at + 2] = u8(0.17 + (stone - 0.17) * joint);
      out[at + 3] = u8(h[j * S + i]);
    }
  }
  packNormal(h, S, 2.6, out, 0, true);
  return out;
}

/** Soil: R grass tone, G grass height, B earth tone, A earth height. `heights` gets both. */
function bakeSoil(grassH: Float32Array, earthH: Float32Array): Uint8Array<ArrayBuffer> {
  const S = DETAIL_SIZE;
  const out = new Uint8Array(S * S * 4);
  const TUFTS = 18;
  const PEBBLES = 26;
  for (let j = 0; j < S; j++) {
    const v = (j + 0.5) / S;
    for (let i = 0; i < S; i++) {
      const u = (i + 0.5) / S;
      const at = (j * S + i) * 4;
      // Grass: tufts, each combed its own way, darker between them.
      const px = u * TUFTS;
      const pz = v * TUFTS;
      const cx = Math.floor(px);
      const cz = Math.floor(pz);
      let best = 9;
      let bx = 0;
      let bz = 0;
      let bid = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const gx = cx + a;
          const gz = cz + b;
          const wx = ((gx % TUFTS) + TUFTS) % TUFTS;
          const wz = ((gz % TUFTS) + TUFTS) % TUFTS;
          const ox = gx + 0.1 + 0.8 * hash2(wx + 3, wz + 71);
          const oz = gz + 0.1 + 0.8 * hash2(wx + 91, wz + 13);
          const d = Math.hypot(ox - px, oz - pz);
          if (d < best) {
            best = d;
            bx = px - ox;
            bz = pz - oz;
            bid = wx * 61 + wz;
          }
        }
      }
      const ang = hash2(bid, 5) * Math.PI;
      const along = bx * Math.cos(ang) + bz * Math.sin(ang);
      const across = -bx * Math.sin(ang) + bz * Math.cos(ang);
      const blade = valueNoise(across * 9 + bid * 0.37, along * 1.6 + bid * 0.11);
      const tuft = 1 - smooth(0.25, 0.75, best);
      const lump = tileFbm(u, v, 7, 3, 41);
      const gh = (0.25 + 0.75 * blade) * (0.35 + 0.65 * tuft) * (0.7 + 0.3 * hash2(bid, 9));
      grassH[j * S + i] = gh;
      out[at] = u8((0.3 + 0.36 * gh + 0.1 * lump) * (0.9 + 0.2 * hash2(bid, 23)));
      out[at + 1] = u8(gh * 0.8 + lump * 0.2);

      // Earth: lumpy, with small stones lying in it and fine cracks where it has dried.
      const base = tileFbm(u, v, 5, 5, 7);
      const fine = tileFbm(u, v, 40, 2, 59);
      const qx = u * PEBBLES;
      const qz = v * PEBBLES;
      const ex = Math.floor(qx);
      const ez = Math.floor(qz);
      let peb = 0;
      let pebTone = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const gx = ex + a;
          const gz = ez + b;
          const wx = ((gx % PEBBLES) + PEBBLES) % PEBBLES;
          const wz = ((gz % PEBBLES) + PEBBLES) % PEBBLES;
          const pick = hash2(wx + 17, wz + 29);
          if (pick < 0.74) continue;
          const ox = gx + 0.25 + 0.5 * hash2(wx + 101, wz + 3);
          const oz = gz + 0.25 + 0.5 * hash2(wx + 7, wz + 211);
          const rad = 0.12 + 0.3 * (pick - 0.74) * 3.8;
          const d = Math.hypot(ox - qx, oz - qz) / rad;
          if (d < 1) {
            const k = 1 - d * d;
            if (k > peb) {
              peb = k;
              pebTone = hash2(wx + 41, wz + 43);
            }
          }
        }
      }
      const crack = 1 - smooth(0.0, 0.035, Math.abs(tileFbm(u, v, 9, 3, 83) - 0.5));
      const eh = base * 0.62 + fine * 0.1 + peb * 0.34 - crack * 0.12 * (1 - peb);
      earthH[j * S + i] = eh;
      let et = 0.36 + 0.2 * base + 0.08 * fine - crack * 0.1;
      et += (0.52 + 0.2 * pebTone - et) * smooth(0, 0.5, peb);
      out[at + 2] = u8(et);
      out[at + 3] = u8(eh);
    }
  }
  return out;
}

/**
 * The dais: three rings of flagstones round a carved hub. RG normal, B tone, A cover (it wears
 * away into the earth at the rim, and a few stones of the outer ring have sunk out of sight).
 */
function bakeDais(): Uint8Array<ArrayBuffer> {
  const S = DAIS_SIZE;
  const out = new Uint8Array(S * S * 4);
  const h = new Float32Array(S * S);
  const RING = 1.3;
  for (let j = 0; j < S; j++) {
    const z = ((j + 0.5) / S - 0.5) * DAIS_SPAN;
    for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S - 0.5) * DAIS_SPAN;
      const r = Math.hypot(x, z);
      const at = (j * S + i) * 4;
      if (r > DAIS_RADIUS + 0.8) {
        out[at] = 128;
        out[at + 1] = 128;
        continue;
      }
      const grain = fbm(x * 9 + 3, z * 9 + 5, 3);
      const blotch = fbm(x * 1.7 + 40, z * 1.7 + 11, 3);
      const ang = Math.atan2(z, x);
      let tone: number;
      let height: number;
      let cover = 1 - smooth(DAIS_RADIUS - 0.2, DAIS_RADIUS + 0.12, r + (blotch - 0.5) * 0.8);
      if (r > RING) {
        const ringI = Math.min(3, Math.floor(r / RING));
        const segs = 6 + ringI * 6;
        const turn = ((ang + Math.PI) / (2 * Math.PI)) * segs + ringI * 0.37;
        const cell = Math.floor(turn) % segs;
        const hsh = hash2(ringI * 131 + 21, cell + 7);
        const fr = r / RING - ringI;
        const fa = turn - Math.floor(turn);
        const arc = (r * 2 * Math.PI) / segs;
        const edge = Math.min(Math.min(fr, 1 - fr) * RING, Math.min(fa, 1 - fa) * arc);
        // Bevelled edges, a slight tilt to each stone and a pitted face.
        const bevel = smooth(0.012, 0.07, edge);
        const tilt =
          (fr - 0.5) * (hsh - 0.5) * 0.25 + (fa - 0.5) * (hash2(cell, ringI) - 0.5) * 0.25;
        height = bevel * (0.8 + 0.2 * hsh) + tilt * bevel + (grain - 0.5) * 0.14 * bevel;
        tone = (0.4 + 0.13 * hsh) * (0.88 + 0.24 * grain) * (0.86 + 0.28 * blotch);
        // A crack across some stones.
        if (hsh > 0.72) {
          const ca = hsh * 40;
          const cd = Math.abs((fr - 0.5) * Math.cos(ca) * RING + (fa - 0.5) * Math.sin(ca) * arc);
          const line = 1 - smooth(0.004, 0.02, cd + (grain - 0.5) * 0.03);
          tone *= 1 - 0.5 * line;
          height -= 0.3 * line;
        }
        tone = 0.15 + (tone - 0.15) * smooth(0.006, 0.035, edge);
        // The outer ring has lost a few stones to the earth.
        if (ringI === 3 && hsh < 0.16) cover = 0;
      } else {
        // The hub: one round stone, a carved ring, and a star whose long point shows the gate.
        const da = Math.atan2(Math.sin(ang - GATE_ANGLE), Math.cos(ang - GATE_ANGLE));
        const lobe = Math.abs(((da / (Math.PI / 4)) % 1) + (da < 0 ? 1 : 0) - 0.5) * 2;
        const long = Math.abs(da) < Math.PI / 8;
        const reach = long ? 1.02 : 0.62;
        const star = r < 0.16 + (reach - 0.16) * lobe;
        const starEdge = Math.abs(r - (0.16 + (reach - 0.16) * lobe));
        const groove =
          (1 - smooth(0.012, 0.035, Math.abs(r - 1.14))) * 0.9 +
          (1 - smooth(0.008, 0.028, starEdge)) * (r < 1.08 ? 0.8 : 0);
        const g = Math.min(1, groove);
        height = (1 - 0.55 * g) * 0.95 + (grain - 0.5) * 0.1 + (star ? 0.05 : 0);
        height *= smooth(0.0, 0.05, RING - r) * 0.2 + 0.8;
        tone = (star ? 0.5 : 0.44) * (0.9 + 0.2 * grain) * (0.9 + 0.2 * blotch) * (1 - 0.55 * g);
        tone = 0.15 + (tone - 0.15) * smooth(0.0, 0.03, RING - r);
      }
      h[j * S + i] = height;
      out[at + 2] = u8(tone);
      out[at + 3] = u8(cover);
    }
  }
  packNormal(h, S, 3.2, out, 0, false);
  return out;
}

export interface GroundSheets {
  bake: Uint8Array<ArrayBuffer>;
  cobble: Uint8Array<ArrayBuffer>;
  soil: Uint8Array<ArrayBuffer>;
  soilNormal: Uint8Array<ArrayBuffer>;
  dais: Uint8Array<ArrayBuffer>;
}

/** Paint every sheet (CPU, startup only). Exported for the test that times it. */
export function paintGround(
  graves: readonly number[],
  stains: readonly number[],
  painted: Partial<GroundParts> = {},
): GroundSheets {
  const soil = painted.soil ?? paintGroundPart('soil');
  const bake = painted.base?.bake ?? paintGroundPart('base').bake;
  stainGround(bake, graves, stains);
  return {
    bake,
    cobble: (painted.cobble ?? paintGroundPart('cobble')).cobble,
    soil: soil.soil,
    soilNormal: soil.soilNormal,
    dais: (painted.dais ?? paintGroundPart('dais')).dais,
  };
}

/**
 * The ground's sheets in four independent parts, none of which needs the yard: `base` is the bake
 * without its dark earth (`stainGround` adds that once the graves are known). Each is pure and
 * takes about a quarter of the paint, so `art/ground-bake.ts` paints them in workers at boot.
 */
export interface GroundParts {
  base: { bake: Uint8Array<ArrayBuffer> };
  cobble: { cobble: Uint8Array<ArrayBuffer> };
  soil: { soil: Uint8Array<ArrayBuffer>; soilNormal: Uint8Array<ArrayBuffer> };
  dais: { dais: Uint8Array<ArrayBuffer> };
}
export type GroundPart = keyof GroundParts;
export const GROUND_PARTS: readonly GroundPart[] = ['base', 'dais', 'soil', 'cobble'];

export function paintGroundPart<K extends GroundPart>(part: K): GroundParts[K];
export function paintGroundPart(part: GroundPart): GroundParts[GroundPart] {
  if (part === 'base') return { bake: bakeGroundBase() };
  if (part === 'cobble') return { cobble: bakeCobble() };
  if (part === 'dais') return { dais: bakeDais() };
  const S = DETAIL_SIZE;
  const grassH = new Float32Array(S * S);
  const earthH = new Float32Array(S * S);
  const soil = bakeSoil(grassH, earthH);
  const soilNormal = new Uint8Array(S * S * 4);
  packNormal(grassH, S, 2.2, soilNormal, 0, true);
  packNormal(earthH, S, 3.0, soilNormal, 2, true);
  return { soil, soilNormal };
}

// ----------------------------------------------------------------- material --

function v3(c: Rgb, k = 1): string {
  return `vec3f(${(c[0] * k).toFixed(5)}, ${(c[1] * k).toFixed(5)}, ${(c[2] * k).toFixed(5)})`;
}

const DISTRICT_WGSL = YARD_DISTRICTS.map(
  (d) => `vec3f(${d.e.toFixed(2)}, ${d.n.toFixed(2)}, ${d.r.toFixed(2)})`,
).join(', ');
const POOLS = YARD_OBSTACLES.filter((o) => o.kind === 'pool');
const POOL_WGSL = POOLS.map(
  (o) => `vec3f(${mapE(o.x, o.z).toFixed(2)}, ${mapN(o.x, o.z).toFixed(2)}, ${o.r.toFixed(2)})`,
).join(', ');
const districtIndex = (id: string): number => YARD_DISTRICTS.findIndex((d) => d.id === id);

/** How far the lake behind the mere reaches from the mere's middle. */
export const LAKE_REACH = 84;

/**
 * The most light one pixel of ground may give back, as a soft shoulder (wave 13: brazier light
 * blew a patch of the ground white beside the fonts, and the white patch hid the dead in it).
 * Below about half of this the ground is lit as before; above it the light rolls off toward the
 * cap, keeping its hue, so a brazier's pool is a warm pool and never a white disc. The dead, the
 * hero and the stone keep their own caps (dead-rig.ts, rig.ts, `STONE_LIT_MAX`).
 */
export const GROUND_LIT_MAX = 0.55;
/** The share of `GROUND_LIT_MAX` below which the ground is lit exactly as before. */
export const GROUND_KNEE = 0.5;

/** `fs_ground`'s shoulder on the CPU, for the tests: what a lit value `m` comes back as. */
export function groundShoulder(m: number): number {
  const knee = GROUND_LIT_MAX * GROUND_KNEE;
  const room = GROUND_LIT_MAX - knee;
  return m <= knee ? m : knee + room * (1 - Math.exp(-(m - knee) / room));
}

export const GROUND_WGSL = /* wgsl */ `
${WGSL_PBR}

@group(1) @binding(1) var gwSamp: sampler;
@group(1) @binding(2) var gwBake: texture_2d<f32>;
@group(1) @binding(3) var gwCobble: texture_2d<f32>;
@group(1) @binding(4) var gwSoil: texture_2d<f32>;
@group(1) @binding(5) var gwSoilN: texture_2d<f32>;
@group(1) @binding(6) var gwDais: texture_2d<f32>;

// The rules' own circles, in map metres (east, north, radius).
const GW_D = array<vec3f, ${YARD_DISTRICTS.length}>(${DISTRICT_WGSL});
const GW_POOL = array<vec3f, ${POOLS.length}>(${POOL_WGSL});

// 1 well inside district i, 0 beyond its rim.
fn gw_in(m: vec2f, i: i32) -> f32 {
  let d = GW_D[i];
  return 1.0 - smoothstep(d.z - 12.0, d.z + 5.0, distance(m, d.xy));
}

@fragment fn fs_ground(in: VSOut) -> FragOut {
  let p = in.worldPos.xz;
  // Map metres: east is the screen's right, north is up it.
  let m = vec2f(p.x + p.y, p.x - p.y) * 0.70710678;
  let bk = textureSampleLevel(
    gwBake, gwSamp, clamp(m / ${BAKE_SPAN.toFixed(1)} + 0.5, vec2f(0.002), vec2f(0.998)), 0.0);
  let uv = p / ${DETAIL_TILE.toFixed(1)};
  let soil = textureSample(gwSoil, gwSamp, uv);
  let soilN = textureSample(gwSoilN, gwSamp, uv);
  // The cobbles repeat on a different beat from the soil, turned a little.
  let cuv = vec2f(uv.x * 0.9553 + uv.y * 0.2955, uv.y * 0.9553 - uv.x * 0.2955) * 1.3;
  let cob = textureSample(gwCobble, gwSamp, cuv);
  let dai = textureSample(
    gwDais, gwSamp, clamp(p / ${DAIS_SPAN.toFixed(1)} + 0.5, vec2f(0.001), vec2f(0.999)));
  // One broad read of the soil sheet breaks up its repeat.
  let broad = textureSample(gwSoil, gwSamp, uv * 0.083 + vec2f(0.31, 0.57));

  // How far inside the yard this ground is (negative: outside), and which district's it is.
  var depth = -1000.0;
  for (var i = 0; i < ${YARD_DISTRICTS.length}; i++) {
    depth = max(depth, GW_D[i].z - distance(m, GW_D[i].xy));
  }
  let in_field = gw_in(m, ${districtIndex('field')});
  let in_wood = gw_in(m, ${districtIndex('wood')});
  let in_mere = gw_in(m, ${districtIndex('mere')});
  let in_vaults = gw_in(m, ${districtIndex('vaults')});
  let wob = (broad.r - 0.5) * 2.0 + (soil.a - 0.5) * 0.5;

  // Open water: the mere's pools, and the lake that lies past the mere's shore.
  var pool = 0.0;
  var bank = 0.0;
  for (var i = 0; i < ${POOLS.length}; i++) {
    let d = distance(m, GW_POOL[i].xy) + wob * 0.7;
    pool = max(pool, 1.0 - smoothstep(GW_POOL[i].z - 0.9, GW_POOL[i].z - 0.45, d));
    bank = max(bank, 1.0 - smoothstep(GW_POOL[i].z - 0.4, GW_POOL[i].z + 2.2, d));
  }
  let mere_d = distance(m, GW_D[${districtIndex('mere')}].xy) + wob * 3.0;
  let lake_zone = 1.0 - smoothstep(${(LAKE_REACH - 6).toFixed(1)}, ${LAKE_REACH.toFixed(1)}, mere_d);
  let lake = smoothstep(1.3, 1.9, -depth + wob * 0.4) * lake_zone;
  bank = max(bank, smoothstep(-1.6, 0.6, -depth) * lake_zone);
  let water = max(pool, lake);

  // Turf or bare earth: the bake says which is likely, the heights decide blade by blade.
  let dug = 1.0 - bk.a;
  let verge = smoothstep(0.03, 0.45, bk.b);
  let bare = saturate(
    (1.0 - smoothstep(0.3, 0.56, bk.r)) * 0.85 + dug * 2.2 + verge * 0.6 + bank * 1.4);
  let g = saturate(((soil.g - soil.a) * 0.6 + 0.5 - bare) * 5.0 + 0.5);
  let moss = smoothstep(0.52, 0.8, bk.g);
  var grassC = mix(${v3(lin(SURFACE.turf))}, ${v3(lin(SURFACE.grassDry))}, smoothstep(0.35, 0.7, broad.b));
  // The field's grass is long and bleached; the wood's is thin and dark.
  grassC = mix(grassC, mix(${v3(lin(SURFACE.grassPale))}, ${v3(lin(SURFACE.hay))}, broad.g), in_field * 0.85);
  grassC = mix(grassC, ${v3(lin(SURFACE.moss))}, max(moss * 0.8, in_wood * 0.45));
  var earthC = mix(${v3(lin(SURFACE.soil))}, ${v3(lin(SURFACE.mound))}, smoothstep(0.3, 0.65, broad.a));
  earthC = mix(earthC, ${v3(lin(SURFACE.litter))} * (0.75 + 0.5 * broad.g), in_wood * 0.8);
  earthC = mix(earthC, ${v3(lin(SURFACE.mud))} * 0.85, max(in_mere * 0.7, bank));
  earthC = mix(earthC, ${v3(lin(SURFACE.moss))}, moss * 0.35);
  var c = mix(earthC * soil.b * 2.5, grassC * soil.r * 2.0, g);
  var nxz = mix(soilN.zw, soilN.xy, g) * 2.0 - 1.0;
  var rough = mix(0.86, 0.97, g);

  // Standing water in the low spots of bare earth: dark, flat and bright where a light hits it.
  // The mere's mud holds far more of it.
  let hold = 0.42 + 0.16 * max(in_mere, bank);
  let wet = (1.0 - g) * bare * smoothstep(hold, hold - 0.12, soil.a + (broad.g - 0.5) * 0.5)
    * smoothstep(0.25, 0.6, bare);
  c *= 1.0 - 0.25 * wet;
  rough = mix(rough, 0.16, wet);
  nxz *= 1.0 - wet;

  // Cobbles: every stone in the middle of a path, the proud ones first toward its edge. The
  // vaults are paved in paler, closer stone.
  let wc = smoothstep(0.4, 0.56, bk.b * 1.25 + (cob.a - 0.55) * 0.75) * step(0.02, bk.b);
  let cobC = mix(${v3(lin(SURFACE.cobbleDark))}, ${v3(lin(SURFACE.cobble))}, smoothstep(0.3, 0.6, broad.r))
    * mix(1.0, cob.b * 2.0, 0.75) * (0.8 + 0.4 * broad.a) * (1.0 + 0.3 * in_vaults);
  c = mix(c, cobC, wc);
  nxz = mix(nxz, cob.xy * 2.0 - 1.0, wc);
  rough = mix(rough, 0.62 + 0.28 * cob.a, wc);

  // The dais.
  let wd = dai.a;
  c = mix(c, ${v3(lin(SURFACE.flag))} * dai.b * 2.0, wd);
  nxz = mix(nxz, dai.xy * 2.0 - 1.0, wd);
  rough = mix(rough, 0.72, wd);

  // The bell field's burn: a ring of char round the bell's grave, ash-pale at its inner lip,
  // and the grave itself a pit of black earth. Nothing grows on either.
  let fm = m - vec2f(${BELL_GRAVE[0].toFixed(1)}, ${BELL_GRAVE[1].toFixed(1)});
  let fr = length(fm);
  let ragged = (broad.r - 0.5) * 3.0 + (soil.a - 0.5) * 1.2;
  let ring = 1.0 - smoothstep(0.7, 1.9, abs(fr - ${SCORCH_RING.toFixed(1)} + ragged));
  let pit_r = length(fm / vec2f(2.5, 6.4)) + (soil.a - 0.5) * 0.2;
  let pit = 1.0 - smoothstep(0.8, 1.0, pit_r);
  let spokes = smoothstep(0.72, 0.98, sin(atan2(fm.y, fm.x) * 9.0 + broad.g * 2.5))
    * smoothstep(5.0, 8.0, fr) * (1.0 - smoothstep(${(SCORCH_RING - 4).toFixed(1)}, ${SCORCH_RING.toFixed(1)}, fr));
  let burnt = max(max(ring, pit), spokes * 0.7);
  let charC = mix(${v3(lin(SURFACE.socket))}, ${v3(lin(SURFACE.soil))} * 0.55, 0.45) * (0.35 + 1.5 * soil.b)
    + ${v3(GLOW.ash)} * 0.16 * smoothstep(0.62, 0.8, cob.a) * smoothstep(0.5, 0.7, broad.a + soil.g * 0.4);
  c = mix(c, charC, burnt * 0.9);
  // The pit is deepest, and darkest, down its middle.
  c *= 1.0 - 0.75 * pit * (1.0 - smoothstep(0.1, 0.95, pit_r));
  let lip = (1.0 - smoothstep(0.0, 0.7, abs(fr - ${(SCORCH_RING - 1.9).toFixed(1)} + ragged)))
    * smoothstep(0.45, 0.7, soil.g);
  c = mix(c, ${v3(GLOW.ash)} * 0.5, lip * 0.6);
  rough = mix(rough, 0.95, burnt);
  nxz *= 1.0 - 0.5 * burnt;

  // Dug, trodden and scorched earth round every solid thing: it sits them on the ground.
  let ao = mix(1.0, bk.a, 0.8);
  c *= ao;

  // Beyond the fence: rougher and a shade darker, so the yard reads as the kept place.
  let out = smoothstep(0.3, 5.0, -depth);
  c *= 1.0 - 0.3 * out * (1.0 - wc);

  // Open water lies over all of it: black, flat, with a slow ripple that catches the moon and
  // any fire near it. A pale line of scum marks where it meets the mud. On the art clock (the
  // draw's params.x, yard.ts), so the water and the beam hold still when the night is paused.
  let t = in.params.x;
  let rip = vec2f(
    sin(m.x * 2.3 + m.y * 0.7 + t * 0.9) + sin(m.x * 5.1 - t * 1.3),
    sin(m.y * 2.9 - m.x * 0.5 - t * 0.8) + sin(m.y * 4.3 + t * 1.1)) * 0.02;
  let shore = water * (1.0 - water) * 4.0;
  c = mix(c, ${v3(lin(SURFACE.water))} * (0.8 + 0.4 * broad.g), water);
  c = mix(c, ${v3(lin(SURFACE.reed))} * 0.7, shore * 0.5);
  nxz = mix(nxz, rip, water);
  rough = mix(rough, 0.1, water);
  // The night sky lies on it: a dim grey sheet, broken into long slow bands, with thin bright
  // threads where a ripple turns the moon toward the eye. Without it the water is a hole.
  let band = sin(m.y * 1.3 + sin(m.x * 0.45 + t * 0.21) * 1.8 + t * 0.35)
    * sin(m.y * 0.37 - m.x * 0.21 + t * 0.13);
  let thread = smoothstep(0.82, 1.0, sin(m.y * 6.0 + sin(m.x * 1.1 - t * 0.5) * 2.2 + t * 0.9))
    * smoothstep(0.1, 0.6, band);
  let sheen = ${v3(lin(SURFACE.slate))} * vec3f(0.62, 0.66, 0.6) * (0.55 + 0.45 * band + 2.2 * thread) * water
    * (0.6 + 0.8 * broad.g);

  // The lantern of the dead in the bell house turns, and its light crosses the whole yard: a
  // pale bar on the ground, twice a minute, that points back at the bell field.
  let lm = m - vec2f(${BELL_HOUSE[0].toFixed(1)}, ${BELL_HOUSE[1].toFixed(1)});
  let ld = length(lm);
  let turn = fract((atan2(lm.y, lm.x) - t * 0.21) / 6.2831853 + 0.5) - 0.5;
  let bar = (1.0 - smoothstep(0.0, 1.0, abs(turn) * 6.2831853 * ld / (2.2 + ld * 0.035)))
    * smoothstep(5.0, 12.0, ld) * (1.0 - smoothstep(120.0, 190.0, ld));
  let beam = (c * 2.2 + vec3f(0.012)) * ${v3(GLOW.graveLight)} * bar * (0.55 + 30.0 / (ld + 30.0));

  let n = normalize(vec3f(nxz.x, 1.0, nxz.y));
  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  let raw = engine_pbr_layers(
    c, 0.0, rough, n, v, in.worldPos, ao, vec3f(0.0), engine_instance_layers(in.flags),
  );
  // A soft cap (GROUND_LIT_MAX): the brightest channel rolls off toward it, the hue is kept.
  let peak = max(max(raw.r, raw.g), max(raw.b, 1e-5));
  let knee = ${(GROUND_LIT_MAX * GROUND_KNEE).toFixed(3)};
  let room = ${(GROUND_LIT_MAX * (1 - GROUND_KNEE)).toFixed(3)};
  let soft = select(peak, knee + room * (1.0 - exp(-(peak - knee) / room)), peak > knee);
  let lit = raw * (soft / peak);
  var o: FragOut;
  o.color = vec4f(
    lit + engine_fog(sheen + beam, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos), 1.0);
  o.emissive = vec4f(0.0, 0.0, 0.0, 1.0);
  engine_write_aux(&o, vec2f(rough, 0.0), engine_velocity(in));
  return o;
}
`;

export interface Ground {
  readonly material: Material;
  /** The soil sheet and its normals, shared with the stone material for its weathering. */
  readonly soil: Texture;
  readonly soilNormal: Texture;
  /** Milliseconds the CPU spent painting the sheets. */
  readonly paintMs: number;
  dispose(): void;
}

export function createGround(
  renderer: Renderer,
  graves: readonly number[],
  stains: readonly number[],
): Ground {
  const t0 = performance.now();
  // Painted in workers at boot when there were any (art/ground-bake.ts); here, what is missing.
  const sheets = paintGround(graves, stains, takePaintedGround());
  const paintMs = performance.now() - t0;
  const material = renderer.createMaterial({
    label: 'gw-ground',
    wgsl: GROUND_WGSL,
    fragmentEntry: 'fs_ground',
    // Opaque: the engine's default is alpha, which writes no depth.
    blend: 'opaque',
    aux: true,
    textures: 5,
    sampler: 'linear-mip-repeat',
  });
  const bake = renderer.textureFromPixels({
    width: BAKE_SIZE,
    height: BAKE_SIZE,
    data: sheets.bake,
    label: 'gw-ground-bake',
  });
  const sheet = (data: Uint8Array<ArrayBuffer>, size: number, label: string): Texture =>
    loadTexture(
      renderer.device,
      { width: size, height: size, data },
      { format: 'rgba8unorm', mips: true, label },
    );
  const cobble = sheet(sheets.cobble, DETAIL_SIZE, 'gw-cobble');
  const soil = sheet(sheets.soil, DETAIL_SIZE, 'gw-soil');
  const soilNormal = sheet(sheets.soilNormal, DETAIL_SIZE, 'gw-soil-normal');
  const dais = sheet(sheets.dais, DAIS_SIZE, 'gw-dais');
  material.setTexture(0, bake);
  material.setTexture(1, cobble);
  material.setTexture(2, soil);
  material.setTexture(3, soilNormal);
  material.setTexture(4, dais);
  return {
    material,
    soil,
    soilNormal,
    paintMs,
    dispose() {
      material.destroy();
      for (const t of [bake, cobble, soil, soilNormal, dais]) t.destroy();
    },
  };
}
