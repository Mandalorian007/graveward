/**
 * C17: the yard's fixed layout, shared by rules (collision) and art (drawing). PM-owned; propose
 * changes. Metres, world XZ, the hero starts at the origin.
 *
 * The yard is not a circle. It is seven round districts that overlap where one opens into the
 * next: the chapel court in the middle and six round it. A point is inside the yard when it is
 * inside any district (`yardDepth`), and `clampToYard` is the fence.
 *
 * The layout is written in map coordinates, as the game camera sees it: `e` runs to screen right
 * and `n` to screen up. `mapToWorld` turns them into world XZ (the camera's yaw is 45 degrees).
 */

import { onScreen } from './view';

const S = Math.SQRT1_2;

/** Map (screen right, screen up) to world x. */
export function mapX(e: number, n: number): number {
  return (e + n) * S;
}
/** Map (screen right, screen up) to world z. */
export function mapZ(e: number, n: number): number {
  return (e - n) * S;
}
/** World to map: metres to screen right. */
export function mapE(x: number, z: number): number {
  return (x + z) * S;
}
/** World to map: metres up the screen. */
export function mapN(x: number, z: number): number {
  return (x - z) * S;
}

export type DistrictId = 'court' | 'gate' | 'vaults' | 'rows' | 'wood' | 'mere' | 'field';

export interface YardDistrict {
  id: DistrictId;
  /** Plain name, for a map or a pointer. */
  name: string;
  /** Centre, map coordinates. */
  e: number;
  n: number;
  /** Centre, world. */
  x: number;
  z: number;
  r: number;
}

function district(id: DistrictId, name: string, e: number, n: number, r: number): YardDistrict {
  return { id, name, e, n, x: mapX(e, n), z: mapZ(e, n), r };
}

/**
 * The districts. The court is first: the hero starts in it. Neighbours overlap by a few metres,
 * so the way from one to the next is a gap 13 to 46 m wide; the court and the vaults do not
 * touch (the way there is through the gate yard or the old rows).
 */
export const YARD_DISTRICTS: readonly YardDistrict[] = [
  district('court', 'Chapel court', 0, 0, 36),
  district('gate', 'Gate yard', 0, 70, 38),
  district('vaults', 'The vaults', 66, 40, 36),
  district('rows', 'Old rows', 70, -30, 42),
  district('wood', 'Yew wood', 2, -70, 38),
  district('mere', 'The mere', -66, -34, 40),
  district('field', 'Bell field', -68, 36, 44),
];

/** The court's radius: the ground round the hero's start. */
export const YARD_HOME_RADIUS = YARD_DISTRICTS[0]!.r;

/**
 * The farthest the yard reaches from the origin, in metres: a circle that holds all of it. Not
 * the fence (that is `yardDepth` / `clampToYard`); use it to size grids, ground and cameras.
 */
export const ARENA_RADIUS = Math.ceil(
  Math.max(...YARD_DISTRICTS.map((d) => Math.hypot(d.x, d.z) + d.r)),
);

/**
 * The corners of the fence: where two districts' rails cross on the yard's edge (not inside a
 * third district), as flat world [x, z, x, z, ...]. A corner stands into the ground like a post,
 * so a way between two districts is as wide as the corners are apart, not as their overlap.
 */
const CORNERS: readonly number[] = (() => {
  const out: number[] = [];
  const n = YARD_DISTRICTS.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = YARD_DISTRICTS[i]!;
      const b = YARD_DISTRICTS[j]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= a.r + b.r || d <= Math.abs(a.r - b.r)) continue;
      const along = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
      const half = Math.sqrt(a.r * a.r - along * along);
      for (const side of [1, -1]) {
        const x = a.x + (dx * along - dz * half * side) / d;
        const z = a.z + (dz * along + dx * half * side) / d;
        let inside = false;
        for (let k = 0; k < n && !inside; k++) {
          if (k === i || k === j) continue;
          const c = YARD_DISTRICTS[k]!;
          inside = Math.hypot(x - c.x, z - c.z) < c.r - 1e-6;
        }
        if (!inside) out.push(x, z);
      }
    }
  }
  return out;
})();

/** Whether a point on district k's rail is covered by another district (so not fence). */
function covered(k: number, x: number, z: number): boolean {
  for (let j = 0; j < YARD_DISTRICTS.length; j++) {
    if (j === k) continue;
    const c = YARD_DISTRICTS[j]!;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < c.r * c.r - 1e-6) return true;
  }
  return false;
}

/** The deepest any one district holds a point (exact outside the yard and away from its corners). */
function discDepth(x: number, z: number): number {
  let best = -Infinity;
  for (let k = 0; k < YARD_DISTRICTS.length; k++) {
    const d = YARD_DISTRICTS[k]!;
    const dx = x - d.x;
    const dz = z - d.z;
    const depth = d.r - Math.sqrt(dx * dx + dz * dz);
    if (depth > best) best = depth;
  }
  return best;
}

/** Scratch for the nearest piece of fence (no allocation per call). */
const near = { d: 0, k: -1, cx: 0, cz: 0 };

/**
 * The nearest piece of fence to a point inside the yard: a stretch of some district's rail
 * (`k` its index) or a corner (`k` -1, at cx, cz), and how far it is (`d`).
 */
function nearestFence(x: number, z: number): void {
  near.d = Infinity;
  near.k = -1;
  for (let k = 0; k < YARD_DISTRICTS.length; k++) {
    const c = YARD_DISTRICTS[k]!;
    const dx = x - c.x;
    const dz = z - c.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 1e-9) continue;
    const gap = Math.abs(c.r - len);
    if (gap >= near.d) continue;
    if (covered(k, c.x + (dx / len) * c.r, c.z + (dz / len) * c.r)) continue;
    near.d = gap;
    near.k = k;
  }
  for (let i = 0; i < CORNERS.length; i += 2) {
    const d = Math.hypot(x - CORNERS[i]!, z - CORNERS[i + 1]!);
    if (d < near.d) {
      near.d = d;
      near.k = -1;
      near.cx = CORNERS[i]!;
      near.cz = CORNERS[i + 1]!;
    }
  }
}

/**
 * How far inside the yard's edge a point is, in metres; negative outside. Between two districts
 * this is the distance to the nearer corner of the way through, so the opening is walkable as wide
 * as it is drawn.
 */
export function yardDepth(x: number, z: number): number {
  const best = discDepth(x, z);
  if (best <= 0) return best;
  nearestFence(x, z);
  return near.d;
}

/**
 * Whether the straight line from a to b stays inside the yard: a walker at a can reach b without
 * the fence turning it. (The stones are not counted; walkers go round those.)
 */
export function yardClearWalk(ax: number, az: number, bx: number, bz: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(len / 3));
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    if (yardDepth(ax + (bx - ax) * t, az + (bz - az) * t) < 1) return false;
  }
  return true;
}

/** Index into `YARD_DISTRICTS` of the district a point is deepest in (the nearest, if outside). */
export function districtAt(x: number, z: number): number {
  let best = -Infinity;
  let at = 0;
  for (let k = 0; k < YARD_DISTRICTS.length; k++) {
    const d = YARD_DISTRICTS[k]!;
    const dx = x - d.x;
    const dz = z - d.z;
    const depth = d.r - Math.sqrt(dx * dx + dz * dz);
    if (depth > best) {
      best = depth;
      at = k;
    }
  }
  return at;
}

/** How far along a rail `fenceSlide` looks for a way through, in metres. */
export const SLIDE_REACH = 20;

/**
 * Which way to slide along the yard's edge for a walker at (x, z), `inset` metres in from it and
 * pushing into it: toward the nearer opening into another district, if one lies within
 * `SLIDE_REACH` along the rail. Writes a unit direction into `out` (zero when there is none: a
 * plain stretch of the outer fence stops a walker). No allocation.
 */
export function fenceSlide(
  x: number,
  z: number,
  inset: number,
  out: { x: number; z: number },
): void {
  out.x = 0;
  out.z = 0;
  const d = YARD_DISTRICTS[districtAt(x, z)]!;
  const rx = x - d.x;
  const rz = z - d.z;
  const len = Math.sqrt(rx * rx + rz * rz);
  const rim = d.r - inset;
  if (len < 1e-6 || rim <= 1) return;
  // Along the rail of this district, both ways, a step at a time: the first point another
  // district holds deeper than this one is the way through.
  const ca = rx / len;
  const sa = rz / len;
  for (let s = 2; s <= SLIDE_REACH; s += 2) {
    const a = s / rim;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    for (let side = 1; side >= -1; side -= 2) {
      const px = d.x + (ca * c - sa * sn * side) * rim;
      const pz = d.z + (sa * c + ca * sn * side) * rim;
      if (yardDepth(px, pz) > inset + 1.5) {
        // The tangent at the walker, turned toward that side.
        out.x = -sa * side;
        out.z = ca * side;
        // At the corner of the way through, go round the post, not into it.
        nearestFence(x, z);
        if (near.k < 0 && near.d < inset + 1) {
          const cx = x - near.cx;
          const cz = z - near.cz;
          const cl = Math.sqrt(cx * cx + cz * cz) || 1e-6;
          const tx = -cz / cl;
          const tz = cx / cl;
          const sign = tx * out.x + tz * out.z >= 0 ? 1 : -1;
          out.x = tx * sign;
          out.z = tz * sign;
        }
        return;
      }
    }
  }
}

/** The fence: moves `p` to the nearest point at least `inset` metres inside the yard's edge. */
export function clampToYard(p: { x: number; z: number }, inset: number): void {
  for (let pass = 0; pass < 4; pass++) {
    // Deep in one district: nothing to do (the common case, and cheap).
    const held = discDepth(p.x, p.z);
    if (held >= inset) return;
    if (held > 0) {
      nearestFence(p.x, p.z);
      if (near.d >= inset - 1e-9) return;
      if (near.k < 0) {
        // Off a corner, the way a walker steps off a post.
        const dx = p.x - near.cx;
        const dz = p.z - near.cz;
        const len = Math.sqrt(dx * dx + dz * dz);
        if (len > 1e-6) {
          p.x = near.cx + (dx / len) * inset;
          p.z = near.cz + (dz / len) * inset;
          continue;
        }
      } else {
        const d = YARD_DISTRICTS[near.k]!;
        const dx = p.x - d.x;
        const dz = p.z - d.z;
        const len = Math.sqrt(dx * dx + dz * dz) || 1e-6;
        const max = Math.max(0, d.r - inset);
        p.x = d.x + (dx / len) * max;
        p.z = d.z + (dz / len) * max;
        continue;
      }
    }
    break;
  }
  if (yardDepth(p.x, p.z) >= inset - 1e-6) return;
  // Outside, or wedged: back inside the district that holds it deepest.
  let best = -Infinity;
  let at = 0;
  for (let k = 0; k < YARD_DISTRICTS.length; k++) {
    const d = YARD_DISTRICTS[k]!;
    const depth = d.r - Math.hypot(p.x - d.x, p.z - d.z);
    if (depth > best) {
      best = depth;
      at = k;
    }
  }
  const d = YARD_DISTRICTS[at]!;
  const dx = p.x - d.x;
  const dz = p.z - d.z;
  const len = Math.sqrt(dx * dx + dz * dz) || 1e-6;
  const max = Math.max(0, d.r - inset);
  p.x = d.x + (dx / len) * max;
  p.z = d.z + (dz / len) * max;
  // On a stretch of rail where a corner is nearer than the inset, step off it too.
  nearestFence(p.x, p.z);
  if (near.k < 0 && near.d < inset) {
    const cx = p.x - near.cx;
    const cz = p.z - near.cz;
    const cl = Math.sqrt(cx * cx + cz * cz) || 1e-6;
    p.x = near.cx + (cx / cl) * inset;
    p.z = near.cz + (cz / cl) * inset;
  }
}

export interface YardObstacle {
  /**
   * What stands there. `pool` is deep water (nothing tall); `mausoleum`, `tower` and `crypt` are
   * buildings; `obelisk` is the vaults' needle; `stone` is a standing stone of the bell field's
   * ring and `bell` the great bell sunk in the middle of it.
   */
  kind:
    | 'crypt'
    | 'tree'
    | 'monument'
    | 'brazier'
    | 'mausoleum'
    | 'obelisk'
    | 'tower'
    | 'pool'
    | 'stone'
    | 'bell';
  x: number;
  z: number;
  /** Collision radius. */
  r: number;
  /** Facing in radians (art only). */
  yaw: number;
}

/** The middle of the bell field, where the bell lies buried: map (east, north). */
export const BELL_GRAVE: readonly [number, number] = [-68, 36];
/** The bell house at the field's far edge, whose lantern is seen from across the yard. */
export const BELL_HOUSE: readonly [number, number] = [-88, 60];
/** The radius of the ring of standing stones round it, and of the scorched ring inside that. */
export const STONE_RING = 28;
export const SCORCH_RING = 16;

type Kind = YardObstacle['kind'];
const RADIUS: Record<Kind, number> = {
  crypt: 4,
  tree: 1.2,
  monument: 1.6,
  brazier: 0.6,
  mausoleum: 4.5,
  obelisk: 2,
  tower: 4.5,
  pool: 6,
  stone: 0.9,
  bell: 1.8,
};

/** An obstacle at map (e, n). */
function at(kind: Kind, e: number, n: number, yaw = 0, r = RADIUS[kind]): YardObstacle {
  return { kind, x: mapX(e, n), z: mapZ(e, n), r, yaw };
}
/** An obstacle at world (x, z). */
function w(kind: Kind, x: number, z: number, yaw = 0): YardObstacle {
  return { kind, x, z, r: RADIUS[kind], yaw };
}

function build(): YardObstacle[] {
  const out: YardObstacle[] = [
    // The chapel court: the old yard, as it was (world coordinates).
    w('crypt', 0, -16),
    w('tree', -14, -6, 0.4),
    w('tree', 17, 9, 2.1),
    w('tree', -9, 18, 4.0),
    w('monument', 11, -8, 0.8),
    w('monument', -18, 10, 5.2),
    w('brazier', 5, -12),
    w('brazier', -5, -12),
    w('brazier', 20, -4),
    w('brazier', -21, -2),
    w('brazier', 6, 21),
    w('tree', 26, -20, 1.3),
    w('tree', -27, -19, 3.3),
    w('tree', -31, 13, 0.9),
    w('tree', 22, 24, 5.0),
    w('monument', -10, 31, 2.4),
    w('monument', 32, 4, 4.1),
    w('brazier', -30, -4),
    w('brazier', 12, 32),
  ];

  // The gate yard: a yew avenue up the middle to the great gate, two fires at its foot.
  for (let k = 0; k < 6; k++) {
    out.push(at('tree', -6.5, 42 + k * 9.5, k * 1.7));
    out.push(at('tree', 6.5, 42 + k * 9.5, k * 2.3 + 1));
  }
  out.push(at('brazier', -4.5, 101), at('brazier', 4.5, 101));
  out.push(at('monument', -19, 62, 0.6), at('monument', 20, 78, 2.2));

  // The vaults: eight houses of the dead on a grid, streets 8 m wide, the needle in the middle.
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      if (i === 0 && j === 0) continue;
      // Each faces the needle's square.
      out.push(at('mausoleum', 66 + i * 17, 40 + j * 17, Math.atan2(-i, -j)));
    }
  }
  out.push(at('obelisk', 66, 40));
  out.push(at('brazier', 60, 34), at('brazier', 72, 46));

  // The old rows: open lanes between the headstones (which are not solid), a few big tombs.
  out.push(
    at('monument', 70, -30, 0),
    at('monument', 52, -18, 1.1),
    at('monument', 88, -22, 2.0),
    at('monument', 60, -50, 3.4),
    at('monument', 86, -48, 4.4),
    at('tree', 46, -40, 0.3),
    at('tree', 78, -8, 1.9),
    at('tree', 100, -34, 2.8),
    at('tree', 72, -62, 5.5),
    at('brazier', 58, -32),
    at('brazier', 82, -34),
  );

  // The yew wood: trunks to weave through, a clearing in the middle.
  const wood: readonly (readonly [number, number])[] = [
    [-22, -52],
    [-10, -48],
    [4, -46],
    [17, -50],
    [26, -60],
    [-28, -64],
    [-17, -60],
    [14, -62],
    [-24, -78],
    [-13, -72],
    [16, -76],
    [28, -74],
    [-16, -88],
    [-4, -84],
    [8, -90],
    [20, -88],
    [-6, -98],
    [10, -100],
  ];
  for (let k = 0; k < wood.length; k++) out.push(at('tree', wood[k]![0], wood[k]![1], k * 2.4));
  out.push(at('brazier', 5, -68));

  // The mere: deep pools you walk round, the shallows between them, a drowned tower.
  out.push(
    at('pool', -62, -30, 0, 7),
    at('pool', -82, -44, 0, 6),
    at('pool', -56, -54, 0, 5.5),
    at('pool', -84, -20, 0, 4.5),
    at('tower', -74, -62, 0.7),
    at('tree', -44, -40, 1.2),
    at('tree', -72, -12, 3.9),
    at('tree', -96, -34, 5.1),
    at('brazier', -48, -26),
  );

  // The bell field: open ground, the paupers' field. Everything stands at its edge.
  out.push(
    at('tower', BELL_HOUSE[0], BELL_HOUSE[1], 2.4),
    at('tree', -100, 40, 0.5),
    at('tree', -46, 62, 2.6),
    at('tree', -92, 14, 4.2),
    at('brazier', -44, 30),
    at('brazier', -66, 68),
    // The bell, dug out of its grave and left cracked in the gap that faces the bell house.
    at('bell', BELL_GRAVE[0] - 10, BELL_GRAVE[1] + 24),
  );
  // The ring of standing stones round the bell's grave, open where the three roads come in (from
  // the court, the gate and the mere) and toward the bell house.
  for (let k = 0; k < 12; k++) {
    if (k === 1 || k === 4 || k === 9) continue;
    // (The last stone stands a little round, off the court road's edge.)
    const a = ((k + (k === 11 ? 0.4 : 0)) / 12) * Math.PI * 2;
    out.push(
      at(
        'stone',
        BELL_GRAVE[0] + Math.cos(a) * STONE_RING,
        BELL_GRAVE[1] + Math.sin(a) * STONE_RING,
        k * 1.9,
      ),
    );
  }
  return out;
}

/** Solid things the dead and the hero walk around. Headstones are decoration (art) and not solid. */
export const YARD_OBSTACLES: readonly YardObstacle[] = build();

// Obstacles by where they stand, so a walker tests the few near it and not all of them.
const CELL = 8;
const REACH = 4;
const HALF = Math.ceil((ARENA_RADIUS + CELL) / CELL) * CELL;
const DIM = (HALF * 2) / CELL;
const NONE: readonly YardObstacle[] = [];
const BUCKETS: (readonly YardObstacle[])[] = (() => {
  const cells: YardObstacle[][] = [];
  for (let c = 0; c < DIM * DIM; c++) cells.push([]);
  for (const o of YARD_OBSTACLES) {
    const pad = o.r + REACH;
    const i0 = Math.max(0, Math.floor((o.x - pad + HALF) / CELL));
    const i1 = Math.min(DIM - 1, Math.floor((o.x + pad + HALF) / CELL));
    const j0 = Math.max(0, Math.floor((o.z - pad + HALF) / CELL));
    const j1 = Math.min(DIM - 1, Math.floor((o.z + pad + HALF) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * DIM + i]!.push(o);
  }
  return cells.map((c) => (c.length ? c : NONE));
})();

/**
 * The obstacles that can touch a circle of radius up to 4 m centred on (x, z), in
 * `YARD_OBSTACLES` order. No allocation.
 */
export function obstaclesNear(x: number, z: number): readonly YardObstacle[] {
  const i = Math.floor((x + HALF) / CELL);
  const j = Math.floor((z + HALF) / CELL);
  if (i < 0 || j < 0 || i >= DIM || j >= DIM) return NONE;
  return BUCKETS[j * DIM + i]!;
}

/**
 * Where the shrines stand: one or two in each district, so there is a reason to cross the yard.
 * World coordinates.
 */
export const YARD_SHRINES: readonly { kind: 'font' | 'pyre' | 'storm'; x: number; z: number }[] = [
  // The court keeps the old yard's four, where they were: the night starts here.
  { kind: 'font', x: -20, z: -14 },
  { kind: 'font', x: 20, z: 15 },
  { kind: 'pyre', x: 13, z: -20 },
  { kind: 'storm', x: -13, z: 7 },
  { kind: 'pyre', x: mapX(72, 34), z: mapZ(72, 34) },
  { kind: 'font', x: mapX(-3, -64), z: mapZ(-3, -64) },
  { kind: 'font', x: mapX(-70, -44), z: mapZ(-70, -44) },
  { kind: 'storm', x: mapX(-86, 28), z: mapZ(-86, 28) },
  { kind: 'pyre', x: mapX(76, -36), z: mapZ(76, -36) },
  { kind: 'font', x: mapX(12, 88), z: mapZ(12, 88) },
  // Every outer district holds two: a font and a power, a walk apart.
  { kind: 'storm', x: mapX(-16, 68), z: mapZ(-16, 68) },
  { kind: 'font', x: mapX(60, 46), z: mapZ(60, 46) },
  { kind: 'font', x: mapX(62, -22), z: mapZ(62, -22) },
  { kind: 'pyre', x: mapX(4, -79), z: mapZ(4, -79) },
  { kind: 'storm', x: mapX(-58, -20), z: mapZ(-58, -20) },
  { kind: 'font', x: mapX(-50, 50), z: mapZ(-50, 50) },
];

/** Where a place lies from the hero, for a mark at the edge of the screen. */
export interface YardPointer {
  /** True when the place is off the reference screen: only then is a pointer drawn. */
  off: boolean;
  /** Unit direction to it on the screen: `sx` to the right, `sy` up. */
  sx: number;
  sy: number;
  /** Metres to it over the ground. */
  dist: number;
}

/**
 * Point from the hero at (hx, hz) to a place at (tx, tz): a shrine (`RunView.shrines`), a
 * district's middle (`YARD_DISTRICTS`) or the bell's grave. Writes into `out`; no allocation.
 */
export function pointTo(
  hx: number,
  hz: number,
  tx: number,
  tz: number,
  out: YardPointer,
): YardPointer {
  const dx = tx - hx;
  const dz = tz - hz;
  const e = mapE(dx, dz);
  const n = mapN(dx, dz);
  const len = Math.hypot(e, n);
  out.dist = len;
  out.off = !onScreen(dx, dz);
  out.sx = len > 1e-6 ? e / len : 0;
  out.sy = len > 1e-6 ? n / len : 1;
  return out;
}
