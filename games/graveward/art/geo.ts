/**
 * Geometry helpers for the art lane: build-time only (never called per frame).
 *
 * `Parts` collects engine geom primitives, places each with a TRS matrix, paints it a colour and
 * merges the lot into one `Geometry`, so a whole prop family or a whole body is one mesh and one
 * draw. For rigged bodies (`rig.ts`) each part also carries its joint index in `uv.x` and its
 * glow strength in `uv.y`.
 */
import {
  computeBounds,
  type Geometry,
  mergeGeometry,
  plane,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import type { Rgb } from './palette';

/** Floats per vertex in `VERTEX_LAYOUT_3D`: pos 3, normal 3, uv 2, colour 4. */
const F = 12;

/**
 * A 3×4 row-major matrix: scale, then roll about z, pitch about x, yaw about y, then translate.
 * Angles in radians. A model faces +z; yaw turns +z toward +x.
 */
export function trs(
  x: number,
  y: number,
  z: number,
  pitch = 0,
  yaw = 0,
  roll = 0,
  sx = 1,
  sy = sx,
  sz = sx,
  out: Float32Array = new Float32Array(12),
): Float32Array {
  const cx = Math.cos(pitch);
  const sxr = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const syr = Math.sin(yaw);
  const cz = Math.cos(roll);
  const szr = Math.sin(roll);
  // R = Ry * Rx * Rz
  const r00 = cy * cz + syr * sxr * szr;
  const r01 = -cy * szr + syr * sxr * cz;
  const r02 = syr * cx;
  const r10 = cx * szr;
  const r11 = cx * cz;
  const r12 = -sxr;
  const r20 = -syr * cz + cy * sxr * szr;
  const r21 = syr * szr + cy * sxr * cz;
  const r22 = cy * cx;
  out[0] = r00 * sx;
  out[1] = r01 * sy;
  out[2] = r02 * sz;
  out[3] = x;
  out[4] = r10 * sx;
  out[5] = r11 * sy;
  out[6] = r12 * sz;
  out[7] = y;
  out[8] = r20 * sx;
  out[9] = r21 * sy;
  out[10] = r22 * sz;
  out[11] = z;
  return out;
}

/**
 * A matrix that stretches a unit-height primitive (centred on the origin, along y) into a limb
 * from `a` to `b` with thickness scale `t` (x and z).
 */
export function limb(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  t = 1,
): Float32Array {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1e-6;
  // Unit y must map to d / len. Build an orthonormal basis around it.
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  // A side vector not parallel to u.
  let px = 0;
  const py = 0;
  let pz = 1;
  if (Math.abs(uz) > 0.9) {
    px = 1;
    pz = 0;
  }
  // x axis = normalize(p × u)
  let xx = py * uz - pz * uy;
  let xy = pz * ux - px * uz;
  let xz = px * uy - py * ux;
  const xl = Math.hypot(xx, xy, xz);
  xx /= xl;
  xy /= xl;
  xz /= xl;
  // z axis = x × u
  const zx = xy * uz - xz * uy;
  const zy = xz * ux - xx * uz;
  const zz = xx * uy - xy * ux;
  const m = new Float32Array(12);
  m[0] = xx * t;
  m[1] = ux * len;
  m[2] = zx * t;
  m[3] = (ax + bx) / 2;
  m[4] = xy * t;
  m[5] = uy * len;
  m[6] = zy * t;
  m[7] = (ay + by) / 2;
  m[8] = xz * t;
  m[9] = uz * len;
  m[10] = zz * t;
  m[11] = (az + bz) / 2;
  return m;
}

/** Overwrite every vertex's colour (and, for rigs, uv = joint, glow). */
export function paint(g: Geometry, c: Rgb, joint = -1, glow = 0): Geometry {
  const v = g.vertices;
  for (let i = 0; i < v.length; i += F) {
    if (joint >= 0) {
      v[i + 6] = joint;
      v[i + 7] = glow;
    }
    v[i + 8] = c[0];
    v[i + 9] = c[1];
    v[i + 10] = c[2];
    v[i + 11] = 1;
  }
  return g;
}

/** Darken vertices toward the bottom (`y` below `y0`) and add per-vertex noise: cheap AO. */
export function shade(g: Geometry, y0: number, y1: number, floor: number, seed = 0): Geometry {
  const v = g.vertices;
  for (let i = 0; i < v.length; i += F) {
    const t = Math.min(1, Math.max(0, (v[i + 1] - y0) / (y1 - y0 || 1)));
    const h = Math.sin((v[i] * 12.9898 + v[i + 2] * 78.233 + seed) * 43758.5453);
    const n = 1 + 0.08 * (h - Math.floor(h) - 0.5);
    const k = (floor + (1 - floor) * t) * n;
    v[i + 8] *= k;
    v[i + 9] *= k;
    v[i + 10] *= k;
  }
  return g;
}

/**
 * A sheet of cloth: a `cols` by `rows` grid whose points come from `at(u, v, out)` (u across,
 * v from the pinned edge, both 0..1). Smooth normals. Each vertex's `uv.y` is set to
 * `-weight(u, v)`, the rig's cloth weight (0 pinned, 1 the free end); add it with `Parts.cloth`.
 */
export function sheet(
  cols: number,
  rows: number,
  at: (u: number, v: number, out: number[]) => void,
  weight: (u: number, v: number) => number,
): Geometry {
  const g = plane({ size: 1, segments: [cols, rows] });
  const vx = g.vertices;
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  const c = [0, 0, 0];
  const e = 0.01;
  for (let i = 0; i < vx.length; i += F) {
    const u = vx[i] + 0.5;
    const v = vx[i + 2] + 0.5;
    at(u, v, a);
    at(Math.min(1, u + e), v, b);
    at(u, Math.min(1, v + e), c);
    const su = u + e > 1 ? -1 : 1;
    const sv = v + e > 1 ? -1 : 1;
    if (su < 0) at(u - e, v, b);
    if (sv < 0) at(u, v - e, c);
    const ux = (b[0] - a[0]) * su;
    const uy = (b[1] - a[1]) * su;
    const uz = (b[2] - a[2]) * su;
    const wx = (c[0] - a[0]) * sv;
    const wy = (c[1] - a[1]) * sv;
    const wz = (c[2] - a[2]) * sv;
    let nx = wy * uz - wz * uy;
    let ny = wz * ux - wx * uz;
    let nz = wx * uy - wy * ux;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    vx[i] = a[0];
    vx[i + 1] = a[1];
    vx[i + 2] = a[2];
    vx[i + 3] = nx;
    vx[i + 4] = ny;
    vx[i + 5] = nz;
    vx[i + 6] = 0;
    vx[i + 7] = -weight(u, v);
  }
  computeBounds(vx, F, g.bounds);
  return g;
}

/** Collects placed, painted parts and merges them. */
export class Parts {
  private readonly list: Geometry[] = [];

  /**
   * `rigged`: every part names a joint (default 0, the still root), so no primitive's own uv is
   * ever read as a joint index or a glow.
   */
  constructor(private readonly rigged = false) {}

  /** Add `g` (consumed: transformed and painted in place). */
  add(g: Geometry, c: Rgb, m?: ArrayLike<number>, joint = -1, glow = 0): this {
    if (m) transformGeometry(g, m);
    paint(g, c, this.rigged && joint < 0 ? 0 : joint, glow);
    this.list.push(g);
    return this;
  }

  /**
   * Add a `sheet` as cloth on `joint`: painted, but each vertex keeps its own cloth weight.
   * `fold` darkens alternate columns a little, so the cloth shows its folds.
   */
  cloth(g: Geometry, c: Rgb, joint: number, fold = 0): this {
    const v = g.vertices;
    for (let i = 0, n = 0; i < v.length; i += F, n++) {
      const k = 1 - fold * (0.5 + 0.5 * Math.sin(n * 2.4 + v[i] * 9));
      v[i + 6] = joint;
      v[i + 8] = c[0] * k;
      v[i + 9] = c[1] * k;
      v[i + 10] = c[2] * k;
      v[i + 11] = 1;
    }
    this.list.push(g);
    return this;
  }

  /** Add an already painted geometry as it is. */
  raw(g: Geometry): this {
    this.list.push(g);
    return this;
  }

  get size(): number {
    return this.list.length;
  }

  build(): Geometry {
    return mergeGeometry(...this.list);
  }
}
