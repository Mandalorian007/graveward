/**
 * The five dead, as the crowd draws them: each one merged mesh and a joint table for the crowd
 * material (`dead-rig.ts`). Built once at start.
 *
 * They are told apart by outline first, from the game camera, high and far:
 *
 * - Shambler: a starved corpse bent double. A long pale skull thrust forward, a hollow cage of
 *   ribs, a bare spine for a waist, arms too long, one reaching. Half wear a dark cowl.
 * - Wraith: a tall pale sliver with no legs. A peaked hood, an empty face, arms of bone held out
 *   ahead, and a tail of rags streaming behind it.
 * - Brute: a wide dark slab of dead meat, shoulders above its head, carrying a stone grave
 *   cross over one shoulder.
 * - Grave Knight: tall and upright in black plate. Pale horns, a pale tabard, a cape, and a
 *   greatsword over the shoulder with a line of grave-light down it.
 * - Bell-Eater: a hunched giant on its knuckles. Antlers, an open cage of ribs as wide as a
 *   cart, and the bronze bell hanging inside it.
 *
 * Every body also carries the parts that show a state (`TAG_*`): a nail and a flame that the
 * shader draws only while the body is Pinned or in Candlelight.
 *
 * Meshes are lofted tubes with shared vertices (no uv seams), so a limb of four sides and three
 * rings is twelve vertices: far fewer than the engine's boxes and cylinders for the same shape.
 */
import {
  box,
  computeBounds,
  type Geometry,
  mergeGeometry,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import { KIND_HEIGHT } from './bodies';
import {
  type DeadJoint,
  type DeadLook,
  SURF_BONE,
  SURF_BRONZE,
  SURF_CLOTH,
  SURF_HIDE,
  SURF_PLATE,
  SURF_STONE,
  TAG_A,
  TAG_B,
  TAG_BODY,
  TAG_CANDLE,
  TAG_NOT_B,
  TAG_PINNED,
  TAG_RIBS,
} from './dead-rig';
import { limb, sheet, trs } from './geo';
import { GLOW, lin, type Rgb, SURFACE } from './palette';

const F = 12;
const PI = Math.PI;
const J_STILL = 0;
const J_SPINE = 1;
const J_HEAD = 2;
const J_ARM_L = 3;
const J_ARM_R = 4;
const J_LEG_L = 5;
const J_LEG_R = 6;
const J_EXTRA = 7;
const J_FORE_L = 8;
const J_FORE_R = 9;
const J_SHIN_L = 10;
const J_SHIN_R = 11;

export interface DeadBody {
  name: string;
  geometry: Geometry;
  joints: DeadJoint[];
  look: DeadLook;
  /** Height in metres (`KIND_HEIGHT`): where fx floats a mark. */
  height: number;
  /** Stride length in metres: the walk phase advances 2 pi per stride, so feet do not slide. */
  stride: number;
  /** Metres the body rises and falls twice a stride. */
  bob: number;
  /** The joint table at full charge (the Bell-Eater enraged), blended in by the crowd. */
  chargedJoints?: DeadJoint[];
}

type V3 = readonly [number, number, number];
/** A ring of a tube: x, y, z, radius across, radius the other way (default the same). */
type Ring = readonly number[];

interface TubeOpt {
  /** Bit 1 closes the start, bit 2 the end. Default both. */
  caps?: number;
  /** Glow of every vertex, or one a ring. */
  glow?: number | readonly number[];
  /** Glow of the end cap's centre (a lit eye in a dark socket). */
  tipGlow?: number;
  tag?: number;
  /** Colour multiplier at the start and the end. */
  fade?: readonly [number, number];
  /** Cloth weight a ring (0 pinned, 1 free). */
  cloth?: readonly number[];
}

let layout: Geometry['layout'] | undefined;

/**
 * What a colour is made of. The crowd shader paints each surface its own way (grain and stains
 * on bone, weave and dirt on cloth, scars on hide, rust on plate, verdigris on bronze), and it
 * learns the surface from the vertex tag: `tag + 16 * surface`.
 */
const SURFACE_OF = new Map<Rgb, number>();
const surf = (hex: string, surface: number): Rgb => {
  const c = lin(hex);
  SURFACE_OF.set(c, surface);
  return c;
};
const tagOf = (c: Rgb, tag: number): number => tag + 16 * (SURFACE_OF.get(c) ?? 0);

/** A tube lofted through `path` with `sides` sides, smooth normals and shared vertices. */
function tube(path: readonly Ring[], sides: number, c: Rgb, joint: number, o: TubeOpt = {}) {
  layout ??= box({ size: [1, 1, 1] }).layout;
  const n = path.length;
  const caps = o.caps ?? 3;
  const capA = caps & 1 ? 1 : 0;
  const capB = caps & 2 ? 1 : 0;
  const nv = n * sides + capA + capB;
  const v = new Float32Array(nv * F);
  const idx: number[] = [];
  const put = (i: number, x: number, y: number, z: number, ring: number, glow: number): void => {
    const f = o.fade ? o.fade[0] + ((o.fade[1] - o.fade[0]) * ring) / Math.max(1, n - 1) : 1;
    const b = i * F;
    v[b] = x;
    v[b + 1] = y;
    v[b + 2] = z;
    v[b + 6] = joint;
    v[b + 7] = o.cloth ? -o.cloth[ring] : glow;
    v[b + 8] = c[0] * f;
    v[b + 9] = c[1] * f;
    v[b + 10] = c[2] * f;
    v[b + 11] = tagOf(c, o.tag ?? TAG_BODY);
  };
  const glowAt = (r: number): number =>
    typeof o.glow === 'number' ? o.glow : o.glow ? o.glow[r] : 0;
  const tan: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    let tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    tan.push([tx, ty, tz]);
    // Side axis: world x, unless the tube runs along x.
    const sx = Math.abs(tx) > 0.9 ? 0 : 1;
    const sz = 1 - sx;
    // Z = S x t, X = t x Z
    let zx = -sz * ty;
    let zy = sz * tx - sx * tz;
    let zz = sx * ty;
    const zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl;
    zy /= zl;
    zz /= zl;
    const xx = ty * zz - tz * zy;
    const xy = tz * zx - tx * zz;
    const xz = tx * zy - ty * zx;
    const p = path[i];
    const rx = p[3];
    const rz = p[4] ?? rx;
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * 2 * PI;
      const cx = Math.cos(ang) * rx;
      const cz = Math.sin(ang) * rz;
      put(
        i * sides + k,
        p[0] + xx * cx + zx * cz,
        p[1] + xy * cx + zy * cz,
        p[2] + xz * cx + zz * cz,
        i,
        glowAt(i),
      );
    }
  }
  /** Add a triangle, wound so its face looks along (ox, oy, oz). */
  const tri = (a: number, b: number, d: number, ox: number, oy: number, oz: number): void => {
    const ax = v[a * F];
    const ay = v[a * F + 1];
    const az = v[a * F + 2];
    const ux = v[b * F] - ax;
    const uy = v[b * F + 1] - ay;
    const uz = v[b * F + 2] - az;
    const wx = v[d * F] - ax;
    const wy = v[d * F + 1] - ay;
    const wz = v[d * F + 2] - az;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    if (nx * ox + ny * oy + nz * oz >= 0) idx.push(a, b, d);
    else idx.push(a, d, b);
  };
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k;
      const b = i * sides + ((k + 1) % sides);
      const d = a + sides;
      const e = b + sides;
      // Outward: from the middle of the two ring centres to the middle of the quad.
      const mx = (path[i][0] + path[i + 1][0]) / 2;
      const my = (path[i][1] + path[i + 1][1]) / 2;
      const mz = (path[i][2] + path[i + 1][2]) / 2;
      const ox = (v[a * F] + v[b * F] + v[d * F] + v[e * F]) / 4 - mx;
      const oy = (v[a * F + 1] + v[b * F + 1] + v[d * F + 1] + v[e * F + 1]) / 4 - my;
      const oz = (v[a * F + 2] + v[b * F + 2] + v[d * F + 2] + v[e * F + 2]) / 4 - mz;
      tri(a, b, d, ox, oy, oz);
      tri(b, e, d, ox, oy, oz);
    }
  }
  if (capA) {
    const ci = n * sides;
    put(ci, path[0][0], path[0][1], path[0][2], 0, glowAt(0));
    for (let k = 0; k < sides; k++) tri(ci, k, (k + 1) % sides, -tan[0][0], -tan[0][1], -tan[0][2]);
  }
  if (capB) {
    const ci = n * sides + capA;
    const r = n - 1;
    put(ci, path[r][0], path[r][1], path[r][2], r, o.tipGlow ?? glowAt(r));
    for (let k = 0; k < sides; k++)
      tri(ci, r * sides + k, r * sides + ((k + 1) % sides), tan[r][0], tan[r][1], tan[r][2]);
  }
  // Smooth normals: each vertex takes the sum of its faces' normals.
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * F;
    const b = idx[t + 1] * F;
    const d = idx[t + 2] * F;
    const ux = v[b] - v[a];
    const uy = v[b + 1] - v[a + 1];
    const uz = v[b + 2] - v[a + 2];
    const wx = v[d] - v[a];
    const wy = v[d + 1] - v[a + 1];
    const wz = v[d + 2] - v[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const q of [a, b, d]) {
      v[q + 3] += nx;
      v[q + 4] += ny;
      v[q + 5] += nz;
    }
  }
  for (let i = 0; i < nv; i++) {
    const b = i * F;
    const l = Math.hypot(v[b + 3], v[b + 4], v[b + 5]);
    if (l > 1e-9) {
      v[b + 3] /= l;
      v[b + 4] /= l;
      v[b + 5] /= l;
    } else v[b + 4] = 1;
  }
  return { vertices: v, indices: new Uint16Array(idx), bounds: computeBounds(v, F), layout };
}

/** Collects the parts of one body. */
class Kit {
  private readonly list: Geometry[] = [];

  tube(path: readonly Ring[], sides: number, c: Rgb, joint: number, o?: TubeOpt): this {
    this.list.push(tube(path, sides, c, joint, o));
    return this;
  }

  /** A bone from `a` to `b`: knobbed at both ends, thin between. `fat` over 1 is muscle. */
  bone(c: Rgb, a: V3, b: V3, ra: number, rb: number, joint: number, sides = 4, fat = 0.72): this {
    const m = (ra + rb) * 0.5 * fat;
    return this.tube(
      [
        [a[0], a[1], a[2], ra],
        [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, m],
        [b[0], b[1], b[2], rb],
      ],
      sides,
      c,
      joint,
      // Open ended: both ends sit inside the next part.
      { fade: [0.85, 1.05], caps: 0 },
    );
  }

  /** A spike from `a` (radius `r`) to a point at `b`. */
  spike(c: Rgb, a: V3, b: V3, r: number, joint: number, sides = 3, tag = TAG_BODY): this {
    return this.tube(
      [
        [a[0], a[1], a[2], r],
        [b[0], b[1], b[2], r * 0.08],
      ],
      sides,
      c,
      joint,
      { caps: 0, tag, fade: [0.8, 1.15] },
    );
  }

  /** An engine primitive: placed, painted, hung on a joint. */
  prim(g: Geometry, c: Rgb, m: ArrayLike<number>, joint: number, glow = 0, tag = TAG_BODY): this {
    transformGeometry(g, m);
    const v = g.vertices;
    for (let i = 0; i < v.length; i += F) {
      v[i + 6] = joint;
      v[i + 7] = glow;
      v[i + 8] = c[0];
      v[i + 9] = c[1];
      v[i + 10] = c[2];
      v[i + 11] = tagOf(c, tag);
    }
    this.list.push(g);
    return this;
  }

  /**
   * A hanging rag: `cols` by `rows`, from the edge `a`..`b` down to `c`..`d` (the free end),
   * with `sag` metres of belly. `w` is the cloth weight at the free end.
   */
  rag(
    col: Rgb,
    a: V3,
    b: V3,
    c: V3,
    d: V3,
    joint: number,
    o: { cols?: number; rows?: number; w?: number; tag?: number; fold?: number } = {},
  ): this {
    const g = sheet(
      o.cols ?? 2,
      o.rows ?? 3,
      (u, t, out) => {
        // Ragged: the free edge is cut in teeth.
        const tooth = t > 0.99 ? 1 - 0.28 * Math.abs(Math.sin(u * 9.4 + a[0] * 7)) : 1;
        const tt = t * tooth;
        for (let i = 0; i < 3; i++) {
          const top = a[i] + (b[i] - a[i]) * u;
          const bot = c[i] + (d[i] - c[i]) * u;
          out[i] = top + (bot - top) * tt;
        }
      },
      (_u, t) => t * (o.w ?? 1),
    );
    const v = g.vertices;
    const fold = o.fold ?? 0.3;
    for (let i = 0, n = 0; i < v.length; i += F, n++) {
      const k = 1 - fold * (0.5 + 0.5 * Math.sin(n * 2.4 + v[i] * 9));
      v[i + 6] = joint;
      v[i + 8] = col[0] * k;
      v[i + 9] = col[1] * k;
      v[i + 10] = col[2] * k;
      v[i + 11] = tagOf(col, o.tag ?? TAG_BODY);
    }
    this.list.push(g);
    return this;
  }

  /**
   * A skull, `s` times life size, its neck joint at about (x, y - 0.1 s, z - 0.06 s): a long
   * cranium, cheekbones, a narrow upper jaw, two dark sockets each with a lit point, and a
   * hanging lower jaw.
   */
  skull(c: Rgb, x: number, y: number, z: number, s: number, joint: number, eye = 1.6): this {
    const dark = surf(SURFACE.boneDark, SURF_BONE);
    const r = (dy: number, dz: number, rx: number, rz: number): Ring => [
      x,
      y + dy * s,
      z + dz * s,
      rx * s,
      rz * s,
    ];
    this.tube(
      [
        r(-0.1, 0.045, 0.045, 0.055),
        r(-0.05, 0.03, 0.07, 0.082),
        r(0.01, 0.0, 0.098, 0.112),
        r(0.085, -0.02, 0.104, 0.128),
        r(0.145, -0.035, 0.07, 0.09),
      ],
      6,
      c,
      joint,
      { fade: [0.7, 1.08] },
    );
    for (const sx of [-1, 1]) {
      const ex = x + sx * 0.043 * s;
      const ey = y + 0.022 * s;
      this.tube(
        [
          [ex, ey, z + 0.06 * s, 0.034 * s, 0.03 * s],
          [ex, ey, z + 0.106 * s, 0.03 * s, 0.027 * s],
        ],
        5,
        lin(SURFACE.socket),
        joint,
        { caps: 2, tipGlow: eye },
      );
    }
    return this.tube([r(-0.115, 0.03, 0.058, 0.05), r(-0.19, 0.075, 0.04, 0.034)], 4, dark, joint);
  }

  /** The Pinned mark: an iron nail, head up, standing through the body. */
  nail(x: number, z: number, top: number, bottom: number, r: number): this {
    return this.tube(
      [
        [x, top, z, r * 2.5],
        [x, top - r * 2.2, z, r * 2.5],
        [x, top - r * 2.6, z, r],
        [x, bottom, z, r * 0.7],
      ],
      4,
      [1, 1, 1],
      J_STILL,
      { tag: TAG_PINNED, glow: [1.1, 0.9, 0.8, 0.6] },
    );
  }

  /** The Candlelight mark: a flame of height `h` standing on (x, y, z). */
  flame(x: number, y: number, z: number, h: number, joint: number): this {
    return this.tube(
      [
        [x, y, z, h * 0.1],
        [x, y + h * 0.22, z, h * 0.25],
        [x, y + h * 0.55, z, h * 0.16],
        [x, y + h, z, h * 0.02],
      ],
      5,
      [1, 1, 1],
      joint,
      { tag: TAG_CANDLE, glow: [1.6, 1.3, 1.1, 1.4] },
    );
  }

  build(): Geometry {
    return mergeGeometry(...this.list);
  }
}

/** Hip and knee joints. `crouch` bends the knees at rest. */
function legs(
  hipX: number,
  hipY: number,
  kneeY: number,
  swing: number,
  crouch: number,
  skew = 0,
): { hips: DeadJoint[]; knees: DeadJoint[] } {
  const hip = (x: number, phase: number): DeadJoint => ({
    pivot: [x, hipY, 0],
    base: -crouch * 0.5,
    swing,
    phase,
    idle: 0.02,
    skew,
    vary: 0.08,
  });
  const knee = (x: number, parent: number, phase: number): DeadJoint => ({
    pivot: [x, kneeY, 0],
    parent,
    base: crouch + swing * 0.5,
    swing: swing * 0.55,
    phase,
  });
  return {
    hips: [hip(hipX, 0), hip(-hipX, PI)],
    knees: [knee(hipX, J_LEG_L, -PI / 2), knee(-hipX, J_LEG_R, PI / 2)],
  };
}

/** Stride that matches a leg of length `len` swinging `swing` radians each way. */
const strideOf = (len: number, swing: number): number => 4 * len * Math.sin(swing) * 0.9;

// ----------------------------------------------------------------- shambler --

export function shamblerDead(): DeadBody {
  const k = new Kit();
  const bone = surf(SURFACE.bone, SURF_BONE);
  const boneD = surf(SURFACE.boneDark, SURF_BONE);
  const flesh = surf(SURFACE.flesh, SURF_HIDE);
  const rag = surf(SURFACE.shroud, SURF_CLOTH);
  const hipY = 0.86;
  const kneeY = 0.46;
  const hipX = 0.12;
  const shY = 1.42;
  const shX = 0.27;
  for (const s of [1, -1]) {
    const leg = s > 0 ? J_LEG_L : J_LEG_R;
    const shin = s > 0 ? J_SHIN_L : J_SHIN_R;
    const x = s * hipX;
    k.bone(flesh, [x, hipY, 0], [x, kneeY, 0.01], 0.078, 0.066, leg, 4, 0.8);
    k.bone(flesh, [x, kneeY, 0.01], [x, 0.07, -0.02], 0.064, 0.046, shin, 4, 0.78);
    k.tube(
      [
        [x, 0.05, -0.08, 0.045, 0.035],
        [x, 0.045, 0.08, 0.065, 0.035],
        [x * 1.2, 0.02, 0.26, 0.04, 0.016],
      ],
      4,
      boneD,
      shin,
    );
  }
  // Pelvis, and the grave-clothes left on it.
  k.tube(
    [
      [0, 0.78, 0, 0.12, 0.08],
      [0, 0.89, 0, 0.2, 0.11],
      [0, 0.97, 0, 0.13, 0.08],
    ],
    6,
    boneD,
    J_STILL,
  );
  k.rag(rag, [-0.19, 0.95, 0.11], [0.12, 0.95, 0.11], [-0.1, 0.36, 0.15], [0.1, 0.52, 0.15], 0, {
    w: 0.5,
    fold: 0.45,
  });
  k.rag(rag, [0.2, 0.95, -0.1], [-0.16, 0.95, -0.1], [0.16, 0.3, -0.14], [-0.06, 0.5, -0.14], 0, {
    w: 0.7,
    fold: 0.45,
  });
  // A bare spine for a waist, then the cage of ribs.
  k.tube(
    [
      [0, 0.93, -0.01, 0.045],
      [0, 1.02, -0.035, 0.036],
      [0, 1.1, -0.04, 0.045],
    ],
    4,
    bone,
    J_SPINE,
    { caps: 0 },
  );
  k.tube(
    [
      [0, 1.06, -0.02, 0.09, 0.075],
      [0, 1.14, -0.03, 0.2, 0.15],
      [0, 1.28, -0.04, 0.235, 0.175],
      [0, 1.39, -0.035, 0.215, 0.145],
      [0, 1.46, -0.02, 0.1, 0.08],
    ],
    8,
    bone,
    J_SPINE,
    { tag: TAG_RIBS, fade: [0.8, 1.05] },
  );
  // The knobs of the spine down its back: what the camera sees of a thing bent double.
  for (let i = 0; i < 4; i++) {
    const y = 1.13 + i * 0.09;
    k.spike(bone, [0, y, -0.17], [0, y + 0.06, -0.31], 0.045, J_SPINE);
  }
  // Shoulders: sharp, and wider than the ribs.
  k.tube(
    [
      [-shX - 0.03, shY - 0.02, -0.03, 0.07],
      [-0.1, shY + 0.025, -0.03, 0.042],
      [0.1, shY + 0.025, -0.03, 0.042],
      [shX + 0.03, shY - 0.02, -0.03, 0.07],
    ],
    4,
    bone,
    J_SPINE,
  );
  k.tube(
    [
      [0, 1.44, -0.02, 0.045],
      [0, 1.53, 0.02, 0.038],
      [0, 1.6, 0.05, 0.04],
    ],
    4,
    boneD,
    J_SPINE,
    { caps: 0 },
  );
  k.skull(bone, 0, 1.72, 0.1, 1.34, J_HEAD);
  // Half of them still wear the cowl they were buried in.
  k.tube(
    [
      [0, 1.55, 0.03, 0.15, 0.15],
      [0, 1.73, 0.04, 0.175, 0.2],
      [0, 1.88, 0.03, 0.125, 0.16],
      [0, 1.94, -0.05, 0.02, 0.03],
    ],
    6,
    rag,
    J_HEAD,
    { tag: TAG_A, fade: [0.7, 1.05] },
  );
  k.rag(
    rag,
    [0.17, 1.6, -0.1],
    [-0.17, 1.6, -0.1],
    [0.22, 1.14, -0.24],
    [-0.19, 1.24, -0.24],
    J_SPINE,
    {
      w: 0.35,
      tag: TAG_A,
      rows: 2,
    },
  );
  // Arms too long for the body, and hands that are mostly claw.
  for (const s of [1, -1]) {
    const arm = s > 0 ? J_ARM_L : J_ARM_R;
    const fore = s > 0 ? J_FORE_L : J_FORE_R;
    const x = s * (shX + 0.02);
    k.bone(flesh, [x, shY - 0.02, -0.03], [x, 1.04, -0.02], 0.066, 0.052, arm, 4, 0.8);
    k.bone(bone, [x, 1.04, -0.02], [x, 0.68, 0], 0.054, 0.042, fore, 4, 0.8);
    k.tube(
      [
        [x, 0.7, 0, 0.04, 0.026],
        [x, 0.6, 0.01, 0.075, 0.024],
        [x, 0.44, 0.04, 0.016, 0.01],
      ],
      4,
      bone,
      fore,
    );
    k.spike(bone, [x + 0.05, 0.6, 0.01], [x + 0.1, 0.4, 0.06], 0.022, fore);
    k.spike(bone, [x - 0.05, 0.6, 0.01], [x - 0.1, 0.4, 0.06], 0.022, fore);
  }
  // Some trail a length of shroud from one shoulder; the rest still have the stake in them.
  k.rag(
    rag,
    [0.32, 1.45, -0.12],
    [-0.04, 1.47, -0.14],
    [0.36, 0.5, -0.26],
    [0.0, 0.72, -0.3],
    J_SPINE,
    {
      cols: 2,
      rows: 3,
      w: 0.9,
      tag: TAG_B,
      fold: 0.45,
    },
  );
  k.tube(
    [
      [-0.08, 1.74, -0.46, 0.008],
      [-0.07, 1.66, -0.38, 0.032],
      [0.03, 1.2, 0.18, 0.028],
      [0.04, 1.14, 0.26, 0.005],
    ],
    4,
    lin(SURFACE.barkDark),
    J_SPINE,
    { caps: 0, tag: TAG_NOT_B },
  );
  k.nail(0.02, 0.2, 1.88, 0.5, 0.026);
  k.flame(0, 1.9, 0.08, 0.3, J_HEAD);
  const swing = 0.46;
  const l = legs(hipX, hipY, kneeY, swing, 0.4, 0.55);
  const joints: DeadJoint[] = [
    { pivot: [0, 0, 0] },
    {
      pivot: [0, 0.92, 0],
      base: 0.52,
      vary: 0.4,
      varyRoll: 0.22,
      swing: 0.07,
      freq: 2,
      roll: 0.11,
      idle: 0.05,
      flinch: -0.55,
      reach: 0.12,
    },
    {
      pivot: [0, 1.56, 0.02],
      parent: J_SPINE,
      base: -0.3,
      vary: 0.6,
      varyRoll: 0.7,
      idle: 0.14,
      roll: 0.16,
      phase: 0.9,
      flinch: -0.6,
      reach: -0.2,
    },
    {
      pivot: [shX, shY, -0.03],
      parent: J_SPINE,
      base: -0.85,
      vary: 1.5,
      varyRoll: 0.25,
      rollBase: 0.1,
      swing: 0.16,
      phase: PI,
      reach: -0.55,
      idle: 0.08,
      flinch: 0.5,
    },
    {
      pivot: [-shX, shY, -0.03],
      parent: J_SPINE,
      base: -0.4,
      vary: 1.0,
      varyRoll: 0.25,
      rollBase: -0.1,
      swing: 0.3,
      phase: 0,
      reach: -1.2,
      idle: 0.1,
      skew: 0.4,
      flinch: 0.5,
    },
    ...l.hips,
    { pivot: [0, 0, 0] },
    {
      pivot: [shX + 0.02, 1.04, -0.02],
      parent: J_ARM_L,
      base: -0.5,
      vary: 0.6,
      reach: -0.3,
      idle: 0.1,
    },
    {
      pivot: [-shX - 0.02, 1.04, -0.02],
      parent: J_ARM_R,
      base: -0.3,
      vary: 0.5,
      reach: -0.3,
      idle: 0.1,
    },
    ...l.knees,
  ];
  return {
    name: 'shambler',
    geometry: k.build(),
    joints,
    look: {
      glow: GLOW.deadEye,
      edge: GLOW.ash,
      height: KIND_HEIGHT[0],
      roughness: 1,
      ground: 0.35,
      rim: 0.2,
      armless: 0.14,
      cloth: [0.02, 0.22, 0.05, 0.1],
      bands: [0.86, 1.07, 1.45, 1.55],
      ribs: 15,
    },
    height: KIND_HEIGHT[0],
    stride: strideOf(0.8, swing),
    bob: 0.035,
  };
}

// ------------------------------------------------------------------- wraith --

export function wraithDead(): DeadBody {
  const k = new Kit();
  const bone = surf(SURFACE.bone, SURF_BONE);
  const pale = surf(SURFACE.wraithPale, SURF_CLOTH);
  const robe = surf(SURFACE.wraith, SURF_CLOTH);
  const robeD = surf(SURFACE.wraithDark, SURF_CLOTH);
  const shY = 1.86;
  const shX = 0.21;
  // The robe: narrow, hollow, torn to nothing below the knee, its tail hanging behind.
  k.tube(
    [
      [0, 0.12, -0.62, 0.03],
      [0, 0.45, -0.34, 0.15, 0.1],
      [0, 0.85, -0.14, 0.2, 0.14],
      [0, 1.3, -0.04, 0.17, 0.13],
      [0, 1.68, -0.01, 0.16, 0.12],
      [0, 1.9, 0, 0.25, 0.12],
      [0, 1.96, 0, 0.1, 0.08],
    ],
    8,
    robe,
    J_SPINE,
    { caps: 2, fade: [0.5, 1.15], cloth: [0.9, 0.6, 0.3, 0.08, 0, 0, 0] },
  );
  // The bare spine that hangs where its legs were.
  k.tube(
    [
      [0, 1.0, -0.04, 0.03],
      [0.02, 0.72, -0.1, 0.034],
      [-0.02, 0.45, -0.2, 0.028],
      [0.01, 0.2, -0.36, 0.01],
    ],
    4,
    bone,
    J_SPINE,
    { caps: 0, cloth: [0, 0.12, 0.3, 0.5], fade: [0.6, 1] },
  );
  // The hood: peaked, the point falling back, and nothing in it but two lights.
  k.tube(
    [
      [0, 1.88, 0.02, 0.15, 0.14],
      [0, 2.02, 0.05, 0.165, 0.19],
      [0, 2.16, 0.03, 0.12, 0.16],
      [0, 2.26, -0.07, 0.06, 0.08],
      [0, 2.3, -0.2, 0.012],
    ],
    7,
    pale,
    J_HEAD,
    { caps: 0, fade: [0.8, 1.12] },
  );
  k.tube(
    [
      [0, 2.0, 0.1, 0.1, 0.12],
      [0, 2.0, 0.19, 0.085, 0.105],
    ],
    6,
    lin(SURFACE.socket),
    J_HEAD,
    { caps: 2 },
  );
  for (const s of [1, -1]) {
    k.tube(
      [
        [s * 0.04, 2.02, 0.185, 0.02],
        [s * 0.04, 2.02, 0.2, 0.016],
      ],
      4,
      lin(SURFACE.socket),
      J_HEAD,
      { caps: 2, tipGlow: 2.6, glow: 0.6 },
    );
  }
  // Arms of bare bone, far too long, held out ahead; torn sleeves hang from them.
  for (const s of [1, -1]) {
    const arm = s > 0 ? J_ARM_L : J_ARM_R;
    const fore = s > 0 ? J_FORE_L : J_FORE_R;
    const x = s * (shX + 0.02);
    k.bone(robeD, [x, shY, 0], [x + s * 0.03, 1.42, 0], 0.06, 0.045, arm, 4, 0.9);
    k.bone(bone, [x + s * 0.03, 1.42, 0], [x + s * 0.02, 0.98, 0.02], 0.036, 0.03, fore);
    for (const f of [-1, 0, 1]) {
      k.spike(
        bone,
        [x + s * 0.02 + f * 0.022, 0.99, 0.02],
        [x + s * 0.02 + f * 0.07, 0.7, 0.07 - Math.abs(f) * 0.03],
        0.017,
        fore,
      );
    }
    k.rag(
      robe,
      [x - 0.05, shY - 0.04, -0.04],
      [x + 0.06, 1.44, -0.03],
      [x - 0.07, 1.25, -0.2],
      [x + 0.05, 0.95, -0.16],
      arm,
      { cols: 1, rows: 3, w: 0.8 },
    );
  }
  // Rags streaming from its back.
  k.rag(
    robeD,
    [-0.16, 1.82, -0.1],
    [-0.02, 1.84, -0.12],
    [-0.3, 0.75, -0.42],
    [-0.12, 0.95, -0.5],
    1,
    {
      cols: 1,
      rows: 4,
    },
  );
  k.rag(robeD, [0.17, 1.8, -0.1], [0.03, 1.84, -0.12], [0.26, 0.9, -0.46], [0.1, 0.62, -0.55], 1, {
    cols: 1,
    rows: 4,
  });
  k.nail(0, 0.06, 2.45, 0.9, 0.024);
  k.flame(0, 2.24, 0.02, 0.34, J_HEAD);
  const joints: DeadJoint[] = [
    { pivot: [0, 0, 0] },
    {
      pivot: [0, 1.1, 0],
      base: 0.16,
      vary: 0.2,
      varyRoll: 0.16,
      idle: 0.07,
      roll: 0.06,
      swing: 0.05,
      flinch: -0.5,
      reach: 0.15,
    },
    {
      pivot: [0, 1.9, 0],
      parent: J_SPINE,
      base: 0.12,
      vary: 0.3,
      varyRoll: 0.4,
      idle: 0.1,
      phase: 1.3,
      flinch: -0.5,
    },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -1.15,
      vary: 0.5,
      rollBase: 0.12,
      swing: 0.12,
      idle: 0.16,
      reach: -0.5,
      flinch: 0.6,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -1.3,
      vary: 0.5,
      rollBase: -0.12,
      swing: 0.12,
      phase: PI,
      idle: 0.16,
      reach: -0.4,
      flinch: 0.6,
    },
    { pivot: [0, 0, 0] },
    { pivot: [0, 0, 0] },
    { pivot: [0, 0, 0] },
    {
      pivot: [shX + 0.05, 1.42, 0],
      parent: J_ARM_L,
      base: -0.45,
      vary: 0.4,
      idle: 0.2,
      phase: 2,
      reach: -0.3,
    },
    {
      pivot: [-shX - 0.05, 1.42, 0],
      parent: J_ARM_R,
      base: -0.3,
      vary: 0.4,
      idle: 0.2,
      phase: 4,
      reach: -0.3,
    },
  ];
  return {
    name: 'wraith',
    geometry: k.build(),
    joints,
    look: {
      glow: GLOW.wraithRim,
      edge: GLOW.ash,
      height: KIND_HEIGHT[1],
      roughness: 1,
      rim: 0.32,
      flutter: 0.05,
      hem: 0.75,
      ground: 0.5,
      cap: 0.7,
      cloth: [0.05, 0.55, 0.07, 0.3],
      bands: [0.95, 1.25, 1.88, 1.9],
      ink: 0.2,
    },
    height: KIND_HEIGHT[1],
    stride: 2.4,
    bob: 0,
  };
}

// -------------------------------------------------------------------- brute --

export function bruteDead(): DeadBody {
  const k = new Kit();
  const bone = surf(SURFACE.bone, SURF_BONE);
  const flesh = surf(SURFACE.flesh, SURF_HIDE);
  const meat = surf(SURFACE.fleshDark, SURF_HIDE);
  const pale = surf(SURFACE.boneOld, SURF_HIDE);
  // The grave cross it carries is old weathered wood gone dark, not pale stone: a pale grey
  // cross over every Brute's shoulder was the late night's biggest white bar (w14b).
  const crossWood = surf(SURFACE.barkDark, SURF_STONE);
  const stoneD = surf(SURFACE.stoneDark, SURF_STONE);
  const ragD = surf(SURFACE.shroudDark, SURF_CLOTH);
  const hipY = 1.0;
  const kneeY = 0.52;
  const hipX = 0.27;
  for (const s of [1, -1]) {
    const leg = s > 0 ? J_LEG_L : J_LEG_R;
    const shin = s > 0 ? J_SHIN_L : J_SHIN_R;
    const x = s * hipX;
    k.bone(meat, [x, hipY, 0], [x * 1.15, kneeY, 0.03], 0.19, 0.15, leg, 6, 1.1);
    k.bone(meat, [x * 1.15, kneeY, 0.03], [x * 1.15, 0.1, -0.02], 0.15, 0.1, shin, 6, 1.05);
    k.tube(
      [
        [x * 1.15, 0.08, -0.14, 0.1, 0.07],
        [x * 1.15, 0.07, 0.1, 0.14, 0.07],
        [x * 1.2, 0.04, 0.34, 0.1, 0.035],
      ],
      6,
      flesh,
      shin,
    );
  }
  // The trunk: a sack of dead flesh, widest at the shoulders, humped behind the head.
  k.tube(
    [
      [0, 0.92, 0, 0.36, 0.27],
      [0, 1.2, 0.1, 0.52, 0.44],
      [0, 1.52, 0.07, 0.56, 0.43],
      [0, 1.85, -0.03, 0.66, 0.4],
      [0, 2.1, -0.16, 0.52, 0.36],
      [0, 2.26, -0.26, 0.26, 0.2],
    ],
    10,
    meat,
    J_SPINE,
    { fade: [0.7, 1.15] },
  );
  // The hump behind the head stays dark, so the pale chest and head stand off it.
  k.tube(
    [
      [0, 1.55, -0.3, 0.42, 0.2],
      [0, 1.95, -0.36, 0.5, 0.26],
      [0, 2.24, -0.3, 0.28, 0.17],
    ],
    7,
    meat,
    J_SPINE,
    { fade: [0.8, 1.1] },
  );
  // The belly, paler, split and stitched.
  k.tube(
    [
      [0, 1.02, 0.2, 0.3, 0.2],
      [0, 1.3, 0.3, 0.38, 0.26],
      [0, 1.58, 0.24, 0.3, 0.2],
    ],
    8,
    pale,
    J_SPINE,
    { fade: [0.8, 1.1] },
  );
  k.tube(
    [
      [0.02, 1.1, 0.47, 0.022, 0.02],
      [-0.03, 1.32, 0.565, 0.028, 0.02],
      [0.02, 1.54, 0.45, 0.02, 0.02],
    ],
    4,
    lin(SURFACE.socket),
    J_SPINE,
  );
  for (const s of [1, -1]) {
    k.tube(
      [
        [s * 0.66, 1.7, -0.04, 0.18, 0.22],
        [s * 0.72, 1.95, -0.06, 0.31, 0.32],
        [s * 0.68, 2.2, -0.08, 0.16, 0.19],
      ],
      7,
      pale,
      J_SPINE,
      { fade: [0.85, 1.25] },
    );
  }
  for (let i = 0; i < 5; i++) {
    const y = 1.5 + i * 0.17;
    const z = -0.38 - 0.06 * Math.sin((i / 4) * PI) + (i === 4 ? 0.1 : 0);
    k.spike(bone, [0, y, z], [0, y + 0.14, z - 0.3], 0.085, J_SPINE, 4);
  }
  // Roped: a pale cord round the gut and one across the chest, so the bulk has a shape.
  k.tube(
    [
      [0, 1.2, 0.1, 0.545, 0.47],
      [0, 1.27, 0.1, 0.56, 0.48],
    ],
    10,
    lin(SURFACE.boneOld),
    J_SPINE,
    { caps: 0 },
  );
  k.tube(
    [
      [-0.62, 2.08, -0.1, 0.05, 0.36],
      [0, 1.7, 0.02, 0.05, 0.47],
      [0.5, 1.36, 0.08, 0.05, 0.46],
    ],
    6,
    lin(SURFACE.boneOld),
    J_SPINE,
    { caps: 0 },
  );
  // A heavy skull thrust forward between the shoulders, with an underbite and two tusks.
  k.skull(bone, 0, 2.12, 0.4, 1.9, J_HEAD, 2.2);
  for (const s of [1, -1]) {
    k.spike(bone, [s * 0.1, 1.8, 0.56], [s * 0.15, 2.04, 0.66], 0.04, J_HEAD, 4);
  }
  k.tube(
    [
      [0, 2.2, 0.5, 0.2, 0.05],
      [0, 2.24, 0.58, 0.17, 0.04],
    ],
    4,
    bone,
    J_HEAD,
  );
  // Left arm: hangs to the knee, the forearm thicker than the thigh.
  k.bone(flesh, [0.7, 1.92, -0.06], [0.84, 1.4, 0], 0.17, 0.14, J_ARM_L, 6, 1.1);
  k.bone(flesh, [0.84, 1.4, 0], [0.86, 0.86, 0.06], 0.14, 0.17, J_FORE_L, 6, 1.25);
  k.tube(
    [
      [0.86, 0.9, 0.06, 0.13],
      [0.86, 0.72, 0.08, 0.2, 0.17],
      [0.86, 0.55, 0.1, 0.13, 0.11],
    ],
    6,
    pale,
    J_FORE_L,
  );
  // Right arm: bent up, its fist on the foot of a wooden grave cross that rides the shoulder.
  k.bone(flesh, [-0.7, 1.92, -0.06], [-0.82, 1.5, 0.22], 0.17, 0.14, J_ARM_R, 6, 1.1);
  k.bone(flesh, [-0.82, 1.5, 0.22], [-0.68, 1.9, 0.5], 0.14, 0.16, J_FORE_R, 6, 1.2);
  k.tube(
    [
      [-0.68, 1.82, 0.44, 0.12],
      [-0.68, 1.95, 0.53, 0.19, 0.17],
      [-0.68, 2.06, 0.6, 0.12],
    ],
    6,
    pale,
    J_FORE_R,
  );
  {
    // The cross: foot in the fist, head high behind the shoulder.
    const a: V3 = [-0.68, 1.8, 0.78];
    const b: V3 = [-0.64, 2.5, -0.72];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const pitch = -Math.atan2(a[2] - b[2], b[1] - a[1]);
    const mid = (t: number): V3 => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    k.prim(
      box({ size: [0.17, len, 0.13] }),
      crossWood,
      limb(a[0], a[1], a[2], b[0], b[1], b[2]),
      J_FORE_R,
    );
    const c = mid(0.72);
    k.prim(box({ size: [0.78, 0.17, 0.13] }), crossWood, trs(c[0], c[1], c[2], pitch), J_FORE_R);
    // The clod of earth it came up with.
    const f = mid(0.03);
    k.tube(
      [
        [f[0], f[1] - 0.16, f[2] + 0.1, 0.06],
        [f[0], f[1], f[2], 0.2, 0.17],
        [f[0], f[1] + 0.14, f[2] - 0.1, 0.1],
      ],
      5,
      stoneD,
      J_FORE_R,
    );
  }
  // Half of them have a slab of headstone roped to the back.
  k.prim(
    box({ size: [0.62, 0.8, 0.12] }),
    stoneD,
    trs(0.08, 1.62, -0.5, 0.2, 0, 0.12),
    J_SPINE,
    0,
    TAG_B,
  );
  k.rag(ragD, [-0.3, 1.0, 0.3], [0.28, 1.0, 0.3], [-0.22, 0.4, 0.34], [0.2, 0.5, 0.34], 0, {
    w: 0.5,
  });
  k.rag(ragD, [0.32, 1.0, -0.26], [-0.3, 1.0, -0.26], [0.26, 0.36, -0.3], [-0.2, 0.5, -0.3], 0, {
    w: 0.6,
  });
  k.nail(0.05, 0.3, 2.66, 0.6, 0.036);
  k.flame(0, 2.38, 0.36, 0.42, J_HEAD);
  const swing = 0.4;
  const l = legs(hipX, hipY, kneeY, swing, 0.3, 0.3);
  const joints: DeadJoint[] = [
    { pivot: [0, 0, 0] },
    {
      pivot: [0, 1.0, 0],
      base: 0.3,
      vary: 0.16,
      varyRoll: 0.1,
      swing: 0.05,
      freq: 2,
      roll: 0.09,
      idle: 0.03,
      flinch: -0.2,
    },
    {
      pivot: [0, 1.95, 0.28],
      parent: J_SPINE,
      base: -0.1,
      vary: 0.3,
      varyRoll: 0.4,
      idle: 0.1,
      roll: 0.08,
      flinch: -0.4,
    },
    {
      pivot: [0.7, 1.92, -0.06],
      parent: J_SPINE,
      base: -0.25,
      vary: 0.3,
      rollBase: 0.12,
      swing: 0.4,
      phase: PI,
      reach: -0.9,
      idle: 0.05,
      skew: 0.3,
    },
    {
      pivot: [-0.7, 1.92, -0.06],
      parent: J_SPINE,
      base: -0.1,
      swing: 0.06,
      reach: -0.5,
      idle: 0.03,
    },
    ...l.hips,
    { pivot: [0, 0, 0] },
    { pivot: [0.84, 1.4, 0], parent: J_ARM_L, base: -0.3, vary: 0.2, reach: -0.5, idle: 0.06 },
    {
      pivot: [-0.82, 1.5, 0.22],
      parent: J_ARM_R,
      base: 0,
      reach: 1.5,
      idle: 0.03,
      swing: 0.05,
      freq: 2,
    },
    ...l.knees,
  ];
  return {
    name: 'brute',
    geometry: k.build(),
    joints,
    look: {
      glow: GLOW.deadEye,
      edge: GLOW.ash,
      height: KIND_HEIGHT[2],
      roughness: 0.95,
      ground: 0.32,
      rim: 0.3,
      cloth: [0.02, 0.15, 0.04, 0.05],
      bands: [1.0, 1.4, 2.05, 2.3],
    },
    height: KIND_HEIGHT[2],
    stride: strideOf(0.95, swing),
    bob: 0.05,
  };
}

// -------------------------------------------------------------- grave knight --

export function graveKnightDead(): DeadBody {
  const k = new Kit();
  const bone = surf(SURFACE.bone, SURF_BONE);
  const plate = surf(SURFACE.plate, SURF_PLATE);
  const edge = surf(SURFACE.plateEdge, SURF_PLATE);
  const cloth = surf(SURFACE.cloth, SURF_CLOTH);
  const tab = surf(SURFACE.boneOld, SURF_CLOTH);
  const hipY = 1.55;
  const kneeY = 0.82;
  const hipX = 0.2;
  const shY = 2.4;
  for (const s of [1, -1]) {
    const leg = s > 0 ? J_LEG_L : J_LEG_R;
    const shin = s > 0 ? J_SHIN_L : J_SHIN_R;
    const x = s * hipX;
    k.bone(plate, [x, hipY, 0], [x * 1.05, kneeY, 0.02], 0.15, 0.11, leg, 6, 1);
    k.spike(edge, [x * 1.05, kneeY + 0.02, 0.08], [x * 1.05, kneeY + 0.2, 0.26], 0.09, shin, 4);
    k.tube(
      [
        [x * 1.05, kneeY + 0.06, 0.02, 0.135],
        [x * 1.05, kneeY - 0.2, 0, 0.1],
        [x * 1.05, 0.12, -0.01, 0.105],
      ],
      6,
      edge,
      shin,
      { fade: [1.1, 0.7] },
    );
    k.tube(
      [
        [x * 1.05, 0.09, -0.13, 0.09, 0.07],
        [x * 1.05, 0.08, 0.1, 0.115, 0.075],
        [x * 1.05, 0.04, 0.36, 0.05, 0.03],
      ],
      6,
      plate,
      shin,
    );
  }
  // Tassets, a narrow waist, and a breastplate that swells to the shoulders.
  k.tube(
    [
      [0, 1.78, 0, 0.23, 0.18],
      [0, 1.55, 0, 0.33, 0.25],
      [0, 1.3, 0, 0.37, 0.28],
    ],
    8,
    plate,
    J_STILL,
    { caps: 0, fade: [1.2, 0.8] },
  );
  k.tube(
    [
      [0, 1.66, 0, 0.21, 0.16],
      [0, 1.88, 0.01, 0.24, 0.19],
      [0, 2.16, 0.05, 0.38, 0.28],
      [0, 2.38, 0, 0.36, 0.21],
      [0, 2.5, 0, 0.13, 0.12],
    ],
    8,
    edge,
    J_SPINE,
    { fade: [0.7, 1.15] },
  );
  // A pale tabard: the mark of the great dead, seen across the yard.
  k.rag(
    tab,
    [-0.15, 2.3, 0.27],
    [0.15, 2.3, 0.27],
    [-0.17, 1.72, 0.3],
    [0.17, 1.72, 0.3],
    J_SPINE,
    {
      w: 0.05,
      rows: 2,
      fold: 0.12,
    },
  );
  k.rag(tab, [-0.17, 1.72, 0.3], [0.17, 1.72, 0.3], [-0.15, 0.95, 0.34], [0.13, 1.08, 0.34], 0, {
    w: 0.5,
    fold: 0.2,
  });
  for (const s of [1, -1]) {
    // Pauldrons in two lames, with a spike.
    k.tube(
      [
        [s * 0.5, shY - 0.2, 0, 0.15, 0.17],
        [s * 0.5, shY - 0.02, 0, 0.26, 0.26],
        [s * 0.46, shY + 0.13, 0, 0.2, 0.2],
        [s * 0.44, shY + 0.2, 0, 0.06],
      ],
      5,
      plate,
      J_SPINE,
      { fade: [0.8, 1.5] },
    );
    k.spike(edge, [s * 0.56, shY + 0.1, 0], [s * 0.84, shY + 0.36, -0.04], 0.07, J_SPINE, 4);
  }
  // The helm: tall and narrow, a lit slit, and horns swept up and back.
  k.tube(
    [
      [0, 2.46, 0.01, 0.13, 0.14],
      [0, 2.56, 0.03, 0.165, 0.19],
      [0, 2.7, 0.02, 0.17, 0.2],
      [0, 2.8, 0, 0.13, 0.16],
      [0, 2.86, -0.02, 0.05, 0.07],
    ],
    8,
    edge,
    J_HEAD,
    { fade: [0.8, 1.3] },
  );
  k.tube(
    [
      [-0.11, 2.66, 0.19, 0.03, 0.016],
      [0.11, 2.66, 0.19, 0.03, 0.016],
    ],
    4,
    lin(SURFACE.socket),
    J_HEAD,
    { glow: 2.6 },
  );
  for (const s of [1, -1]) {
    k.tube(
      [
        [s * 0.15, 2.72, 0, 0.055],
        [s * 0.3, 2.82, -0.02, 0.05],
        [s * 0.37, 2.96, -0.08, 0.034],
        [s * 0.33, 3.1, -0.18, 0.006],
      ],
      4,
      bone,
      J_HEAD,
      { caps: 0, fade: [0.7, 1.1] },
    );
  }
  // Left arm: hangs, a spiked gauntlet.
  k.bone(plate, [0.5, shY - 0.06, 0], [0.56, 1.95, 0], 0.11, 0.09, J_ARM_L, 6, 1);
  k.tube(
    [
      [0.56, 1.98, 0, 0.125],
      [0.56, 1.75, 0.01, 0.09],
      [0.56, 1.5, 0.03, 0.08],
    ],
    6,
    edge,
    J_FORE_L,
  );
  k.tube(
    [
      [0.56, 1.52, 0.03, 0.07],
      [0.56, 1.4, 0.04, 0.11, 0.09],
      [0.56, 1.28, 0.05, 0.06],
    ],
    6,
    plate,
    J_FORE_L,
  );
  // Right arm: bent, the greatsword over the shoulder.
  k.bone(plate, [-0.5, shY - 0.06, 0], [-0.58, 1.98, 0.16], 0.11, 0.09, J_ARM_R, 6, 1);
  k.tube(
    [
      [-0.58, 1.98, 0.16, 0.085],
      [-0.54, 2.1, 0.34, 0.095],
      [-0.5, 2.2, 0.5, 0.125],
    ],
    6,
    edge,
    J_FORE_R,
  );
  {
    const h: V3 = [-0.5, 2.22, 0.52];
    const dy = 0.47;
    const dz = -0.883;
    const at = (t: number, r: number, rz = r): Ring => [h[0], h[1] + dy * t, h[2] + dz * t, r, rz];
    k.tube([at(-0.3, 0.05), at(-0.24, 0.028), at(0.14, 0.028)], 4, cloth, J_FORE_R);
    k.tube(
      [
        [h[0] - 0.24, h[1] + dy * 0.16, h[2] + dz * 0.16, 0.035, 0.04],
        [h[0] + 0.24, h[1] + dy * 0.16, h[2] + dz * 0.16, 0.035, 0.04],
      ],
      4,
      edge,
      J_FORE_R,
    );
    k.tube(
      [at(0.18, 0.1, 0.022), at(1.7, 0.08, 0.018), at(2.05, 0.008, 0.006)],
      4,
      lin(SURFACE.steelDark),
      J_FORE_R,
      {
        fade: [0.6, 0.9],
      },
    );
    // The line of grave-light down the blade.
    k.tube([at(0.26, 0.022, 0.03), at(1.75, 0.014, 0.026)], 4, lin(SURFACE.socket), J_FORE_R, {
      glow: 1.7,
    });
  }
  // The cape, torn, from both shoulders to the calf.
  k.rag(
    lin(SURFACE.shroudDark),
    [0.4, shY + 0.02, -0.16],
    [-0.4, shY + 0.02, -0.16],
    [0.5, 0.55, -0.4],
    [-0.46, 0.4, -0.4],
    J_SPINE,
    {
      cols: 4,
      rows: 6,
      w: 1,
      fold: 0.35,
    },
  );
  k.nail(0, 0.34, 3.26, 0.9, 0.04);
  k.flame(0, 2.86, 0, 0.46, J_HEAD);
  const swing = 0.38;
  const l = legs(hipX, hipY, kneeY, swing, 0.08);
  const joints: DeadJoint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, 1.6, 0], base: 0.06, swing: 0.03, freq: 2, roll: 0.04, idle: 0.02, flinch: -0.12 },
    { pivot: [0, 2.48, 0], parent: J_SPINE, base: 0.08, idle: 0.06, roll: 0.03, flinch: -0.2 },
    {
      pivot: [0.5, shY - 0.04, 0],
      parent: J_SPINE,
      base: -0.1,
      rollBase: 0.1,
      swing: 0.3,
      phase: PI,
      reach: -0.4,
      idle: 0.04,
    },
    {
      pivot: [-0.5, shY - 0.04, 0],
      parent: J_SPINE,
      base: 0,
      swing: 0.04,
      reach: -0.7,
      idle: 0.02,
    },
    ...l.hips,
    { pivot: [0, 0, 0] },
    { pivot: [0.56, 1.95, 0], parent: J_ARM_L, base: -0.25, reach: -0.3, idle: 0.05 },
    {
      pivot: [-0.58, 1.98, 0.16],
      parent: J_ARM_R,
      base: 0,
      reach: 1.25,
      idle: 0.02,
      swing: 0.03,
      freq: 2,
    },
    ...l.knees,
  ];
  return {
    name: 'grave-knight',
    geometry: k.build(),
    joints,
    look: {
      glow: GLOW.graveLight,
      edge: GLOW.ash,
      edgeWidth: 0.1,
      height: KIND_HEIGHT[3],
      roughness: 0.55,
      metallic: 0.5,
      rim: 0.42,
      ground: 0.3,
      cap: 0.7,
      cloth: [0.1, 0.5, 0.07, 0.25],
      bands: [1.5, 1.66, 2.45, 2.5],
      ink: 0.15,
    },
    height: KIND_HEIGHT[3],
    stride: strideOf(1.5, swing),
    bob: 0.03,
  };
}

// --------------------------------------------------------------- bell-eater --

export function bellEaterDead(): DeadBody {
  const k = new Kit();
  const bone = surf(SURFACE.bone, SURF_BONE);
  const boneO = surf(SURFACE.boneOld, SURF_BONE);
  const boneD = surf(SURFACE.boneDark, SURF_BONE);
  const hide = surf(SURFACE.cloth, SURF_HIDE);
  const ragD = surf(SURFACE.shroudDark, SURF_CLOTH);
  const bronze = surf(SURFACE.bronze, SURF_BRONZE);
  const hipY = 1.75;
  const kneeY = 0.92;
  const hipX = 0.52;
  for (const s of [1, -1]) {
    const leg = s > 0 ? J_LEG_L : J_LEG_R;
    const shin = s > 0 ? J_SHIN_L : J_SHIN_R;
    const x = s * hipX;
    k.bone(boneD, [x, hipY, 0], [x * 1.15, kneeY, 0.05], 0.2, 0.17, leg, 6);
    k.bone(boneD, [x * 1.15, kneeY, 0.05], [x * 1.15, 0.14, -0.03], 0.16, 0.12, shin, 6);
    k.tube(
      [
        [x * 1.15, 0.12, -0.2, 0.12, 0.09],
        [x * 1.15, 0.1, 0.15, 0.2, 0.1],
        [x * 1.2, 0.06, 0.55, 0.14, 0.04],
      ],
      6,
      boneO,
      shin,
    );
    for (const f of [-1, 0, 1])
      k.spike(
        bone,
        [x * 1.2 + f * 0.1, 0.08, 0.5],
        [x * 1.2 + f * 0.18, 0.02, 0.86],
        0.05,
        shin,
        4,
      );
  }
  k.tube(
    [
      [0, 1.56, 0, 0.42, 0.3],
      [0, 1.8, 0, 0.68, 0.38],
      [0, 1.98, -0.03, 0.4, 0.3],
    ],
    8,
    boneD,
    J_STILL,
  );
  // The spine: a thick column, bowed.
  const spineZ = (y: number): number => -0.12 - 0.3 * Math.sin(((y - 1.9) / 1.9) * PI);
  {
    const ring: Ring[] = [];
    for (let i = 0; i <= 5; i++) {
      const y = 1.9 + i * 0.36;
      ring.push([0, y, spineZ(y), 0.15 - i * 0.008]);
    }
    k.tube(ring, 6, boneO, J_SPINE, { caps: 0 });
  }
  // The cage: five pairs of ribs wide enough to hang a bell in, open at the front.
  for (let i = 0; i < 5; i++) {
    const y0 = 2.5 + i * 0.26;
    const R = [0.98, 1.1, 1.12, 1.0, 0.8][i];
    for (const s of [1, -1]) {
      const ring: Ring[] = [];
      for (let q = 0; q <= 4; q++) {
        const a = q / 4;
        const phi = 0.12 + a * 2.5;
        ring.push([
          s * R * Math.sin(phi),
          y0 - 0.42 * a * a,
          0.3 - R * 0.82 * Math.cos(phi),
          0.075 - 0.05 * a,
          0.06 - 0.04 * a,
        ]);
      }
      k.tube(ring, 4, bone, J_SPINE, { caps: 2, fade: [0.75, 1.12] });
    }
  }
  // The back: a hump of black hide over the cage, with a ridge of spines.
  k.tube(
    [
      [0, 2.2, -0.4, 0.5, 0.26],
      [0, 2.8, -0.62, 0.95, 0.42],
      [0, 3.4, -0.6, 0.98, 0.45],
      [0, 3.8, -0.34, 0.55, 0.34],
    ],
    9,
    hide,
    J_SPINE,
    { fade: [0.8, 1.6] },
  );
  for (let i = 0; i < 6; i++) {
    const y = 2.45 + i * 0.27;
    const z = -0.82 - 0.2 * Math.sin((i / 5) * PI);
    k.spike(boneO, [0, y, z], [0, y + 0.26, z - 0.5], 0.11, J_SPINE, 4);
  }
  for (const s of [1, -1]) {
    k.tube(
      [
        [s * 1.0, 3.3, -0.16, 0.22, 0.26],
        [s * 1.1, 3.58, -0.16, 0.36, 0.38],
        [s * 1.02, 3.82, -0.16, 0.18, 0.22],
      ],
      7,
      boneO,
      J_SPINE,
      { fade: [0.8, 1.15] },
    );
    // Arms it walks on.
    const arm = s > 0 ? J_ARM_L : J_ARM_R;
    const fore = s > 0 ? J_FORE_L : J_FORE_R;
    k.bone(boneD, [s * 1.14, 3.52, -0.16], [s * 1.34, 2.3, 0], 0.2, 0.16, arm, 6);
    k.bone(boneO, [s * 1.34, 2.3, 0], [s * 1.34, 0.98, 0.1], 0.16, 0.18, fore, 6, 0.8);
    k.tube(
      [
        [s * 1.34, 1.0, 0.1, 0.15, 0.1],
        [s * 1.34, 0.76, 0.14, 0.26, 0.1],
        [s * 1.34, 0.58, 0.2, 0.2, 0.08],
      ],
      6,
      boneO,
      fore,
    );
    for (const f of [-1.5, -0.5, 0.5, 1.5]) {
      const fx = s * 1.34 + f * 0.11;
      k.tube(
        [
          [fx, 0.62, 0.2, 0.055],
          [fx + f * 0.05, 0.36, 0.34, 0.045],
          [fx + f * 0.07, 0.08, 0.3, 0.008],
        ],
        4,
        bone,
        fore,
        { caps: 0 },
      );
    }
    // Grave-cloth hanging from the arms.
    k.rag(
      ragD,
      [s * 1.1, 3.4, -0.3],
      [s * 1.34, 2.4, -0.14],
      [s * 1.0, 1.9, -0.6],
      [s * 1.4, 1.1, -0.4],
      arm,
      {
        cols: 2,
        rows: 4,
        w: 0.8,
      },
    );
  }
  k.rag(ragD, [0.6, 2.4, -0.7], [-0.6, 2.4, -0.7], [0.7, 0.5, -1.0], [-0.5, 0.8, -1.0], J_SPINE, {
    cols: 3,
    rows: 5,
    w: 0.9,
  });
  // Neck and skull, thrust forward under the hump, and the antlers.
  k.tube(
    [
      [0, 3.6, -0.22, 0.2],
      [0, 3.82, 0.02, 0.17],
      [0, 3.98, 0.24, 0.17],
    ],
    6,
    boneD,
    J_SPINE,
    { caps: 0 },
  );
  k.skull(bone, 0, 4.12, 0.42, 2.7, J_HEAD, 2.4);
  for (const s of [1, -1]) {
    k.tube(
      [
        [s * 0.22, 4.38, 0.34, 0.09],
        [s * 0.55, 4.58, 0.26, 0.075],
        [s * 0.85, 4.8, 0.08, 0.055],
        [s * 0.92, 5.05, -0.16, 0.01],
      ],
      4,
      boneO,
      J_HEAD,
      { caps: 0, fade: [0.7, 1.15] },
    );
    k.spike(boneO, [s * 0.55, 4.58, 0.26], [s * 0.5, 4.92, 0.44], 0.06, J_HEAD, 4);
    k.spike(boneO, [s * 0.85, 4.8, 0.08], [s * 1.14, 4.96, 0.2], 0.045, J_HEAD, 4);
  }
  // The bell: hung from the spine inside the cage, its mouth lit from within.
  k.tube(
    [
      [0, 3.42, 0.1, 0.035],
      [0, 3.3, 0.24, 0.035],
    ],
    4,
    lin(SURFACE.iron),
    J_EXTRA,
    { caps: 0 },
  );
  k.tube(
    [
      [0, 3.32, 0.24, 0.1],
      [0, 3.24, 0.24, 0.24],
      [0, 3.0, 0.24, 0.36],
      [0, 2.72, 0.24, 0.42],
      [0, 2.56, 0.24, 0.6],
      [0, 2.52, 0.24, 0.52],
      [0, 2.8, 0.24, 0.3],
    ],
    10,
    bronze,
    J_EXTRA,
    { caps: 3, glow: [0, 0, 0, 0.05, 0.25, 1.2, 2.2], fade: [0.8, 1.2] },
  );
  k.tube(
    [
      [0, 2.9, 0.24, 0.04],
      [0, 2.5, 0.24, 0.05],
      [0, 2.38, 0.24, 0.13],
      [0, 2.28, 0.24, 0.05],
    ],
    5,
    lin(SURFACE.iron),
    J_EXTRA,
    { glow: [0, 0.2, 11.5, 11.5] },
  );
  k.nail(0, 0.9, 4.72, 1.2, 0.06);
  k.flame(0, 4.5, 0.36, 0.7, J_HEAD);
  const swing = 0.36;
  const l = legs(hipX, hipY, kneeY, swing, 0.45, 0.3);
  const body = (rage: boolean): DeadJoint[] => [
    { pivot: [0, 0, 0] },
    {
      pivot: [0, 1.9, 0],
      base: rage ? 0.3 : 0.62,
      swing: rage ? 0.1 : 0.05,
      freq: 2,
      roll: rage ? 0.12 : 0.06,
      idle: 0.03,
      flinch: -0.08,
    },
    {
      pivot: [0, 3.92, 0.16],
      parent: J_SPINE,
      base: rage ? -0.7 : -0.4,
      idle: 0.1,
      roll: rage ? 0.2 : 0.08,
      phase: 0.8,
      flinch: -0.2,
    },
    {
      pivot: [1.14, 3.52, -0.16],
      parent: J_SPINE,
      base: rage ? -1.5 : -0.72,
      rollBase: rage ? 0.5 : 0.08,
      swing: rage ? 0.5 : 0.34,
      phase: PI,
      reach: -0.8,
      idle: 0.04,
      skew: 0.3,
    },
    {
      pivot: [-1.14, 3.52, -0.16],
      parent: J_SPINE,
      base: rage ? -1.5 : -0.72,
      rollBase: rage ? -0.5 : -0.08,
      swing: rage ? 0.5 : 0.34,
      phase: 0,
      reach: -0.8,
      idle: 0.04,
      skew: 0.3,
    },
    ...l.hips,
    {
      pivot: [0, 3.42, 0.1],
      parent: J_SPINE,
      base: rage ? -0.3 : -0.62,
      swing: rage ? 0.5 : 0.2,
      idle: rage ? 0.4 : 0.1,
      roll: 0.1,
    },
    { pivot: [1.34, 2.3, 0], parent: J_ARM_L, base: rage ? -0.9 : -0.12, reach: -0.4, idle: 0.04 },
    { pivot: [-1.34, 2.3, 0], parent: J_ARM_R, base: rage ? -0.9 : -0.12, reach: -0.4, idle: 0.04 },
    ...l.knees,
  ];
  return {
    name: 'bell-eater',
    geometry: k.build(),
    joints: body(false),
    chargedJoints: body(true),
    look: {
      glow: GLOW.graveLight,
      edge: GLOW.ash,
      edgeWidth: 0.12,
      height: KIND_HEIGHT[4],
      roughness: 0.9,
      rim: 0.3,
      ground: 0.35,
      cap: 0.7,
      chargeGlow: 3,
      cloth: [0.1, 0.4, 0.1, 0.2],
      bands: [1.75, 2.3, 3.8, 3.9],
      ink: 0.25,
    },
    height: KIND_HEIGHT[4],
    stride: strideOf(1.6, swing),
    bob: 0.06,
  };
}

/** The five dead, in `ENEMY_KINDS` order. */
export function deadKinds(): DeadBody[] {
  return [shamblerDead(), wraithDead(), bruteDead(), graveKnightDead(), bellEaterDead()];
}
