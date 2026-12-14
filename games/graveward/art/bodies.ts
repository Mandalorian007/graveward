/**
 * The bodies: the Warden and the five dead, each one merged mesh plus a joint table for the rig
 * material (`rig.ts`). Built once at start.
 *
 * Silhouettes are the point. On the game camera a shambler is about 40 px tall on a phone, so
 * every body is a few bold masses, and each kind is told apart by shape and value before any
 * detail:
 *
 * - Shambler: small and hunched. A big pale skull on a dark wrapped body, arms held out.
 * - Wraith: a tall pale cone. Pointed hood, bell robe with a torn hem, no legs, long sleeves.
 * - Brute: a wide dark wedge. Barrel chest, great round shoulders, a small sunk skull, a maul.
 * - Grave Knight: tall, upright and near black. Pale horns, a cape, a long pale blade.
 * - Bell-Eater: huge and hunched on long arms, a horned skull, a bronze bell in its ribs.
 * - The Warden: the brightest thing in the yard. Pale steel, a wide violet cloak and plume
 *   (the only violet in the night), a round shield, a moon-silver sword.
 *
 * Joint layout shared by every humanoid (the rig reads it by index):
 * 0 still, 1 spine, 2 head, 3 left arm, 4 right arm, 5 left leg, 6 right leg, 7 extra (cape,
 * bell), 8 left forearm, 9 right forearm, 10 left shin, 11 right shin. Left is +x (the body faces
 * +z), so the sword arm, the right, is -x.
 */
import {
  box,
  cylinder,
  extrude,
  type Geometry,
  icosphere,
  lathe,
  torus,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import { limb, Parts, sheet, trs } from './geo';
import { GLOW, HERO, lin, mul, type Rgb, SURFACE } from './palette';
import type { Joint, RigLook } from './rig';

export const J_STILL = 0;
export const J_SPINE = 1;
export const J_HEAD = 2;
export const J_ARM_L = 3;
export const J_ARM_R = 4;
export const J_LEG_L = 5;
export const J_LEG_R = 6;
export const J_EXTRA = 7;
export const J_FORE_L = 8;
export const J_FORE_R = 9;
export const J_SHIN_L = 10;
export const J_SHIN_R = 11;

/**
 * Standing height of each kind in metres, in `ENEMY_KINDS` order (shambler, wraith, brute, Grave
 * Knight, Bell-Eater). For fx and UI: where a mark floats, how tall a hit spark sits.
 */
export const KIND_HEIGHT = [1.7, 2.3, 2.5, 3.1, 5.4] as const;
/** Footprint radius of each kind in metres, same order: the size of a ring drawn at its feet. */
export const KIND_RADIUS = [0.4, 0.5, 0.85, 0.75, 1.6] as const;
/** The Warden's height and footprint radius. */
export const WARDEN_HEIGHT = 2.2;
export const WARDEN_RADIUS = 0.5;

export interface Body {
  name: string;
  geometry: Geometry;
  joints: Joint[];
  look: RigLook;
  /** Height in metres, for culling, rising and markers. */
  height: number;
  /** Stride length in metres: walk phase advances 2 pi per stride. */
  stride: number;
  /** The joint table at full charge (the Bell-Eater enraged), blended in by the crowd. */
  chargedJoints?: Joint[];
}

const PI = Math.PI;
type V3 = readonly [number, number, number];

function cyl(rTop: number, rBot: number, sides = 6): Geometry {
  return cylinder({ radius: [rTop, rBot], height: 1, segments: [sides, 1] });
}

function ball(r: number, sub = 1): Geometry {
  return icosphere({ radius: r, subdivisions: sub });
}

/** A tapered limb from `a` (radius `ra`) to `b` (radius `rb`). */
function seg(p: Parts, c: Rgb, a: V3, b: V3, ra: number, rb: number, joint: number, sides = 6) {
  // The unit cylinder's top (+y) lands on `b`.
  p.add(cyl(rb, ra, sides), c, limb(a[0], a[1], a[2], b[0], b[1], b[2]), joint);
}

/** Leg joints for a humanoid with hips at `hipY`, spread `x`. */
function legJoints(hipY: number, x: number, swing: number): Joint[] {
  return [
    { pivot: [x, hipY, 0], swing, phase: 0, idle: 0.02 },
    { pivot: [-x, hipY, 0], swing, phase: PI, idle: 0.02 },
  ];
}

function shinJoints(kneeY: number, x: number, knee: number): Joint[] {
  return [
    { pivot: [x, kneeY, 0], parent: J_LEG_L, base: knee * 0.5, swing: knee * 0.5, phase: -PI / 2 },
    { pivot: [-x, kneeY, 0], parent: J_LEG_R, base: knee * 0.5, swing: knee * 0.5, phase: PI / 2 },
  ];
}

/** Scale a finished body about its feet (geometry and joint pivots). */
function scaled(g: Geometry, joints: Joint[], k: number): Geometry {
  transformGeometry(g, trs(0, 0, 0, 0, 0, 0, k));
  for (const j of joints) j.pivot = [j.pivot[0] * k, j.pivot[1] * k, j.pivot[2] * k];
  return g;
}

/** A skull: a round cranium, a jaw block and two dark sockets. `r` is the cranium radius. */
function skull(p: Parts, c: Rgb, x: number, y: number, z: number, r: number, joint: number): void {
  const dark = lin(SURFACE.boneDark);
  p.add(ball(r), c, trs(x, y, z, 0, 0, 0, 1, 1.02, 1.12), joint);
  p.add(
    box({ size: [r * 1.15, r * 0.6, r * 0.9] }),
    dark,
    trs(x, y - r * 0.8, z + r * 0.42),
    joint,
  );
  for (const sx of [-1, 1]) {
    p.add(
      ball(r * 0.3, 0),
      lin(SURFACE.socket),
      trs(x + sx * r * 0.4, y - r * 0.02, z + r * 0.9, 0, 0, 0, 1, 1.1, 0.7),
      joint,
    );
  }
}

/** A turned form: (radius, y) pairs from the bottom up, revolved about y. Smooth. */
function turned(profile: number[], sides = 10): Geometry {
  return lathe(profile, { segments: sides });
}

/**
 * One lame of plate: a shallow dome with a turned-out lip, `r` across and `h` high, its rim at
 * y 0. The lip throws a dark line under each plate, which is what makes a stack of them read as
 * armour and not as balls.
 */
function lame(r: number, h: number, sides = 10): Geometry {
  return turned(
    [r * 1.07, -h * 0.16, r, 0, r * 0.93, h * 0.42, r * 0.68, h * 0.8, r * 0.34, h * 0.96, 0, h],
    sides,
  );
}

/**
 * A long bone from `a` to `b`: a waisted shaft that swells to a knuckle at each end (`ra` and
 * `rb` across). Two of them meeting make a joint with no ball between them.
 */
function bone(p: Parts, c: Rgb, a: V3, b: V3, ra: number, rb: number, joint: number, sides = 9) {
  const w = (ra + rb) * 0.27;
  p.add(
    turned(
      [
        0,
        -0.5,
        ra * 0.8,
        -0.485,
        ra * 1.1,
        -0.43,
        ra * 1.0,
        -0.36,
        ra * 0.62,
        -0.24,
        w,
        0,
        rb * 0.62,
        0.24,
        rb * 1.0,
        0.36,
        rb * 1.1,
        0.43,
        rb * 0.8,
        0.485,
        0,
        0.5,
      ],
      sides,
    ),
    c,
    limb(a[0], a[1], a[2], b[0], b[1], b[2]),
    joint,
  );
}

/** A flat plate cut to `outline` (x, y pairs), `depth` thick, with chamfered edges. */
function cut(outline: number[], depth: number, bevel = 0): Geometry {
  return extrude(outline, { depth, bevel });
}

/**
 * Paint the form into the colours, once, at build: a surface that faces the sky is lighter, one
 * that faces the ground darker, and everything darkens a little toward the feet. Lights come
 * and go across a body in the night; this stays, so its masses read in any light. Glowing parts
 * are left alone.
 */
function bake(g: Geometry, height: number, sky = 0.2, feet = 0.12): Geometry {
  const v = g.vertices;
  for (let i = 0; i < v.length; i += 12) {
    if (v[i + 7] > 0) continue;
    const up = v[i + 4];
    const low = 1 - Math.min(1, Math.max(0, v[i + 1] / (height * 0.5)));
    // Faces turned down are in their own shadow: they take the full darkening, twice over.
    // Cloth is thin and lit from both sides: it takes the feet term only.
    const shade = v[i + 7] < 0 ? 1 : Math.max(0.35, 1 + sky * (up > 0 ? up * 0.5 : up * 2));
    const k = shade * (1 - feet * low);
    v[i + 8] *= k;
    v[i + 9] *= k;
    v[i + 10] *= k;
  }
  return g;
}

// ------------------------------------------------------------------ shambler --

export function shamblerBody(): Body {
  const p = new Parts(true);
  const bone = lin(SURFACE.bone);
  const boneD = lin(SURFACE.boneDark);
  const rag = lin(SURFACE.shroud);
  const ragD = lin(SURFACE.shroudDark);
  const hipY = 0.82;
  const kneeY = 0.44;
  const shY = 1.32;
  const shX = 0.25;
  const elY = 1.03;
  const wrY = 0.76;
  const hipX = 0.12;
  // Legs in grave wrappings, thick enough to hold as two dark strokes.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, ragD, [x, hipY, 0], [x, kneeY, 0], 0.1, 0.085, leg);
    seg(p, ragD, [x, kneeY + 0.03, 0], [x, 0.05, 0], 0.085, 0.07, shin);
    p.add(box({ size: [0.14, 0.09, 0.27] }), boneD, trs(x, 0.045, 0.06), shin);
  }
  // A ragged skirt of shroud over the hips, and the wrapped trunk widening to the shoulders.
  p.add(cyl(0.19, 0.27, 7), ragD, trs(0, hipY - 0.1, 0, 0, 0, 0, 1, 0.4, 0.85), J_STILL);
  p.add(cyl(0.26, 0.18, 7), rag, trs(0, 1.08, 0, 0, 0, 0, 1, 0.56, 0.78), J_SPINE);
  p.add(ball(0.2), rag, trs(0, shY, -0.02, 0, 0, 0, 1.5, 0.62, 0.95), J_SPINE);
  // The skull: big, pale, the brightest part, so the crowd reads as a field of heads.
  skull(p, bone, 0, 1.56, 0.05, 0.165, J_HEAD);
  // Arms of bare bone, thick, with clubbed hands.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    seg(p, boneD, [x, shY, 0], [x + side * 0.02, elY, 0], 0.07, 0.058, arm);
    seg(p, bone, [x + side * 0.02, elY + 0.02, 0], [x + side * 0.02, wrY, 0], 0.058, 0.05, fore);
    p.add(ball(0.078, 0), bone, trs(x + side * 0.02, wrY - 0.06, 0.01, 0, 0, 0, 1, 1.2, 1), fore);
  }
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: 0.38, swing: 0.05, freq: 2, roll: 0.08, idle: 0.04 },
    { pivot: [0, shY + 0.08, 0], parent: J_SPINE, base: -0.3, idle: 0.15, roll: 0.1 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.85,
      swing: 0.25,
      phase: PI,
      reach: -0.8,
      idle: 0.08,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.6,
      swing: 0.25,
      phase: 0,
      reach: -0.95,
      idle: 0.08,
    },
    ...legJoints(hipY, hipX, 0.5),
    { pivot: [0, 0, 0] },
    { pivot: [shX + 0.02, elY, 0], parent: J_ARM_L, base: -0.4, reach: -0.3, idle: 0.1 },
    { pivot: [-shX - 0.02, elY, 0], parent: J_ARM_R, base: -0.55, reach: -0.25, idle: 0.1 },
    ...shinJoints(kneeY, hipX, 0.6),
  ];
  return {
    name: 'shambler',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.deadEye, edge: GLOW.ash, height: KIND_HEIGHT[0], roughness: 1 },
    height: KIND_HEIGHT[0],
    stride: 1.1,
  };
}

// -------------------------------------------------------------------- brute --

export function bruteBody(): Body {
  const p = new Parts(true);
  const hide = lin(SURFACE.rust);
  const iron = lin(SURFACE.plate);
  const edge = lin(SURFACE.plateEdge);
  const bone = lin(SURFACE.boneOld);
  const hipY = 1.05;
  const kneeY = 0.55;
  const shY = 2.02;
  const shX = 0.68;
  const elY = 1.5;
  const wrY = 1.02;
  const hipX = 0.3;
  // Legs like posts, ending in iron boots that are part of the leg, not loose plates.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, hide, [x, hipY + 0.05, 0], [x, kneeY, 0], 0.24, 0.2, leg, 7);
    seg(p, iron, [x, kneeY + 0.05, 0], [x, 0.0, 0.02], 0.2, 0.23, shin, 7);
    p.add(ball(0.24, 1), iron, trs(x, 0.1, 0.16, 0, 0, 0, 1, 0.55, 1.25), shin);
  }
  // Hips, then the barrel: one mass from belt to collar, wider at the top.
  p.add(cyl(0.44, 0.4, 8), iron, trs(0, hipY + 0.08, 0, 0, 0, 0, 1, 0.34, 0.82), J_STILL);
  p.add(ball(0.62, 2), hide, trs(0, 1.72, 0.02, 0, 0, 0, 1.12, 0.92, 0.86), J_SPINE);
  p.add(cyl(0.5, 0.46, 8), edge, trs(0, 1.3, 0.02, 0, 0, 0, 1.05, 0.14, 0.88), J_SPINE);
  // Great round shoulders.
  for (const side of [1, -1]) {
    p.add(
      ball(0.38, 1),
      iron,
      trs(side * shX, shY + 0.1, -0.02, 0, 0, side * -0.3, 1.1, 0.8, 1.05),
      J_SPINE,
    );
    p.add(
      torus({ radius: 0.33, tube: 0.05, segments: [4, 10] }),
      edge,
      trs(side * (shX - 0.02), shY - 0.03, -0.02, 0, 0, side * -0.3, 1.1, 1, 1.05),
      J_SPINE,
    );
  }
  // A small bare skull sunk between them: the one pale spot on a dark mass.
  skull(p, bone, 0, 2.22, 0.28, 0.21, J_HEAD);
  // Arms: thick, hanging low, iron fists.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * (shX + 0.06);
    seg(p, hide, [x, shY, 0], [x + side * 0.04, elY, 0], 0.2, 0.17, arm, 7);
    seg(p, edge, [x + side * 0.04, elY + 0.04, 0], [x + side * 0.04, wrY, 0], 0.17, 0.2, fore, 7);
    p.add(ball(0.22, 1), edge, trs(x + side * 0.04, wrY - 0.1, 0.02), fore);
  }
  // The maul in the right fist: a long haft and a block of stone, carried low and ahead.
  const hx = -(shX + 0.1);
  const hy = wrY - 0.1;
  seg(p, lin(SURFACE.barkDark), [hx, hy + 0.25, -0.5], [hx, hy - 0.3, 1.0], 0.055, 0.055, J_FORE_R);
  p.add(box({ size: [0.36, 0.36, 0.56] }), iron, trs(hx, hy - 0.36, 1.15, 0.36), J_FORE_R);
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: 0.22, swing: 0.05, freq: 2, roll: 0.09, idle: 0.03 },
    { pivot: [0, 2.1, 0.2], parent: J_SPINE, base: -0.1, idle: 0.1, roll: 0.06 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.2,
      swing: 0.3,
      phase: PI,
      reach: -0.7,
      idle: 0.05,
      rollBase: 0.12,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.25,
      swing: 0.2,
      phase: 0,
      reach: -1.5,
      idle: 0.05,
      rollBase: -0.12,
    },
    ...legJoints(hipY, hipX, 0.4),
    { pivot: [0, 0, 0] },
    { pivot: [shX + 0.1, elY, 0], parent: J_ARM_L, base: -0.3, reach: -0.3, idle: 0.06 },
    { pivot: [-shX - 0.1, elY, 0], parent: J_ARM_R, base: -0.35, reach: 0.5, idle: 0.06 },
    ...shinJoints(kneeY, hipX, 0.5),
  ];
  return {
    name: 'brute',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.deadEye, edge: GLOW.ash, height: KIND_HEIGHT[2], roughness: 1 },
    height: KIND_HEIGHT[2],
    stride: 1.6,
  };
}

// ------------------------------------------------------------------- wraith --

export function wraithBody(): Body {
  const p = new Parts(true);
  const C = lin(SURFACE.wraith);
  const D = lin(SURFACE.wraithDark);
  // One bell of cloth from a wide torn hem to narrow shoulders.
  const robe = lathe(
    [0.62, 0.0, 0.58, 0.3, 0.46, 0.8, 0.36, 1.25, 0.33, 1.5, 0.3, 1.66, 0.18, 1.76, 0.0, 1.8],
    { segments: 12 },
  );
  p.add(robe, C, undefined, J_SPINE);
  // A tall pointed hood, swept back: the wraith's mark from any angle. A black face inside it.
  p.add(ball(0.27), C, trs(0, 1.86, -0.02, 0, 0, 0, 1, 1.1, 1.1), J_HEAD);
  p.add(cyl(0, 0.24, 7), C, trs(0, 2.2, -0.14, -0.4, 0, 0, 1, 0.62, 1), J_HEAD);
  p.add(ball(0.2), lin(SURFACE.socket), trs(0, 1.82, 0.13, 0, 0, 0, 1, 1.15, 0.6), J_HEAD);
  for (const sx of [-1, 1]) {
    p.add(ball(0.032, 0), GLOW.deadEye, trs(sx * 0.07, 1.84, 0.25), J_HEAD, 0.45);
  }
  // Long sleeves that widen to the cuff, held out in front. No hands: the sleeves are empty.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    seg(p, C, [side * 0.3, 1.6, 0], [side * 0.36, 1.0, 0], 0.13, 0.11, arm, 6);
    seg(p, D, [side * 0.36, 1.02, 0], [side * 0.38, 0.72, 0.04], 0.11, 0, arm, 6);
  }
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, 1.0, 0], base: 0.14, swing: 0.05, freq: 2, roll: 0.06, idle: 0.05 },
    { pivot: [0, 1.7, 0], parent: J_SPINE, base: 0.18, idle: 0.12 },
    {
      pivot: [0.3, 1.58, 0],
      parent: J_SPINE,
      base: -0.55,
      swing: 0.12,
      phase: PI,
      reach: -0.4,
      idle: 0.12,
    },
    {
      pivot: [-0.3, 1.58, 0],
      parent: J_SPINE,
      base: -0.65,
      swing: 0.12,
      phase: 0,
      reach: -0.35,
      idle: 0.12,
    },
  ];
  return {
    name: 'wraith',
    geometry: p.build(),
    joints,
    look: {
      glow: GLOW.wraithRim,
      edge: GLOW.ash,
      height: 2.2,
      roughness: 1,
      rim: 0.22,
      flutter: 0.07,
      hem: 0.6,
    },
    height: KIND_HEIGHT[1],
    stride: 1.6,
  };
}

// ------------------------------------------------------------- grave knight --

export function graveKnightBody(): Body {
  const p = new Parts(true);
  const s = 1.5;
  // Three values of iron: the plates, their pale worn edges, and the black between them.
  const P = mul(lin(SURFACE.plate), 1.8);
  const E = mul(lin(SURFACE.plateEdge), 2.1);
  const D = lin(SURFACE.pitch);
  const cloth = lin(SURFACE.cloth);
  const horn = lin(SURFACE.bone);
  const hipY = 0.95 * s;
  const kneeY = 0.52 * s;
  const shY = 1.5 * s;
  const shX = 0.33 * s;
  const elY = 1.2 * s;
  const wrY = 0.93 * s;
  const hipX = 0.15 * s;
  // Legs: mail at the thigh, a heavy cuisse, a spiked knee, a turned greave, a broad sabaton.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, D, [x, hipY, 0], [x, kneeY, 0], 0.12 * s, 0.1 * s, leg, 8);
    p.add(
      ball(0.12 * s, 2),
      P,
      trs(x + side * 0.015 * s, 0.76 * s, 0.03 * s, 0, 0, 0, 1, 1.9, 1),
      leg,
    );
    p.add(ball(0.105 * s, 2), E, trs(x, kneeY, 0.05 * s), shin);
    seg(p, E, [x, kneeY, 0.1 * s], [x, kneeY + 0.06 * s, 0.26 * s], 0.05 * s, 0, shin, 5);
    p.add(
      turned(
        [0.085, 0.07, 0.1, 0.2, 0.122, 0.36, 0.11, 0.46, 0.09, 0.51].map((n) => n * s),
        9,
      ),
      P,
      trs(0 + x, 0, 0, 0, 0, 0, 1, 1, 1.12),
      shin,
    );
    p.add(
      turned(
        [0.118, 0.44, 0.125, 0.47, 0.115, 0.5].map((n) => n * s),
        9,
      ),
      E,
      trs(x, 0, 0),
      shin,
    );
    p.add(ball(0.11 * s, 2), P, trs(x, 0.065 * s, 0.08 * s, 0, 0, 0, 1.05, 0.62, 1.7), shin);
  }
  // A skirt of long plates, flared, with a pale lower edge.
  p.add(
    turned(
      [0.4, 0.7, 0.385, 0.78, 0.29, 1.0].map((n) => n * s),
      10,
    ),
    P,
    trs(0, 0, 0, 0, 0, 0, 1, 1, 0.84),
    J_STILL,
  );
  p.add(
    turned(
      [0.415, 0.68, 0.405, 0.72].map((n) => n * s),
      10,
    ),
    E,
    trs(0, 0, 0, 0, 0, 0, 1, 1, 0.84),
    J_STILL,
  );
  // Torso: a deep-chested cuirass, narrow at the waist, with a pale keel and a high gorget.
  p.add(
    turned(
      [0.25, 1.0, 0.27, 1.1, 0.35, 1.3, 0.365, 1.42, 0.31, 1.52, 0.2, 1.58].map((n) => n * s),
      12,
    ),
    P,
    trs(0, 0, 0.01 * s, 0, 0, 0, 1, 1, 0.78),
    J_SPINE,
  );
  p.add(
    turned(
      [0.275, 1.0, 0.29, 1.04, 0.275, 1.08].map((n) => n * s),
      12,
    ),
    E,
    trs(0, 0, 0, 0, 0, 0, 1, 1, 0.8),
    J_SPINE,
  );
  p.add(box({ size: [0.05 * s, 0.42 * s, 0.05 * s] }), E, trs(0, 1.3 * s, 0.26 * s, -0.1), J_SPINE);
  p.add(
    turned(
      [0.2, 1.54, 0.19, 1.62, 0.215, 1.67].map((n) => n * s),
      10,
    ),
    E,
    undefined,
    J_SPINE,
  );
  // Pauldrons: two great lames a side under a tall curved spike, the widest thing about it.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    p.add(
      lame(0.2 * s, 0.1 * s, 12),
      P,
      trs(side * (shX + 0.04 * s), shY + 0.02 * s, 0, 0, 0, side * -0.4, 1.1, 1, 1.15),
      J_SPINE,
    );
    p.add(
      lame(0.165 * s, 0.085 * s, 10),
      E,
      trs(side * (shX + 0.14 * s), shY - 0.09 * s, 0, 0, 0, side * -0.9, 1, 1, 1.2),
      arm,
    );
    const sx = side * (shX + 0.06 * s);
    seg(
      p,
      E,
      [sx, shY + 0.12 * s, 0],
      [sx + side * 0.14 * s, shY + 0.36 * s, -0.02 * s],
      0.075 * s,
      0.05 * s,
      J_SPINE,
      6,
    );
    seg(
      p,
      E,
      [sx + side * 0.14 * s, shY + 0.36 * s, -0.02 * s],
      [sx + side * 0.17 * s, shY + 0.66 * s, -0.08 * s],
      0.05 * s,
      0,
      J_SPINE,
      6,
    );
  }
  // A torn cape hung between the pauldrons, narrower than they are, in long tongues: the legs
  // and the arms stay in view from behind, and the pale edge of every plate around it.
  const capeTop = shY + 0.02 * s;
  const capeAt = (u: number, v: number, o: number[]): void => {
    const th = (u - 0.5) * (1.7 + 0.5 * v);
    const pleat = Math.cos(u * PI * 8) * 0.05 * s * Math.min(1, v * 1.5);
    const r = (0.3 + 0.2 * v) * s + pleat;
    // A torn hem: long and short tongues of cloth.
    const torn = (0.5 + 0.5 * Math.sin(u * 23.0 + 1.3)) * 0.34 * s * v * v;
    o[0] = Math.sin(th) * r;
    o[1] = capeTop - (capeTop - 0.2 * s) * v + torn;
    o[2] = -Math.cos(th) * r * 0.72 - (0.04 + 0.12 * v) * s;
  };
  p.cloth(
    sheet(10, 6, capeAt, (_u, v) => v),
    cloth,
    J_SPINE,
    0.3,
  );
  // Helm: a tall great helm, flat-topped, with a breathing-plate, a slit of grave-light, a pale
  // brow band and two great horns that sweep out and up. Its outline is the horns.
  const hy = 1.76 * s;
  p.add(
    turned(
      [0.15, -0.17, 0.175, -0.1, 0.18, 0.08, 0.165, 0.2, 0.12, 0.27, 0, 0.29].map((n) => n * s),
      10,
    ),
    P,
    trs(0, hy, 0, 0, 0, 0, 1, 1, 1.08),
    J_HEAD,
  );
  p.add(
    turned(
      [0.185, 0.07, 0.19, 0.1, 0.18, 0.13].map((n) => n * s),
      10,
    ),
    E,
    trs(0, hy, 0, 0, 0, 0, 1, 1, 1.08),
    J_HEAD,
  );
  p.add(box({ size: [0.04 * s, 0.3 * s, 0.05 * s] }), E, trs(0, hy - 0.02 * s, 0.185 * s), J_HEAD);
  p.add(box({ size: [0.26 * s, 0.05 * s, 0.04 * s] }), D, trs(0, hy + 0.03 * s, 0.18 * s), J_HEAD);
  p.add(
    box({ size: [0.22 * s, 0.03 * s, 0.03 * s] }),
    GLOW.graveLight,
    trs(0, hy + 0.03 * s, 0.195 * s),
    J_HEAD,
    1.4,
  );
  for (const side of [1, -1]) {
    const bx = side * 0.15 * s;
    const by = hy + 0.14 * s;
    const h1: V3 = [bx + side * 0.26 * s, by + 0.06 * s, -0.04 * s];
    const h2: V3 = [bx + side * 0.43 * s, by + 0.3 * s, -0.1 * s];
    const h3: V3 = [bx + side * 0.4 * s, by + 0.72 * s, -0.2 * s];
    seg(p, horn, [bx, by, 0], h1, 0.095 * s, 0.08 * s, J_HEAD, 6);
    seg(p, horn, h1, h2, 0.08 * s, 0.058 * s, J_HEAD, 6);
    seg(p, horn, h2, h3, 0.058 * s, 0, J_HEAD, 6);
    p.add(ball(0.082 * s, 1), horn, trs(h1[0], h1[1], h1[2]), J_HEAD);
    p.add(ball(0.06 * s, 1), horn, trs(h2[0], h2[1], h2[2]), J_HEAD);
  }
  // Arms: mail, a spiked couter, a heavy vambrace, a pale gauntlet.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    const ex = x + side * 0.03 * s;
    seg(p, D, [x, shY, 0], [ex, elY, 0], 0.1 * s, 0.085 * s, arm, 8);
    p.add(ball(0.098 * s, 2), E, trs(ex, elY, -0.01 * s), fore);
    seg(
      p,
      E,
      [ex, elY, -0.06 * s],
      [ex + side * 0.03 * s, elY + 0.03 * s, -0.24 * s],
      0.05 * s,
      0,
      fore,
      5,
    );
    seg(p, P, [ex, elY - 0.02 * s, 0], [ex, wrY + 0.05 * s, 0], 0.1 * s, 0.08 * s, fore, 8);
    seg(p, E, [ex, wrY + 0.1 * s, 0], [ex, wrY - 0.01 * s, 0], 0.08 * s, 0.115 * s, fore, 8);
    p.add(ball(0.095 * s, 1), P, trs(ex, wrY - 0.07 * s, 0, 0, 0, 0, 1, 1.15, 1.05), fore);
  }
  // The greatsword in the right hand, carried upright at the shoulder: a tall pale blade with a
  // line of grave-light down it, the highest thing in the crowd. `reach` brings it down ahead.
  const gx = -shX - 0.03 * s;
  const gy = wrY - 0.06 * s;
  // The rest pose points the blade forward and up; the bent arm then stands it upright.
  const bdY = 0.41;
  const bdZ = 0.91;
  const along = (d: number): V3 => [gx, gy + bdY * d * s, 0.02 * s + bdZ * d * s];
  const h0 = along(-0.2);
  const h1 = along(0.16);
  const tip = along(1.72);
  p.add(
    box({ size: [0.05 * s, 1, 0.05 * s] }),
    lin(SURFACE.leather),
    limb(h0[0], h0[1], h0[2], h1[0], h1[1], h1[2]),
    J_FORE_R,
  );
  p.add(ball(0.06 * s, 0), E, trs(h0[0], h0[1], h0[2]), J_FORE_R);
  p.add(box({ size: [0.5 * s, 0.07 * s, 0.08 * s] }), E, trs(h1[0], h1[1], h1[2], -1.15), J_FORE_R);
  p.add(
    box({ size: [0.23 * s, 1, 0.035 * s] }),
    lin(SURFACE.steelDark),
    limb(h1[0], h1[1], h1[2], tip[0], tip[1], tip[2]),
    J_FORE_R,
  );
  const f0 = along(0.2);
  const f1 = along(1.6);
  p.add(
    box({ size: [0.05 * s, 1, 0.05 * s] }),
    GLOW.graveLight,
    limb(f0[0], f0[1], f0[2], f1[0], f1[1], f1[2]),
    J_FORE_R,
    0.55,
  );
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: 0.06, swing: 0.03, freq: 2, roll: 0.05, idle: 0.03 },
    { pivot: [0, 1.6 * s, 0], parent: J_SPINE, base: 0.1, idle: 0.08 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.1,
      swing: 0.25,
      phase: PI,
      reach: -0.5,
      idle: 0.05,
      rollBase: 0.12,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.2,
      swing: 0.06,
      phase: 0,
      reach: 0.15,
      idle: 0.03,
      rollBase: -0.12,
    },
    ...legJoints(hipY, hipX, 0.4),
    { pivot: [0, 0, 0] },
    { pivot: [shX + 0.03 * s, elY, 0], parent: J_ARM_L, base: -0.3, idle: 0.05 },
    { pivot: [-shX - 0.03 * s, elY, 0], parent: J_ARM_R, base: -1.2, reach: 1.15, idle: 0.03 },
    ...shinJoints(kneeY, hipX, 0.5),
  ];
  return {
    name: 'grave-knight',
    geometry: bake(p.build(), KIND_HEIGHT[3], 0.45, 0.15),
    joints,
    look: {
      glow: GLOW.graveLight,
      edge: GLOW.ash,
      height: KIND_HEIGHT[3],
      roughness: 0.7,
      metallic: 0.1,
      rim: 0.5,
      cap: 0.75,
      fill: 0.12,
      cloth: [0.1, 0.5, 0.05, 0.12],
      ground: 0.2,
    },
    height: KIND_HEIGHT[3],
    // Two steps to a stride, each as long as the leg's swing carries the foot.
    stride: 4 * hipY * Math.sin(0.4),
  };
}

// --------------------------------------------------------------- bell-eater --

export function bellEaterBody(): Body {
  const p = new Parts(true);
  const B = lin(SURFACE.boneOld);
  const Bd = mul(lin(SURFACE.boneDark), 0.8);
  const hide = lin(SURFACE.shroudDark);
  const bronze = mul(lin(SURFACE.bronze), 1.25);
  const hipY = 1.9;
  const kneeY = 1.0;
  const shY = 4.0;
  const shX = 1.15;
  // Legs: short and thick, bent forward at the knee.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * 0.6;
    bone(p, B, [x, hipY + 0.1, -0.05], [x * 1.15, kneeY - 0.08, 0.38], 0.36, 0.3, leg);
    bone(p, B, [x * 1.15, kneeY + 0.1, 0.36], [x * 1.15, 0.08, -0.05], 0.27, 0.24, shin);
    // A kneecap spur, and a long splayed foot.
    seg(p, Bd, [x * 1.15, kneeY, 0.55], [x * 1.2, kneeY + 0.2, 0.95], 0.15, 0, shin, 5);
    p.add(ball(0.34, 2), Bd, trs(x * 1.15, 0.14, 0.22, 0, 0, 0, 1.0, 0.42, 1.7), shin);
    for (let f = -1; f <= 1; f++) {
      seg(p, B, [x * 1.15 + f * 0.2, 0.16, 0.6], [x * 1.15 + f * 0.3, 0.02, 1.0], 0.1, 0, shin, 5);
    }
  }
  p.add(ball(0.75, 2), Bd, trs(0, hipY + 0.1, -0.05, 0, 0, 0, 1.15, 0.6, 0.85), J_STILL);
  // The back: one dark hump from hips to shoulders. The ribs stand pale against it.
  p.add(ball(1.0, 2), hide, trs(0, 3.15, -0.42, 0.2, 0, 0, 1.12, 1.35, 0.72), J_SPINE);
  const ribs = [0.8, 0.96, 1.06, 1.08, 0.98];
  for (let i = 0; i < ribs.length; i++) {
    p.add(
      torus({ radius: ribs[i], tube: 0.13, segments: [6, 18] }),
      B,
      trs(0, 2.4 + i * 0.36, 0.08, 0.15, 0, 0, 1, 1, 0.82),
      J_SPINE,
    );
  }
  seg(p, B, [-shX, shY, 0], [shX, shY, 0], 0.28, 0.28, J_SPINE, 9);
  // The spine: a ridge of pale spikes over the dark hump, so its back is as plain as its face.
  // Between them the hide is split, and the splits burn with grave-light when it is enraged.
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const y = 2.25 + f * 1.95;
    const z = -1.02 - Math.sin(f * PI) * 0.3 + f * 0.25;
    const len = 0.75 + Math.sin(f * PI) * 0.75;
    seg(p, B, [0, y, z + 0.25], [0, y + len * 0.55, z - len * 0.8], 0.2, 0, J_SPINE, 6);
    if (i < 5) {
      p.add(
        box({ size: [0.1, 0.34, 0.08] }),
        lin(SURFACE.socket),
        trs(0, y + 0.2, z - 0.02 + 0.03 * i, 0.25),
        J_SPINE,
        10.9,
      );
    }
  }
  // Its grave-cloth, still on its shoulders: a torn mantle down each side of the spine. It gives
  // the back a mass, and it trails and lifts when the thing moves.
  for (const side of [1, -1]) {
    const mantle = sheet(
      5,
      5,
      (u, v, o) => {
        const torn = (0.5 + 0.5 * Math.sin(u * 19 + side * 2)) * 0.9 * v * v;
        const out = 0.16 + u * 1.25;
        o[0] = side * out;
        o[1] = shY + 0.3 - 0.35 * u * u - v * (2.9 - torn);
        o[2] =
          -0.75 -
          0.5 * Math.cos(u * 1.4) * (0.4 + 0.6 * Math.sin(v * 2.2)) -
          0.2 * v +
          Math.cos(u * PI * 5) * 0.09 * v;
      },
      (_u, v) => v * 0.8,
    );
    p.cloth(mantle, mul(hide, 2.4), J_SPINE, 0.3);
  }
  // Rags of its shroud hang from the arms and trail.
  for (const side of [1, -1]) {
    const rag = sheet(
      3,
      4,
      (u, v, o) => {
        const torn = (0.5 + 0.5 * Math.sin(u * 17 + side)) * 0.5 * v;
        o[0] = side * (shX * (0.75 + 0.55 * u) + 0.1 * v);
        o[1] = shY - 0.15 - u * 0.8 - v * (1.5 - torn);
        o[2] = -0.3 - 0.25 * v;
      },
      (_u, v) => v,
    );
    p.cloth(rag, hide, J_SPINE, 0.3);
  }
  // The bell, swinging inside the ribs on its own joint, pale light inside its mouth.
  const kb = 1.3;
  const bellY = 2.85;
  const bellZ = 0.5;
  const bell = lathe(
    [0.0, 0.7, 0.26, 0.68, 0.42, 0.5, 0.5, 0.15, 0.56, -0.2, 0.72, -0.52, 0.74, -0.6, 0.6, -0.58],
    { segments: 14 },
  );
  p.add(bell, bronze, trs(0, bellY, bellZ, 0, 0, 0, kb, kb, kb), J_EXTRA);
  p.add(
    turned([0.745, -0.62, 0.77, -0.56, 0.745, -0.5], 14),
    mul(bronze, 1.5),
    trs(0, bellY, bellZ, 0, 0, 0, kb, kb, kb),
    J_EXTRA,
  );
  p.add(
    ball(0.5 * kb, 1),
    GLOW.graveLight,
    trs(0, bellY - 0.5 * kb, bellZ, 0, 0, 0, 1, 0.3, 1),
    J_EXTRA,
    0.9,
  );
  // Cracks down the bell: dark lines at rest, split open and burning when it is enraged.
  for (let c = 0; c < 5; c++) {
    const a = (c / 5) * PI * 2 + 0.4;
    const top: V3 = [
      Math.sin(a) * 0.45 * kb,
      bellY + (0.4 - (c % 2) * 0.2) * kb,
      bellZ + Math.cos(a) * 0.45 * kb,
    ];
    const mid: V3 = [
      Math.sin(a + 0.25) * 0.6 * kb,
      bellY - 0.05 * kb,
      bellZ + Math.cos(a + 0.25) * 0.6 * kb,
    ];
    const low: V3 = [
      Math.sin(a - 0.1) * 0.74 * kb,
      bellY - 0.55 * kb,
      bellZ + Math.cos(a - 0.1) * 0.74 * kb,
    ];
    for (const [q0, q1] of [
      [top, mid],
      [mid, low],
    ] as const) {
      p.add(
        box({ size: [0.07, 1, 0.07] }),
        lin(SURFACE.socket),
        limb(q0[0], q0[1], q0[2], q1[0], q1[1], q1[2]),
        J_EXTRA,
        11.6,
      );
    }
  }
  p.add(ball(0.2, 1), lin(SURFACE.iron), trs(0, bellY - 0.72 * kb, bellZ), J_EXTRA);
  seg(p, lin(SURFACE.iron), [0, 3.85, 0.25], [0, bellY + 0.68 * kb, bellZ], 0.07, 0.07, J_EXTRA, 5);
  // Skull: long, horned, jaw hanging open, pale eyes.
  const hy = 4.45;
  p.add(ball(0.6, 2), B, trs(0, hy + 0.05, 0.35, 0, 0, 0, 1, 0.88, 1.1), J_HEAD);
  // A long muzzle, a brow ridge over the sockets, and a jaw hanging open with its teeth.
  seg(p, B, [0, hy - 0.08, 0.6], [0, hy - 0.25, 1.4], 0.42, 0.26, J_HEAD, 8);
  p.add(ball(0.3, 2), B, trs(0, hy + 0.22, 0.86, 0.45, 0, 0, 1.7, 0.4, 0.8), J_HEAD);
  seg(p, Bd, [0, hy - 0.5, 0.35], [0, hy - 0.85, 1.25], 0.3, 0.2, J_HEAD, 7);
  for (let i = 0; i < 5; i++) {
    for (const sx of [-1, 1]) {
      const tz = 0.8 + i * 0.13;
      seg(p, B, [sx * 0.2, hy - 0.42, tz], [sx * 0.2, hy - 0.62, tz + 0.02], 0.05, 0, J_HEAD, 4);
      seg(
        p,
        B,
        [sx * 0.17, hy - 0.72, tz + 0.1],
        [sx * 0.17, hy - 0.5, tz + 0.1],
        0.05,
        0,
        J_HEAD,
        4,
      );
    }
  }
  for (const sx of [-1, 1]) {
    p.add(ball(0.17, 1), lin(SURFACE.socket), trs(sx * 0.27, hy + 0.08, 0.86), J_HEAD);
    p.add(ball(0.085, 1), GLOW.graveLight, trs(sx * 0.27, hy + 0.08, 0.98), J_HEAD, 2);
    // Horns in three sweeps: out, up, and curling forward at the tip.
    const h1: V3 = [sx * 1.0, hy + 0.5, 0.05];
    const h2: V3 = [sx * 1.5, hy + 1.05, -0.3];
    const h3: V3 = [sx * 1.45, hy + 1.75, -0.2];
    seg(p, B, [sx * 0.35, hy + 0.25, 0.3], h1, 0.26, 0.2, J_HEAD, 7);
    seg(p, B, h1, h2, 0.2, 0.14, J_HEAD, 7);
    seg(p, B, h2, h3, 0.14, 0, J_HEAD, 7);
    p.add(ball(0.2, 1), B, trs(h1[0], h1[1], h1[2]), J_HEAD);
    p.add(ball(0.14, 1), B, trs(h2[0], h2[1], h2[2]), J_HEAD);
  }
  // Long arms that reach the ground, with great claws.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    // The shoulder blade: a ridged plate of bone over the joint, with two spurs standing off it.
    p.add(
      lame(0.5, 0.3, 10),
      Bd,
      trs(x * 1.04, shY + 0.06, -0.05, 0, 0, side * -0.55, 1, 1, 1.25),
      J_SPINE,
    );
    seg(p, B, [x * 1.1, shY + 0.2, -0.1], [x * 1.55, shY + 0.95, -0.35], 0.17, 0, J_SPINE, 6);
    seg(p, B, [x * 1.25, shY + 0.05, 0.1], [x * 1.85, shY + 0.45, 0.05], 0.13, 0, J_SPINE, 6);
    bone(p, B, [x, shY + 0.05, 0], [x * 1.3, 2.38, 0.2], 0.3, 0.25, arm);
    bone(p, B, [x * 1.3, 2.62, 0.2], [x * 1.3, 0.7, 0.3], 0.23, 0.27, fore);
    // An elbow spur behind.
    seg(p, Bd, [x * 1.3, 2.5, 0.05], [x * 1.36, 2.75, -0.5], 0.14, 0, fore, 5);
    p.add(ball(0.3, 2), Bd, trs(x * 1.3, 0.72, 0.34, 0, 0, 0, 1.2, 0.55, 1.3), fore);
    for (let f = -1; f <= 1; f++) {
      seg(
        p,
        Bd,
        [x * 1.3 + f * 0.16, 0.8, 0.3],
        [x * 1.3 + f * 0.26, 0.05, 0.85],
        0.13,
        0,
        fore,
        5,
      );
    }
  }
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: 0.45, swing: 0.05, freq: 2, roll: 0.06, idle: 0.05 },
    { pivot: [0, hy - 0.2, 0.2], parent: J_SPINE, base: -0.45, idle: 0.12, reach: -0.25 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.55,
      swing: 0.4,
      phase: PI,
      reach: -0.9,
      idle: 0.06,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.55,
      swing: 0.4,
      phase: 0,
      reach: -0.9,
      idle: 0.06,
    },
    ...legJoints(hipY, 0.6, 0.35),
    {
      pivot: [0, 3.8, 0.2],
      parent: J_SPINE,
      base: -0.4,
      swing: 0.35,
      freq: 1,
      idle: 0.25,
      roll: 0.15,
    },
    { pivot: [shX * 1.3, 2.5, 0.2], parent: J_ARM_L, base: 0.25, idle: 0.05, reach: -0.4 },
    { pivot: [-shX * 1.3, 2.5, 0.2], parent: J_ARM_R, base: 0.25, idle: 0.05, reach: -0.4 },
    ...shinJoints(kneeY, 0.69, 0.4),
  ];
  // Enraged it rears up off its knuckles, throws its head back and its arms wide, and the bell
  // swings hard: a different outline, not a different colour.
  const charged = joints.map((j) => ({ ...j }));
  Object.assign(charged[J_SPINE], { base: 0.16, idle: 0.09, roll: 0.14, swing: 0.09 });
  Object.assign(charged[J_HEAD], { base: -0.75, idle: 0.22 });
  Object.assign(charged[J_ARM_L], { base: -0.95, rollBase: 0.5, idle: 0.16, swing: 0.55 });
  Object.assign(charged[J_ARM_R], { base: -0.95, rollBase: -0.5, idle: 0.16, swing: 0.55 });
  Object.assign(charged[J_FORE_L], { base: -0.55, idle: 0.2 });
  Object.assign(charged[J_FORE_R], { base: -0.55, idle: 0.2 });
  Object.assign(charged[J_EXTRA], { swing: 0.9, idle: 0.75, roll: 0.4 });
  // Built at 5.6 m: two and a half Wardens. The Warden shows through it when it stands over him.
  const k = KIND_HEIGHT[4] / 5.6;
  const geometry = scaled(bake(p.build(), 5.6, 0.4, 0.15), joints, k);
  for (const j of charged) j.pivot = [j.pivot[0] * k, j.pivot[1] * k, j.pivot[2] * k];
  return {
    name: 'bell-eater',
    geometry,
    joints,
    chargedJoints: charged,
    look: {
      glow: GLOW.graveLight,
      edge: GLOW.ash,
      height: KIND_HEIGHT[4],
      roughness: 1,
      rim: 0.42,
      cap: 0.8,
      fill: 0.1,
      cloth: [0.1, 0.6, 0.07, 0.1],
      ground: 0.25,
      chargeGlow: 3,
    },
    height: KIND_HEIGHT[4],
    stride: 2.6 * k,
  };
}

// ---------------------------------------------------------------- the warden --

/**
 * The Warden, read from above at 40 to 100 px, from every side. The rule for him is that no
 * facing shows one colour only: pale steel and his violet are both in view whichever way he
 * turns (`hero.test.ts` counts them).
 *
 * - Front: a beaked helm with a lit sight, layered pauldrons, a breastplate, a violet tabard,
 *   the heater shield with his device on the left, the long bright sword on the right.
 * - Back: the violet cape hangs between the pauldrons and is narrower than they are, so the
 *   helm, both shoulders, both arms, the shield's rim, the sword and the greaves below its hem
 *   stay steel around it. A pale braid edges the hem.
 * - Above all of it: the plume on the helm and the pennon on his back-standard, both violet,
 *   both streaming when he runs.
 */
export function wardenBody(): Body {
  const p = new Parts(true);
  // He carries a strong light of his own, so his steel is painted at two thirds of its value:
  // under that light it comes up pale, with room left above it for the form to show.
  const S = mul(lin(SURFACE.steel), 0.4);
  const Sd = mul(lin(SURFACE.steelDark), 0.36);
  const M = mul(lin(SURFACE.mail), 0.4);
  const dark = lin(SURFACE.pitch);
  const leather = lin(SURFACE.leather);
  const cloak = HERO.cloak;
  const cloakD = HERO.cloakDark;
  const cloakL = HERO.cloakLight;
  const hipY = 0.98;
  const kneeY = 0.53;
  const shY = 1.5;
  const shX = 0.3;
  const elY = 1.22;
  const wrY = 0.97;
  const hipX = 0.14;
  const legSwing = 0.62;

  // Legs: mail at the thigh under a long cuisse, a winged knee, a turned greave, a pointed foot.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, M, [x, hipY, 0], [x, kneeY, 0], 0.105, 0.085, leg, 8);
    p.add(ball(0.1, 2), S, trs(x + side * 0.012, 0.77, 0.03, 0, 0, 0, 1.04, 2.1, 0.95), leg);
    p.add(ball(0.088, 2), S, trs(x, kneeY, 0.045, 0, 0, 0, 1, 1.05, 0.95), shin);
    p.add(box({ size: [0.018, 0.1, 0.11] }), Sd, trs(x + side * 0.09, kneeY, 0.0), shin);
    p.add(
      turned([0.075, 0.08, 0.09, 0.2, 0.108, 0.35, 0.1, 0.44, 0.082, 0.5], 9),
      S,
      trs(x, 0, -0.005, 0, 0, 0, 1, 1, 1.12),
      shin,
    );
    p.add(ball(0.086, 2), Sd, trs(x, 0.06, 0.06, 0, 0, 0, 1, 0.68, 1.6), shin);
    seg(p, S, [x, 0.062, 0.12], [x, 0.03, 0.3], 0.074, 0.014, shin, 7);
  }
  // Hips: a flared skirt of plates with a dark band, a belt, and his tabard hanging in front.
  p.add(
    turned([0.3, 0.76, 0.292, 0.83, 0.225, 1.05], 12),
    S,
    trs(0, 0, 0, 0, 0, 0, 1, 1, 0.82),
    J_STILL,
  );
  p.add(turned([0.31, 0.745, 0.303, 0.785], 12), M, trs(0, 0, 0, 0, 0, 0, 1, 1, 0.82), J_STILL);
  p.add(
    turned([0.232, 1.03, 0.243, 1.07, 0.232, 1.11], 12),
    leather,
    trs(0, 0, 0, 0, 0, 0, 1, 1, 0.82),
    J_SPINE,
  );
  p.add(box({ size: [0.085, 0.075, 0.03] }), S, trs(0, 1.07, 0.2), J_SPINE);
  const tabard = sheet(
    2,
    4,
    (u, v, o) => {
      // Cut to a point at the bottom.
      const cutY = 0.12 * (1 - Math.abs(u * 2 - 1)) * v;
      o[0] = (u - 0.5) * 0.23 * (1 - 0.1 * v);
      o[1] = 1.04 - v * 0.47 - cutY;
      o[2] = 0.215 + 0.055 * Math.sin(v * PI * 0.6);
    },
    (_u, v) => v * 0.16,
  );
  p.cloth(tabard, cloak, J_STILL, 0.12);
  // Breast and back: one turned shell, narrow at the waist, deep at the chest, closing to the
  // collar. Under the collar a dark gorget: the gap that makes the helm a head and not a lump.
  p.add(
    turned([0.2, 1.08, 0.222, 1.17, 0.268, 1.33, 0.272, 1.41, 0.235, 1.49, 0.15, 1.535], 14),
    S,
    trs(0, 0, 0.005, 0, 0, 0, 1, 1, 0.76),
    J_SPINE,
  );
  // A keel down the breastplate, and his colour on it.
  p.add(box({ size: [0.03, 0.3, 0.05] }), Sd, trs(0, 1.3, 0.19, -0.08), J_SPINE);
  p.add(turned([0.135, 1.5, 0.118, 1.6], 10), M, undefined, J_SPINE);
  // Pauldrons: three lames a side, stepping down and out over the arm, wider than the hips.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    p.add(
      lame(0.17, 0.1, 12),
      S,
      trs(side * (shX + 0.03), shY + 0.01, 0, 0, 0, side * -0.38, 1.1, 1, 1.2),
      J_SPINE,
    );
    p.add(
      lame(0.145, 0.085, 10),
      S,
      trs(side * (shX + 0.105), shY - 0.07, 0, 0, 0, side * -0.8, 1.05, 1, 1.2),
      arm,
    );
    p.add(
      lame(0.125, 0.075, 10),
      Sd,
      trs(side * (shX + 0.14), shY - 0.16, 0, 0, 0, side * -1.1, 1, 1, 1.15),
      arm,
    );
    // A standing guard at the neck edge of each: it catches the light from behind.
    p.add(
      box({ size: [0.022, 0.085, 0.24] }),
      S,
      trs(side * (shX - 0.085), shY + 0.115, 0, 0, 0, side * 0.35),
      J_SPINE,
    );
  }
  // The cape: pinned across the shoulders under the pauldrons, narrower than they are, falling
  // to the calf. It is cloth: the rig trails it behind him when he runs and ripples it.
  const capeTop = shY + 0.01;
  const capeHem = 0.42;
  const braid = 0.9;
  const capeAt = (u: number, v: number, o: number[]): void => {
    // Gathered at the neck, it opens as it falls, in five deep folds.
    const th = (u - 0.5) * (1.5 + 0.35 * v);
    const pleat = Math.cos(u * PI * 10) * 0.045 * Math.min(1, v * 1.6);
    const r = 0.24 + 0.13 * v + pleat;
    o[0] = Math.sin(th) * r;
    // Swallow-tailed: two points, cut up the middle, so his legs show between them.
    const tail = Math.abs(Math.abs(u - 0.5) * 4 - 1);
    o[1] = capeTop + (capeHem - capeTop) * v * (1 - 0.3 * tail * tail);
    o[2] = -Math.cos(th) * r * 0.8 - 0.03 - 0.1 * v;
  };
  p.cloth(
    sheet(
      10,
      6,
      (u, v, o) => capeAt(u, v * braid, o),
      (_u, v) => v * braid,
    ),
    cloak,
    J_SPINE,
    0.3,
  );
  p.cloth(
    sheet(
      10,
      1,
      (u, v, o) => capeAt(u, braid + v * (1 - braid), o),
      (_u, v) => braid + v * (1 - braid),
    ),
    cloakL,
    J_SPINE,
  );
  // The mantle the cape hangs from: a dark yoke across the back of the neck.
  p.add(ball(0.2, 2), cloakD, trs(0, shY + 0.04, -0.13, 0.25, 0, 0, 1.3, 0.32, 0.62), J_SPINE);
  // His standard: a pole socketed at his back, off his left shoulder so the plume is clear of
  // it, and a long pennon that hangs out behind and streams when he runs.
  const px = 0.13;
  const pz = -0.2;
  const poleTop = 2.6;
  seg(p, Sd, [px, 1.1, pz + 0.04], [px, poleTop, pz], 0.026, 0.02, J_SPINE, 6);
  p.add(ball(0.04, 1), S, trs(px, 2.18, pz), J_SPINE);
  p.add(cyl(0, 0.035, 6), S, trs(px, poleTop + 0.08, pz, 0, 0, 0, 1, 0.2, 1), J_SPINE);
  const fly = 0.86;
  const hoist = 0.4;
  const pennonAt = (u: number, v: number, o: number[]): void => {
    // u runs out along the fly, v down the hoist. It tapers to a point and sags with its weight.
    const tall = hoist * (1 - 0.86 * u);
    o[0] = px + Math.sin(u * PI * 1.6) * 0.035 * u;
    o[1] = poleTop - 0.05 - u * u * 0.2 - (v - 0.5) * tall - hoist * 0.5 * (1 - u) - 0.2 * u;
    o[2] = pz - 0.02 - u * fly;
  };
  p.cloth(
    sheet(6, 2, pennonAt, (u) => u * 0.85),
    cloak,
    J_SPINE,
    0.16,
  );
  // Helm: a turned skull drawn out to a point behind, a beaked visor, a dark sight with a line
  // of light in it, a steel comb, and a plume of his colour that runs back off the crown.
  const hy = 1.75;
  p.add(
    turned(
      [0.1, -0.165, 0.142, -0.11, 0.165, -0.02, 0.163, 0.06, 0.135, 0.135, 0.08, 0.18, 0, 0.195],
      12,
    ),
    S,
    trs(0, hy, -0.01, 0, 0, 0, 1, 1, 1.16),
    J_HEAD,
  );
  // The tail of the sallet, out over the back of the neck.
  p.add(ball(0.15, 2), S, trs(0, hy - 0.085, -0.13, -0.45, 0, 0, 0.92, 0.3, 1.05), J_HEAD);
  // The beak.
  seg(p, S, [0, hy - 0.035, 0.07], [0, hy - 0.075, 0.275], 0.128, 0.018, J_HEAD, 6);
  p.add(box({ size: [0.25, 0.03, 0.09] }), dark, trs(0, hy + 0.035, 0.14), J_HEAD);
  p.add(box({ size: [0.17, 0.012, 0.03] }), GLOW.sword, trs(0, hy + 0.035, 0.18), J_HEAD, 0.45);
  p.add(box({ size: [0.026, 0.06, 0.32] }), Sd, trs(0, hy + 0.185, -0.03, -0.1), J_HEAD);
  const plume = sheet(
    2,
    6,
    (u, v, o) => {
      // An arc up off the crown and back down behind the head, fullest in the middle.
      const a = v * 2.2;
      o[0] = (u - 0.5) * (0.05 + 0.07 * Math.sin(v * PI * 0.9));
      o[1] = hy + 0.2 + 0.3 * Math.sin(a) - 0.1 * v * v;
      o[2] = 0.04 - 0.36 * (1 - Math.cos(a)) * 0.9 - 0.1 * v;
    },
    (_u, v) => v * 0.55,
  );
  p.cloth(plume, cloak, J_HEAD, 0.14);
  // A second leaf of the plume at right angles, so it has a body from every side.
  const plumeEdge = sheet(
    1,
    6,
    (u, v, o) => {
      const a = v * 2.2;
      const fat = 0.07 + 0.15 * Math.sin(v * PI * 0.9);
      o[0] = 0;
      o[1] = hy + 0.2 + 0.3 * Math.sin(a) - 0.1 * v * v + (u - 0.5) * fat;
      o[2] = 0.04 - 0.36 * (1 - Math.cos(a)) * 0.9 - 0.1 * v - (u - 0.5) * fat * 0.6;
    },
    (_u, v) => v * 0.55,
  );
  p.cloth(plumeEdge, cloak, J_HEAD, 0.1);
  // Arms: mail above the elbow, a winged couter, a vambrace, a flared gauntlet.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    const ex = x + side * 0.03;
    seg(p, M, [x, shY, 0], [ex, elY, 0], 0.078, 0.066, arm, 8);
    p.add(ball(0.078, 2), S, trs(ex, elY, -0.01), fore);
    p.add(box({ size: [0.02, 0.1, 0.12] }), Sd, trs(ex + side * 0.075, elY, -0.01), fore);
    seg(p, S, [ex, elY - 0.02, 0], [ex, wrY + 0.05, 0], 0.08, 0.062, fore, 8);
    seg(p, Sd, [ex, wrY + 0.09, 0], [ex, wrY - 0.01, 0], 0.064, 0.09, fore, 8);
    p.add(ball(0.072, 1), M, trs(ex, wrY - 0.055, 0.005, 0, 0, 0, 1, 1.15, 1.05), fore);
  }
  // The shield on the left forearm: a heater, steel-faced with a dark rim, his device on it.
  // At rest its top points forward; the bent arm stands it up, its face out and to the sky.
  const heater = (k: number): number[] => [
    -0.21 * k,
    0.27 * k,
    -0.21 * k,
    -0.02 * k,
    -0.13 * k,
    -0.22 * k,
    0,
    -0.36 * k,
    0.13 * k,
    -0.22 * k,
    0.21 * k,
    -0.02 * k,
    0.21 * k,
    0.27 * k,
    0,
    0.31 * k,
  ];
  const tilt = 0.5;
  const face = (out: number): Float32Array => {
    // Outline x up, outline y forward, the face out to his left and tipped to the sky.
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const ox = shX + 0.115 + c * out;
    const oy = 1.09 + s * out;
    return new Float32Array([-s, 0, c, ox, c, 0, s, oy, 0, 1, 0, 0.03]);
  };
  p.add(cut(heater(1), 0.035, 0.012), Sd, face(0), J_FORE_L);
  p.add(cut(heater(0.86), 0.03, 0.01), S, face(0.02), J_FORE_L);
  p.add(cut(heater(0.5), 0.03, 0.008), cloak, face(0.036), J_FORE_L);
  p.add(ball(0.05, 1), S, face(0.06), J_FORE_L);
  // The sword in the right hand: a wheel pommel, a long grip, a wide cross, and a broad blade
  // of moon-silver that glows. The blade lies flat to the sky, so the camera sees its width.
  const gx = -shX - 0.03;
  const gy = wrY - 0.055;
  const lie = 1.66; // the blade points forward and a little down at rest; the arm raises it
  const dy = Math.cos(lie);
  const dz = Math.sin(lie);
  const on = (d: number): V3 => [gx, gy + dy * d, 0.01 + dz * d];
  const pommel = on(-0.15);
  const cross = on(0.11);
  seg(p, leather, on(-0.13), on(0.1), 0.024, 0.024, J_FORE_R, 6);
  p.add(ball(0.042, 1), S, trs(pommel[0], pommel[1], pommel[2], 0, 0, 0, 0.6, 1, 1), J_FORE_R);
  p.add(box({ size: [0.34, 0.05, 0.045] }), S, trs(cross[0], cross[1], cross[2], lie), J_FORE_R);
  for (const side of [1, -1]) {
    p.add(ball(0.032, 0), S, trs(cross[0] + side * 0.17, cross[1], cross[2] + 0.015), J_FORE_R);
  }
  const bladeLen = 1.16;
  const b0 = on(0.12);
  p.add(
    cut([-0.058, 0, 0.058, 0, 0.046, bladeLen * 0.8, 0, bladeLen, -0.046, bladeLen * 0.8], 0.02),
    GLOW.sword,
    trs(b0[0], b0[1], b0[2], lie),
    J_FORE_R,
    0.9,
  );
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    {
      pivot: [0, hipY, 0],
      base: 0.03,
      swing: 0.035,
      freq: 2,
      roll: 0.05,
      idle: 0.02,
      reach: 0.17,
    },
    { pivot: [0, 1.58, 0], parent: J_SPINE, base: 0.0, idle: 0.05, reach: -0.13 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.1,
      swing: 0.14,
      phase: PI,
      idle: 0.03,
      rollBase: 0.3,
      reach: -0.12,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.2,
      swing: 0.26,
      phase: 0,
      reach: 0.3,
      idle: 0.04,
      rollBase: -0.38,
    },
    ...legJoints(hipY, hipX, legSwing),
    { pivot: [0, 0, 0] },
    { pivot: [shX + 0.03, elY, 0], parent: J_ARM_L, base: -1.0, idle: 0.04, reach: -0.2 },
    {
      pivot: [-shX - 0.03, elY, 0],
      parent: J_ARM_R,
      base: -0.6,
      swing: 0.16,
      phase: -PI / 3,
      reach: -0.1,
      idle: 0.05,
    },
    ...shinJoints(kneeY, hipX, 0.95),
  ];
  // Built at 1.9 m and scaled up: a head taller than a shambler, so he is found by size too.
  const k = WARDEN_HEIGHT / 1.9;
  return {
    name: 'warden',
    geometry: scaled(bake(p.build(), 1.9, 0.55, 0.22), joints, k),
    joints,
    look: {
      glow: GLOW.sword,
      edge: GLOW.ash,
      height: WARDEN_HEIGHT,
      roughness: 0.62,
      metallic: 0.1,
      rim: 0.42,
      cap: 0.97,
      cloth: [0.05 * k, 0.34 * k, 0.035 * k, 0.12 * k],
      hero: true,
      ground: 0.12,
      fill: 0.14,
    },
    height: WARDEN_HEIGHT,
    // Two steps to a stride, each as long as the leg's swing carries the foot along the ground.
    stride: 4 * hipY * Math.sin(legSwing) * k,
  };
}

/** Bodies in `ENEMY_KINDS` order. */
export function deadBodies(): Body[] {
  return [shamblerBody(), wraithBody(), bruteBody(), graveKnightBody(), bellEaterBody()];
}
