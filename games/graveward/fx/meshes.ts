/**
 * Procedural meshes for the skills' graveyard tools. Built once at boot. Every mesh faces +z
 * (forward) with +y up, so an instance's yaw (`atan2(dx, dz)`, the rules' convention) turns it.
 */
import {
  box,
  capsule,
  cylinder,
  extrude,
  type Geometry,
  lathe,
  mergeGeometry,
  plane,
  sphere,
  torus,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import type { Mesh, Renderer } from '@thunderclap-engine/engine/render';

type Rgba = [number, number, number, number];

/** A 3×4 row-major matrix: rotate (Ry · Rx · Rz), scale, then translate. */
function trs(
  t: [number, number, number],
  r: [number, number, number] = [0, 0, 0],
  s: [number, number, number] = [1, 1, 1],
): number[] {
  const [rx, ry, rz] = r;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  // Ry * Rx
  const a = [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
  // (Ry*Rx) * Rz
  const m = [
    a[0]! * cz + a[1]! * sz,
    -a[0]! * sz + a[1]! * cz,
    a[2]!,
    a[3]! * cz + a[4]! * sz,
    -a[3]! * sz + a[4]! * cz,
    a[5]!,
    a[6]! * cz + a[7]! * sz,
    -a[6]! * sz + a[7]! * cz,
    a[8]!,
  ];
  return [
    m[0]! * s[0],
    m[1]! * s[1],
    m[2]! * s[2],
    t[0],
    m[3]! * s[0],
    m[4]! * s[1],
    m[5]! * s[2],
    t[1],
    m[6]! * s[0],
    m[7]! * s[1],
    m[8]! * s[2],
    t[2],
  ];
}

const HALF_PI = Math.PI / 2;

/** Profile2D is flat x, y pairs. */
const flat = (pts: [number, number][]): number[] => pts.flat();

const IRON: Rgba = [0.55, 0.57, 0.62, 1];
const DARK_IRON: Rgba = [0.18, 0.19, 0.22, 1];
const WOOD: Rgba = [0.3, 0.19, 0.11, 1];
const DARK_WOOD: Rgba = [0.17, 0.1, 0.06, 1];
const BONE: Rgba = [0.86, 0.82, 0.72, 1];
const STEEL: Rgba = [0.78, 0.8, 0.84, 1];
const WAX: Rgba = [0.92, 0.88, 0.78, 1];
const EARTH: Rgba = [0.16, 0.12, 0.09, 1];
const FEATHER: Rgba = [0.05, 0.05, 0.07, 1];
const WHITE: Rgba = [1, 1, 1, 1];

/** A long coffin nail along +z: head at the back, point at the front, 1 m long. */
export function nailGeometry(): Geometry {
  const shaft = transformGeometry(
    cylinder({ radius: 0.035, height: 0.78, segments: [6, 1], color: IRON }),
    trs([0, 0, -0.06], [HALF_PI, 0, 0]),
  );
  const tip = transformGeometry(
    cylinder({ radius: [0, 0.035], height: 0.18, segments: [6, 1], color: IRON }),
    trs([0, 0, 0.42], [HALF_PI, 0, 0]),
  );
  const head = transformGeometry(
    cylinder({ radius: 0.1, height: 0.05, segments: [8, 1], color: IRON }),
    trs([0, 0, -0.46], [HALF_PI, 0, 0]),
  );
  return mergeGeometry(shaft, tip, head);
}

/** The gravedigger's spade, laid flat: haft from the origin along +z, blade at the far end. */
export function spadeGeometry(): Geometry {
  const haft = transformGeometry(
    cylinder({ radius: 0.035, height: 0.95, segments: [6, 1], color: WOOD }),
    trs([0, 0, 0.475], [HALF_PI, 0, 0]),
  );
  const grip = transformGeometry(box({ size: [0.24, 0.05, 0.05], color: WOOD }), trs([0, 0, 0.02]));
  const blade = transformGeometry(
    extrude(
      flat([
        [-0.2, 0],
        [0.2, 0],
        [0.23, 0.3],
        [0.13, 0.47],
        [0, 0.52],
        [-0.13, 0.47],
        [-0.23, 0.3],
      ]),
      { depth: 0.04, color: STEEL },
    ),
    trs([0, 0, 0.92], [HALF_PI, 0, 0]),
  );
  return mergeGeometry(haft, grip, blade);
}

/** The hearse wheel, upright, axle along x, radius 0.5, centred on the origin. */
export function wheelGeometry(): Geometry {
  const parts: Geometry[] = [
    transformGeometry(
      torus({ radius: 0.47, tube: 0.06, segments: [8, 28], color: DARK_IRON }),
      trs([0, 0, 0], [0, 0, HALF_PI]),
    ),
    transformGeometry(
      cylinder({ radius: 0.1, height: 0.16, segments: [10, 1], color: DARK_IRON }),
      trs([0, 0, 0], [0, 0, HALF_PI]),
    ),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(
      transformGeometry(box({ size: [0.05, 0.86, 0.05], color: WOOD }), trs([0, 0, 0], [a, 0, 0])),
    );
  }
  return mergeGeometry(...parts);
}

/** A vigil candle on a small iron dish: wax from y 0 to 0.5, the wick on top (flame is glow). */
export function candleGeometry(): Geometry {
  const wax = transformGeometry(
    cylinder({ radius: [0.075, 0.09], height: 0.46, segments: [10, 1], color: WAX }),
    trs([0, 0.26, 0]),
  );
  const drip = transformGeometry(
    capsule({ radius: 0.025, height: 0.16, segments: [6, 2], color: WAX }),
    trs([0.08, 0.36, 0.01]),
  );
  const dish = transformGeometry(
    cylinder({ radius: [0.17, 0.13], height: 0.04, segments: [12, 1], color: DARK_IRON }),
    trs([0, 0.02, 0]),
  );
  const wick = transformGeometry(
    cylinder({ radius: 0.012, height: 0.06, segments: [4, 1], color: FEATHER }),
    trs([0, 0.52, 0]),
  );
  return mergeGeometry(wax, drip, dish, wick);
}

/** The passing bell: mouth at y 0, crown at about 0.95, radius 0.5 at the lip. */
export function bellGeometry(): Geometry {
  const body = lathe(
    flat([
      [0.5, 0],
      [0.47, 0.06],
      [0.38, 0.22],
      [0.33, 0.45],
      [0.3, 0.68],
      [0.22, 0.84],
      [0.1, 0.9],
      [0, 0.91],
    ]),
    { segments: 24, color: STEEL },
  );
  const lip = transformGeometry(
    torus({ radius: 0.48, tube: 0.035, segments: [6, 24], color: STEEL }),
    trs([0, 0.03, 0]),
  );
  const crown = transformGeometry(
    torus({ radius: 0.09, tube: 0.03, segments: [6, 12], color: DARK_IRON }),
    trs([0, 0.97, 0], [HALF_PI, 0, 0]),
  );
  const clapper = transformGeometry(
    sphere({ radius: 0.08, segments: [8, 6], color: DARK_IRON }),
    trs([0, 0.08, 0]),
  );
  return mergeGeometry(body, lip, crown, clapper);
}

/** A coffin, lid up: 2 m long along z (head at +z), 0.4 m tall from y 0. */
export function coffinGeometry(): Geometry {
  const outline: [number, number][] = [
    [-0.22, -1],
    [0.22, -1],
    [0.38, 0.45],
    [0.27, 1],
    [-0.27, 1],
    [-0.38, 0.45],
  ];
  const body = transformGeometry(
    extrude(flat(outline), { depth: 0.36, bevel: 0.03, color: DARK_WOOD }),
    trs([0, 0.18, 0], [HALF_PI, 0, 0]),
  );
  const lid = transformGeometry(
    extrude(flat(outline), { depth: 0.06, bevel: 0.02, color: WOOD }),
    trs([0, 0.39, 0], [HALF_PI, 0, 0], [1.04, 1.02, 1]),
  );
  const plate = transformGeometry(
    box({ size: [0.16, 0.02, 0.5], color: STEEL }),
    trs([0, 0.43, 0.25]),
  );
  const bar = transformGeometry(
    box({ size: [0.36, 0.02, 0.1], color: STEEL }),
    trs([0, 0.43, 0.38]),
  );
  return mergeGeometry(body, lid, plate, bar);
}

/** A skeletal hand and forearm reaching up out of the ground, wrist at y 0.55. */
export function handGeometry(): Geometry {
  const parts: Geometry[] = [
    transformGeometry(
      cylinder({ radius: [0.05, 0.065], height: 0.6, segments: [6, 1], color: BONE }),
      trs([0, 0.27, 0]),
    ),
    transformGeometry(box({ size: [0.2, 0.18, 0.06], color: BONE }), trs([0, 0.64, 0])),
  ];
  for (let f = 0; f < 4; f++) {
    const x = -0.075 + f * 0.05;
    const len = f === 1 || f === 2 ? 0.2 : 0.16;
    parts.push(
      transformGeometry(
        cylinder({ radius: [0.012, 0.018], height: len, segments: [4, 1], color: BONE }),
        trs([x * 1.2, 0.73 + len * 0.45, 0.04], [0.45, 0, -x * 2.2]),
      ),
    );
  }
  parts.push(
    transformGeometry(
      cylinder({ radius: [0.013, 0.02], height: 0.13, segments: [4, 1], color: BONE }),
      trs([0.12, 0.66, 0.03], [0.3, 0, -1.0]),
    ),
  );
  return mergeGeometry(...parts);
}

/** A raven's body (no wings), beak along +z, about 0.6 m long. */
export function ravenGeometry(): Geometry {
  const body = transformGeometry(
    sphere({ radius: 0.5, segments: [10, 6], color: FEATHER }),
    trs([0, 0, 0], [0, 0, 0], [0.22, 0.2, 0.5]),
  );
  const head = transformGeometry(
    sphere({ radius: 0.1, segments: [8, 6], color: FEATHER }),
    trs([0, 0.06, 0.27]),
  );
  const beak = transformGeometry(
    cylinder({ radius: [0, 0.035], height: 0.14, segments: [4, 1], color: DARK_IRON }),
    trs([0, 0.05, 0.41], [HALF_PI, 0, 0]),
  );
  const tail = transformGeometry(
    box({ size: [0.16, 0.02, 0.22], color: FEATHER }),
    trs([0, 0.01, -0.32]),
  );
  return mergeGeometry(body, head, beak, tail);
}

/** One raven wing, root at the origin, spanning +x; mirror the instance (x scale -1) for the other. */
export function wingGeometry(): Geometry {
  return transformGeometry(
    extrude(
      flat([
        [0, -0.12],
        [0.2, -0.16],
        [0.45, -0.2],
        [0.62, -0.08],
        [0.4, 0.06],
        [0, 0.1],
      ]),
      { depth: 0.02, color: FEATHER },
    ),
    trs([0, 0, 0], [HALF_PI, 0, 0]),
  );
}

/** A fresh grave mound: 1.1 m long along z, 0.32 m high, with a small wooden marker at the head. */
export function moundGeometry(): Geometry {
  const mound = transformGeometry(
    sphere({ radius: 0.5, segments: [14, 7], color: EARTH }),
    trs([0, 0, 0], [0, 0, 0], [1.0, 0.62, 2.0]),
  );
  const post = transformGeometry(
    box({ size: [0.07, 0.6, 0.05], color: WOOD }),
    trs([0, 0.3, 0.95]),
  );
  const arm = transformGeometry(
    box({ size: [0.34, 0.06, 0.05], color: WOOD }),
    trs([0, 0.44, 0.95]),
  );
  return mergeGeometry(mound, post, arm);
}

/** A soul shard: a small octahedron, 0.5 m tall, centred. */
export function shardGeometry(): Geometry {
  const top = transformGeometry(
    cylinder({ radius: [0, 0.18], height: 0.25, segments: [4, 1], caps: false, color: WHITE }),
    trs([0, 0.125, 0]),
  );
  const bottom = transformGeometry(
    cylinder({ radius: [0.18, 0], height: 0.25, segments: [4, 1], caps: false, color: WHITE }),
    trs([0, -0.125, 0]),
  );
  return mergeGeometry(top, bottom);
}

/** The unit quad every glow shape is drawn on (xz, uv 0..1 with v along +z). */
export function quadGeometry(): Geometry {
  return plane({ size: 1, color: WHITE });
}

export interface FxMeshes {
  quad: Mesh;
  nail: Mesh;
  spade: Mesh;
  wheel: Mesh;
  candle: Mesh;
  bell: Mesh;
  coffin: Mesh;
  hand: Mesh;
  raven: Mesh;
  wing: Mesh;
  mound: Mesh;
  shard: Mesh;
}

export function createFxMeshes(renderer: Renderer): FxMeshes {
  const make = (g: Geometry, label: string) => renderer.createMesh({ ...g, label });
  return {
    quad: make(quadGeometry(), 'fx-quad'),
    nail: make(nailGeometry(), 'fx-nail'),
    spade: make(spadeGeometry(), 'fx-spade'),
    wheel: make(wheelGeometry(), 'fx-wheel'),
    candle: make(candleGeometry(), 'fx-candle'),
    bell: make(bellGeometry(), 'fx-bell'),
    coffin: make(coffinGeometry(), 'fx-coffin'),
    hand: make(handGeometry(), 'fx-hand'),
    raven: make(ravenGeometry(), 'fx-raven'),
    wing: make(wingGeometry(), 'fx-wing'),
    mound: make(moundGeometry(), 'fx-mound'),
    shard: make(shardGeometry(), 'fx-shard'),
  };
}
