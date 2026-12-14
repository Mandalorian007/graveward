/**
 * The yard's ground: what the camera looks at most of the night.
 *
 * It is one plane and one draw. The material is put together from small textures painted in
 * code at startup, so the frame pays a handful of texture reads and no noise:
 *
 * - the bake (`bakeGround`), one texel every 21 cm over the whole plane: red where turf gives way
 *   to bare earth, green the moss, blue the paths, alpha the dark dug earth round solid things;
 * - three tiling detail sheets with mips, 128 texels a metre: cobbles (normal, tone, height),
 *   soil (grass and earth tone and height) and the soil's normals;
 * - the dais, a sheet of its own: ringed flagstones round a carved hub whose long point shows
 *   the way to the gate.
 *
 * The bake says where each material lies; the detail sheets' heights decide the edge between
 * two of them, so cobbles thin out stone by stone into the verge and grass grows into the mud
 * blade by blade. Low spots in bare earth hold water, which is the only shiny thing here.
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
import { ARENA_RADIUS, YARD_OBSTACLES } from '../rules/yard';
import { lin, type Rgb, SURFACE } from './palette';

/** Ground plane size (metres). */
/** The ground reaches 50 m past the wall on every side, whatever the yard's radius. */
export const GROUND_SIZE = 2 * (ARENA_RADIUS + 50);
/** Where the fence gate stands: the far side of the yard from the default camera. */
export const GATE_ANGLE = -Math.PI / 4;
/** Radius of the flagstone dais at the centre. */
export const DAIS_RADIUS = 5.2;

const BAKE_SIZE = 768;
/** Detail sheets: texels a side, and the metres one repeat covers. */
const DETAIL_SIZE = 512;
const DETAIL_TILE = 4;
/** The dais sheet: texels a side, and the metres it covers (centred on the origin). */
const DAIS_SIZE = 1024;
const DAIS_SPAN = 13;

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

/**
 * The cobbled paths, as spokes from the dais: `[x, z, half width]` of each far end. They give
 * the player bearings: any path leads back to the middle, and each ends at a landmark (the gate
 * and the lane beyond it, the crypt door, the ringed cross, the south brazier).
 */
const PATH_ENDS: readonly (readonly [number, number, number])[] = (() => {
  /** A spoke that stops `short` metres before the middle of `o`. */
  const toward = (o: { x: number; z: number } | undefined, short: number, w: number) => {
    if (!o) return null;
    const d = Math.hypot(o.x, o.z);
    const k = Math.max(0, d - short) / (d || 1);
    return [o.x * k, o.z * k, w] as const;
  };
  const of = (kind: string) => YARD_OBSTACLES.filter((o) => o.kind === kind);
  const lane = ARENA_RADIUS + 32;
  const ends = [
    [Math.cos(GATE_ANGLE) * lane, Math.sin(GATE_ANGLE) * lane, 1.9] as const,
    toward(of('crypt')[0], 3.6, 1.5),
    toward(of('monument').at(-1), 1.5, 1.2),
    toward(of('brazier').at(-1), 1.5, 1.2),
  ];
  return ends.filter((e) => e !== null);
})();
/** The ring walk inside the fence: radius and half width. */
const RING_WALK = [ARENA_RADIUS * 0.75, 1.0] as const;

/** 0 off a path, 1 on it. The bake holds the same shapes, with a wobble. */
export function pathAt(x: number, z: number): number {
  let m = 0;
  for (const [bx, bz, w] of PATH_ENDS)
    m = Math.max(m, 1 - smooth(w, w + 0.9, segDist(x, z, 0, 0, bx, bz)));
  const ring = Math.abs(Math.hypot(x, z) - RING_WALK[0]);
  return Math.max(m, 1 - smooth(RING_WALK[1], RING_WALK[1] + 0.9, ring));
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

/**
 * Where each material lies. `graves` is `[x, z, yaw]` per plot; `stains` is `[x, z, radius]` per
 * other thing that stands on the ground (the wall's piers, the ruin, the trees outside).
 *
 * The four sides of the yard differ here too, so the ground itself gives bearings: the south
 * (toward the camera) is the poor ground, more bare earth than turf; the west is damp and
 * mossy; the north, by the gate, is kept.
 */
export function bakeGround(
  graves: readonly number[],
  stains: readonly number[] = [],
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(BAKE_SIZE * BAKE_SIZE * 4);
  const dark = new Float32Array(BAKE_SIZE * BAKE_SIZE).fill(1);
  for (const o of YARD_OBSTACLES) {
    if (o.kind === 'crypt') stain(dark, o.x, o.z, o.r + 2.4, o.r + 2.4, 0, 0.6, 0.5);
    else if (o.kind === 'tree') stain(dark, o.x, o.z, o.r + 2.6, o.r + 2.6, 0, 0.2, 0.55);
    else if (o.kind === 'monument') stain(dark, o.x, o.z, o.r + 1.3, o.r + 1.3, 0, 0.5, 0.55);
    else stain(dark, o.x, o.z, o.r + 1.1, o.r + 1.1, 0, 0.35, 0.5);
  }
  for (let g = 0; g < graves.length; g += 3)
    stain(dark, graves[g], graves[g + 1], 1.1, 1.8, graves[g + 2], 0.3, 0.72);
  for (let s = 0; s < stains.length; s += 3)
    stain(dark, stains[s], stains[s + 1], stains[s + 2], stains[s + 2], 0, 0.3, 0.6);
  const half = GROUND_SIZE / 2;
  const s2 = Math.SQRT1_2;
  for (let j = 0; j < BAKE_SIZE; j++) {
    const z = ((j + 0.5) / BAKE_SIZE) * GROUND_SIZE - half;
    for (let i = 0; i < BAKE_SIZE; i++) {
      const x = ((i + 0.5) / BAKE_SIZE) * GROUND_SIZE - half;
      const at = (j * BAKE_SIZE + i) * 4;
      const r = Math.hypot(x, z);
      const inv = 1 / Math.max(r, 1e-3);
      const reach = smooth(7, 20, r);
      // South is (-x, +z), west (-x, -z), north (+x, -z): the camera looks north.
      const south = smooth(0.25, 0.95, (-x + z) * s2 * inv) * reach;
      const west = smooth(0.25, 0.95, (-x - z) * s2 * inv) * reach;
      const north = smooth(0.25, 0.95, (x - z) * s2 * inv) * reach;
      const turf = fbm(x * 0.11, z * 0.11, 4) - south * 0.2 + north * 0.1;
      const moss = fbm(x * 0.42 + 17, z * 0.42 + 3, 2) + west * 0.22 - south * 0.1;
      out[at] = Math.min(1, Math.max(0, turf)) * 255;
      out[at + 1] = Math.min(1, Math.max(0, moss)) * 255;
      let path = 0;
      const wob = (valueNoise(x * 0.35 + 5, z * 0.35 + 9) - 0.5) * 1.1;
      for (let p = 0; p < PATH_ENDS.length; p++) {
        const e = PATH_ENDS[p];
        // Only the gate's lane leaves the yard.
        if (p > 0 && r > RING_WALK[0] + 6) continue;
        path = Math.max(path, 1 - smooth(e[2], e[2] + 0.9, segDist(x, z, 0, 0, e[0], e[1]) + wob));
      }
      if (r < RING_WALK[0] + 6) {
        const ring = Math.abs(r - RING_WALK[0]) + wob;
        path = Math.max(path, 1 - smooth(RING_WALK[1], RING_WALK[1] + 0.9, ring));
      }
      out[at + 2] = path * 255;
      out[at + 3] = dark[j * BAKE_SIZE + i] * 255;
    }
  }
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
export function paintGround(graves: readonly number[], stains: readonly number[]): GroundSheets {
  const S = DETAIL_SIZE;
  const grassH = new Float32Array(S * S);
  const earthH = new Float32Array(S * S);
  const soil = bakeSoil(grassH, earthH);
  const soilNormal = new Uint8Array(S * S * 4);
  packNormal(grassH, S, 2.2, soilNormal, 0, true);
  packNormal(earthH, S, 3.0, soilNormal, 2, true);
  return {
    bake: bakeGround(graves, stains),
    cobble: bakeCobble(),
    soil,
    soilNormal,
    dais: bakeDais(),
  };
}

// ----------------------------------------------------------------- material --

function v3(c: Rgb, k = 1): string {
  return `vec3f(${(c[0] * k).toFixed(5)}, ${(c[1] * k).toFixed(5)}, ${(c[2] * k).toFixed(5)})`;
}

const R = ARENA_RADIUS;

const GROUND_WGSL = /* wgsl */ `
${WGSL_PBR}

@group(1) @binding(1) var gwSamp: sampler;
@group(1) @binding(2) var gwBake: texture_2d<f32>;
@group(1) @binding(3) var gwCobble: texture_2d<f32>;
@group(1) @binding(4) var gwSoil: texture_2d<f32>;
@group(1) @binding(5) var gwSoilN: texture_2d<f32>;
@group(1) @binding(6) var gwDais: texture_2d<f32>;

@fragment fn fs_ground(in: VSOut) -> FragOut {
  let p = in.worldPos.xz;
  let r = length(p);
  let bk = textureSampleLevel(
    gwBake, gwSamp, clamp(p / ${GROUND_SIZE.toFixed(1)} + 0.5, vec2f(0.002), vec2f(0.998)), 0.0);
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

  // Turf or bare earth: the bake says which is likely, the heights decide blade by blade.
  let dug = 1.0 - bk.a;
  let verge = smoothstep(0.03, 0.45, bk.b);
  let bare = saturate((1.0 - smoothstep(0.3, 0.56, bk.r)) * 0.85 + dug * 2.2 + verge * 0.6);
  let g = saturate(((soil.g - soil.a) * 0.6 + 0.5 - bare) * 5.0 + 0.5);
  let moss = smoothstep(0.52, 0.8, bk.g);
  var grassC = mix(${v3(lin(SURFACE.turf))}, ${v3(lin(SURFACE.grassDry))}, smoothstep(0.35, 0.7, broad.b));
  grassC = mix(grassC, ${v3(lin(SURFACE.moss))}, moss * 0.8);
  var earthC = mix(${v3(lin(SURFACE.soil))}, ${v3(lin(SURFACE.mound))}, smoothstep(0.3, 0.65, broad.a));
  earthC = mix(earthC, ${v3(lin(SURFACE.moss))}, moss * 0.35);
  var c = mix(earthC * soil.b * 2.0, grassC * soil.r * 2.0, g);
  var nxz = mix(soilN.zw, soilN.xy, g) * 2.0 - 1.0;
  var rough = mix(0.86, 0.97, g);

  // Standing water in the low spots of bare earth: dark, flat and bright where a light hits it.
  let wet = (1.0 - g) * bare * smoothstep(0.42, 0.3, soil.a + (broad.g - 0.5) * 0.5)
    * smoothstep(0.25, 0.6, bare);
  c *= 1.0 - 0.45 * wet;
  rough = mix(rough, 0.16, wet);
  nxz *= 1.0 - wet;

  // Cobbles: every stone in the middle of a path, the proud ones first toward its edge.
  let wc = smoothstep(0.4, 0.56, bk.b * 1.25 + (cob.a - 0.55) * 0.75) * step(0.02, bk.b);
  let cobC = mix(${v3(lin(SURFACE.cobbleDark))}, ${v3(lin(SURFACE.cobble))}, smoothstep(0.3, 0.6, broad.r))
    * mix(1.0, cob.b * 2.0, 0.75) * (0.8 + 0.4 * broad.a);
  c = mix(c, cobC, wc);
  nxz = mix(nxz, cob.xy * 2.0 - 1.0, wc);
  rough = mix(rough, 0.62 + 0.28 * cob.a, wc);

  // The dais.
  let wd = dai.a;
  c = mix(c, ${v3(lin(SURFACE.flag))} * dai.b * 2.0, wd);
  nxz = mix(nxz, dai.xy * 2.0 - 1.0, wd);
  rough = mix(rough, 0.72, wd);

  // Dug, trodden and scorched earth round every solid thing: it sits them on the ground.
  let ao = mix(1.0, bk.a, 0.8);
  c *= ao;

  // Beyond the fence: rougher and a shade darker, so the yard reads as the kept place.
  let out = smoothstep(${(R + 0.3).toFixed(1)}, ${(R + 5).toFixed(1)}, r);
  c *= 1.0 - 0.3 * out * (1.0 - wc);

  let n = normalize(vec3f(nxz.x, 1.0, nxz.y));
  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  let lit = engine_pbr_layers(
    c, 0.0, rough, n, v, in.worldPos, ao, vec3f(0.0), engine_instance_layers(in.flags),
  );
  var o: FragOut;
  o.color = vec4f(lit, 1.0);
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
  const sheets = paintGround(graves, stains);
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
