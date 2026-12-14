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
  type Geometry,
  icosphere,
  lathe,
  torus,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import { limb, Parts, sheet, trs } from './geo';
import { GLOW, HERO, lin, type Rgb, SURFACE } from './palette';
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
export const KIND_HEIGHT = [1.7, 2.3, 2.5, 3.1, 4.5] as const;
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
  const P = lin(SURFACE.plate);
  const E = lin(SURFACE.plateEdge);
  const cloth = lin(SURFACE.cloth);
  const horn = lin(SURFACE.bone);
  const hipY = 0.95 * s;
  const kneeY = 0.52 * s;
  const shY = 1.5 * s;
  const shX = 0.33 * s;
  const elY = 1.2 * s;
  const wrY = 0.93 * s;
  const hipX = 0.15 * s;
  // Legs: heavy greaves and sabatons.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, P, [x, hipY, 0], [x, kneeY, 0], 0.13 * s, 0.11 * s, leg, 7);
    p.add(ball(0.11 * s, 1), E, trs(x, kneeY, 0.04 * s), shin);
    seg(p, P, [x, kneeY, 0], [x, 0.04 * s, 0], 0.105 * s, 0.11 * s, shin, 7);
    p.add(ball(0.12 * s, 1), P, trs(x, 0.06 * s, 0.09 * s, 0, 0, 0, 1, 0.55, 1.3), shin);
  }
  // A skirt of plates.
  p.add(
    cyl(0.27 * s, 0.4 * s, 8),
    P,
    trs(0, hipY - 0.05 * s, 0, 0, PI / 8, 0, 1, 0.42 * s, 0.85),
    J_STILL,
  );
  // Torso: a broad breastplate tapering to the waist, a pale ridge down it, a gorget.
  p.add(
    cyl(0.36 * s, 0.25 * s, 8),
    P,
    trs(0, 1.27 * s, 0, 0, PI / 8, 0, 1, 0.5 * s, 0.76),
    J_SPINE,
  );
  p.add(
    box({ size: [0.06 * s, 0.42 * s, 0.05 * s] }),
    E,
    trs(0, 1.28 * s, 0.24 * s, -0.12),
    J_SPINE,
  );
  p.add(cyl(0.15 * s, 0.2 * s, 8), E, trs(0, 1.55 * s, 0, 0, 0, 0, 1, 0.12 * s, 1), J_SPINE);
  // Pauldrons, each with one tall spike.
  for (const side of [1, -1]) {
    p.add(ball(0.2 * s), E, trs(side * shX, shY + 0.04 * s, 0, 0, 0, 0, 1.15, 0.78, 1.08), J_SPINE);
    p.add(
      cyl(0, 0.07 * s, 5),
      P,
      trs(side * (shX + 0.1 * s), shY + 0.24 * s, -0.02 * s, 0, 0, side * -0.5, 1, 0.34 * s, 1),
      J_SPINE,
    );
  }
  // A long cape from the shoulders, widening to the hem: the back view is one dark shape.
  const capeTop = shY + 0.02 * s;
  const cape = sheet(
    8,
    6,
    (u, v, o) => {
      const th = (u - 0.5) * 2.9;
      const r = (0.33 + 0.26 * v) * s;
      // A torn hem: long and short tongues of cloth.
      const torn = (0.5 + 0.5 * Math.sin(u * 23.0 + 1.3)) * 0.2 * s * v * v;
      o[0] = Math.sin(th) * r;
      o[1] = capeTop - (capeTop - 0.22 * s) * v + torn;
      o[2] = -Math.cos(th) * r * (0.6 + 0.25 * v) - (0.04 + 0.1 * v) * s;
    },
    (_u, v) => v,
  );
  p.cloth(cape, cloth, J_SPINE, 0.3);
  // Helm: a tall barrel, a slit of grave-light, two great pale horns.
  const hy = 1.76 * s;
  p.add(cyl(0.16 * s, 0.17 * s, 8), P, trs(0, hy, 0, 0, PI / 8, 0, 1, 0.34 * s, 1), J_HEAD);
  p.add(ball(0.16 * s), P, trs(0, hy + 0.16 * s, 0, 0, 0, 0, 1, 0.6, 1), J_HEAD);
  p.add(
    box({ size: [0.22 * s, 0.035 * s, 0.03 * s] }),
    GLOW.graveLight,
    trs(0, hy + 0.04 * s, 0.155 * s),
    J_HEAD,
    1.4,
  );
  for (const side of [1, -1]) {
    const bx = side * 0.14 * s;
    const by = hy + 0.12 * s;
    seg(
      p,
      horn,
      [bx, by, 0],
      [bx + side * 0.3 * s, by + 0.14 * s, -0.05 * s],
      0.085 * s,
      0.06 * s,
      J_HEAD,
      5,
    );
    seg(
      p,
      horn,
      [bx + side * 0.3 * s, by + 0.14 * s, -0.05 * s],
      [bx + side * 0.4 * s, by + 0.62 * s, -0.2 * s],
      0.06 * s,
      0,
      J_HEAD,
      5,
    );
  }
  // Arms: rerebrace, vambrace, gauntlet.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    const ex = x + side * 0.03 * s;
    seg(p, P, [x, shY, 0], [ex, elY, 0], 0.1 * s, 0.09 * s, arm, 7);
    p.add(ball(0.095 * s, 0), E, trs(ex, elY, 0), fore);
    seg(p, P, [ex, elY, 0], [ex, wrY, 0], 0.085 * s, 0.1 * s, fore, 7);
    p.add(ball(0.11 * s, 0), E, trs(ex, wrY - 0.06 * s, 0), fore);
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
    box({ size: [0.19 * s, 1, 0.035 * s] }),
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
    geometry: p.build(),
    joints,
    look: {
      glow: GLOW.graveLight,
      edge: GLOW.ash,
      height: KIND_HEIGHT[3],
      roughness: 0.8,
      metallic: 0.1,
      rim: 0.3,
      cloth: [0.1, 0.5, 0.05, 0.12],
      ground: 0.35,
    },
    height: KIND_HEIGHT[3],
    stride: 1.9,
  };
}

// --------------------------------------------------------------- bell-eater --

export function bellEaterBody(): Body {
  const p = new Parts(true);
  const B = lin(SURFACE.boneOld);
  const Bd = lin(SURFACE.boneDark);
  const hide = lin(SURFACE.shroudDark);
  const hipY = 1.9;
  const kneeY = 1.0;
  const shY = 4.0;
  const shX = 1.15;
  // Legs: short and thick, bent forward at the knee.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * 0.6;
    seg(p, B, [x, hipY, 0], [x * 1.15, kneeY, 0.35], 0.3, 0.24, leg, 7);
    p.add(ball(0.27, 1), Bd, trs(x * 1.15, kneeY, 0.35), shin);
    seg(p, B, [x * 1.15, kneeY, 0.35], [x * 1.15, 0.1, -0.05], 0.22, 0.2, shin, 7);
    p.add(ball(0.34, 1), Bd, trs(x * 1.15, 0.12, 0.2, 0, 0, 0, 1, 0.5, 1.5), shin);
  }
  p.add(ball(0.75, 1), Bd, trs(0, hipY + 0.1, -0.05, 0, 0, 0, 1.1, 0.55, 0.8), J_STILL);
  // The back: one dark hump from hips to shoulders. The ribs stand pale against it.
  p.add(ball(1.0, 2), hide, trs(0, 3.15, -0.42, 0.2, 0, 0, 1.12, 1.35, 0.72), J_SPINE);
  const ribs = [0.86, 1.0, 1.06, 0.98];
  for (let i = 0; i < ribs.length; i++) {
    p.add(
      torus({ radius: ribs[i], tube: 0.12, segments: [5, 14] }),
      B,
      trs(0, 2.55 + i * 0.4, 0.08, 0.15, 0, 0, 1, 1, 0.82),
      J_SPINE,
    );
  }
  seg(p, B, [-shX, shY, 0], [shX, shY, 0], 0.26, 0.26, J_SPINE, 7);
  // The spine: a ridge of pale spikes over the dark hump, so its back is as plain as its face.
  // Between them the hide is split, and the splits burn with grave-light when it is enraged.
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const y = 2.25 + f * 1.95;
    const z = -1.02 - Math.sin(f * PI) * 0.3 + f * 0.25;
    const len = 0.55 + Math.sin(f * PI) * 0.5;
    seg(p, B, [0, y, z + 0.25], [0, y + len * 0.55, z - len * 0.8], 0.17, 0, J_SPINE, 5);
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
  const bell = lathe(
    [0.0, 0.7, 0.26, 0.68, 0.42, 0.5, 0.5, 0.15, 0.56, -0.2, 0.72, -0.52, 0.74, -0.6, 0.6, -0.58],
    { segments: 14 },
  );
  p.add(bell, lin(SURFACE.bronze), trs(0, 3.05, 0.2), J_EXTRA);
  p.add(ball(0.3), GLOW.graveLight, trs(0, 2.66, 0.2, 0, 0, 0, 1, 0.4, 1), J_EXTRA, 0.5);
  // Cracks down the bell: dark lines at rest, split open and burning when it is enraged.
  for (let c = 0; c < 5; c++) {
    const a = (c / 5) * PI * 2 + 0.4;
    const top: V3 = [Math.sin(a) * 0.45, 3.45 - (c % 2) * 0.2, 0.2 + Math.cos(a) * 0.45];
    const mid: V3 = [Math.sin(a + 0.25) * 0.6, 3.0, 0.2 + Math.cos(a + 0.25) * 0.6];
    const low: V3 = [Math.sin(a - 0.1) * 0.74, 2.5, 0.2 + Math.cos(a - 0.1) * 0.74];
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
  p.add(ball(0.16), lin(SURFACE.iron), trs(0, 2.36, 0.2), J_EXTRA);
  // Skull: long, horned, jaw hanging open, pale eyes.
  const hy = 4.45;
  p.add(ball(0.56), B, trs(0, hy, 0.55, 0, 0, 0, 1, 0.85, 1.4), J_HEAD);
  p.add(box({ size: [0.7, 0.22, 0.8] }), Bd, trs(0, hy - 0.55, 0.78, 0.35), J_HEAD);
  for (const sx of [-1, 1]) {
    p.add(ball(0.15, 0), lin(SURFACE.socket), trs(sx * 0.22, hy + 0.05, 1.16), J_HEAD);
    p.add(ball(0.07, 0), GLOW.graveLight, trs(sx * 0.22, hy + 0.05, 1.27), J_HEAD, 2);
    seg(p, B, [sx * 0.35, hy + 0.25, 0.4], [sx * 1.05, hy + 0.55, 0.0], 0.22, 0.16, J_HEAD);
    seg(p, B, [sx * 1.05, hy + 0.55, 0.0], [sx * 1.35, hy + 1.25, -0.45], 0.16, 0, J_HEAD);
  }
  // Long arms that reach the ground, with great claws.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    p.add(ball(0.42, 1), Bd, trs(x, shY, 0), J_SPINE);
    seg(p, B, [x, shY, 0], [x * 1.3, 2.5, 0.2], 0.28, 0.22, arm, 7);
    p.add(ball(0.26, 1), Bd, trs(x * 1.3, 2.5, 0.2), fore);
    seg(p, B, [x * 1.3, 2.5, 0.2], [x * 1.3, 0.75, 0.3], 0.2, 0.26, fore, 7);
    for (let f = -1; f <= 1; f++) {
      seg(
        p,
        Bd,
        [x * 1.3 + f * 0.16, 0.8, 0.3],
        [x * 1.3 + f * 0.26, 0.05, 0.85],
        0.11,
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
  // Built at 5.6 m and brought down: it must tower, but not hide the Warden behind it.
  const k = KIND_HEIGHT[4] / 5.6;
  const geometry = scaled(p.build(), joints, k);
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
      rim: 0.22,
      cloth: [0.1, 0.6, 0.07, 0.1],
      ground: 0.4,
      chargeGlow: 3,
    },
    height: KIND_HEIGHT[4],
    stride: 2.6 * k,
  };
}

// ---------------------------------------------------------------- the warden --

/**
 * The Warden, read from above and behind at 40 to 60 px: a pale helm with a violet crest, two
 * pale pauldrons wider than the body, a violet cloak that hangs between them and trails when he
 * walks, a pale shield out on his left, a bright blade out on his right, and over his head a
 * slim pole with a swallow-tailed banner in his colour.
 */
export function wardenBody(): Body {
  const p = new Parts(true);
  const S = lin(SURFACE.steel);
  const Sd = lin(SURFACE.steelDark);
  const cloak = HERO.cloak;
  const cloakD = HERO.cloakDark;
  const leather = lin(SURFACE.leather);
  const hipY = 0.95;
  const kneeY = 0.52;
  const shY = 1.47;
  const shX = 0.31;
  const elY = 1.2;
  const wrY = 0.96;
  const hipX = 0.13;
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, Sd, [x, hipY, 0], [x, kneeY, 0], 0.115, 0.1, leg, 7);
    p.add(ball(0.1, 1), S, trs(x, kneeY, 0.04), shin);
    seg(p, S, [x, kneeY, 0], [x, 0.04, 0], 0.095, 0.1, shin, 7);
    p.add(ball(0.115, 1), S, trs(x, 0.055, 0.08, 0, 0, 0, 1, 0.55, 1.3), shin);
  }
  // Hips: fauld, belt and a tabard front in his colour.
  p.add(cyl(0.24, 0.31, 8), S, trs(0, hipY - 0.04, 0, 0, 0, 0, 1, 0.28, 0.85), J_STILL);
  p.add(box({ size: [0.24, 0.5, 0.03] }), cloak, trs(0, hipY - 0.2, 0.275, -0.1), J_STILL);
  p.add(cyl(0.25, 0.25, 8), leather, trs(0, hipY + 0.1, 0, 0, 0, 0, 1, 0.07, 0.82), J_SPINE);
  // Cuirass, and a dark gorget: the gap that makes the helm a head and not a lump.
  p.add(cyl(0.3, 0.22, 8), S, trs(0, 1.27, 0, 0, 0, 0, 1, 0.44, 0.76), J_SPINE);
  p.add(cyl(0.1, 0.15, 8), Sd, trs(0, 1.53, 0, 0, 0, 0, 1, 0.12, 1), J_SPINE);
  // Pauldrons: two broad pale plates, each with a lower lame, wider than everything below.
  for (const side of [1, -1]) {
    p.add(
      ball(0.2),
      S,
      trs(side * (shX + 0.02), shY + 0.05, 0, 0, 0, side * -0.3, 1.2, 0.66, 1.12),
      J_SPINE,
    );
    p.add(
      ball(0.16, 1),
      Sd,
      trs(side * (shX + 0.1), shY - 0.07, 0, 0, 0, side * -0.55, 1.1, 0.6, 1.05),
      J_SPINE,
    );
  }
  // The cloak: pinned across the back of the shoulders, under the pauldrons, falling to the
  // calf and flaring. It is cloth: the rig trails it behind him when he walks and ripples it.
  const hemY = 0.3;
  const topY = shY + 0.04;
  const cloakSheet = sheet(
    10,
    6,
    (u, v, o) => {
      const th = (u - 0.5) * 3.7; // a little over 200 degrees round the back
      const pleat = Math.cos(u * PI * 9) * 0.035 * v;
      const r = 0.29 + 0.3 * v + pleat;
      const deep = 0.62 + 0.3 * v;
      o[0] = Math.sin(th) * r;
      o[1] = topY + (hemY - topY) * v + Math.cos(u * PI * 9) * 0.03 * v * v;
      o[2] = -Math.cos(th) * r * deep - 0.03 - 0.1 * v;
    },
    (_u, v) => v,
  );
  p.cloth(cloakSheet, cloak, J_SPINE, 0.32);
  // A collar of the same cloth behind the neck, so the cloak visibly hangs from him.
  p.add(ball(0.2, 1), cloakD, trs(0, shY + 0.08, -0.13, 0, 0, 0, 1.25, 0.34, 0.6), J_SPINE);
  // His standard: a slim pole at his back, a crossbar, and a narrow swallow-tailed banner that
  // hangs above the heads of the dead and streams when he walks. A moon-silver finial tops it.
  const poleTop = 3.16;
  const pz = -0.24;
  seg(p, Sd, [0, 1.2, pz + 0.05], [0, poleTop, pz], 0.022, 0.018, J_SPINE, 5);
  seg(p, Sd, [-0.19, poleTop - 0.1, pz], [0.19, poleTop - 0.1, pz], 0.016, 0.016, J_SPINE, 4);
  const banner = sheet(
    4,
    5,
    (u, v, o) => {
      const tail = 0.2 * (1 - Math.abs(u * 2 - 1)); // the notch of the swallow tail
      o[0] = (u - 0.5) * 0.34 * (1 - 0.12 * v);
      o[1] = poleTop - 0.11 - v * (0.62 - tail);
      o[2] = pz - 0.012 - 0.02 * Math.sin(u * PI) * v;
    },
    (_u, v) => v * 0.9,
  );
  p.cloth(banner, cloak, J_SPINE, 0.18);
  p.add(ball(0.05, 1), GLOW.sword, trs(0, poleTop + 0.07, pz, 0, 0, 0, 1, 1.5, 1), J_SPINE, 1.0);
  // Helm: a round sallet, a dark slit, a steel comb and a crest of his colour that runs back
  // into a tail of cloth.
  const hy = 1.74;
  p.add(ball(0.168), S, trs(0, hy, 0.005, 0, 0, 0, 1, 1.05, 1.1), J_HEAD);
  p.add(cyl(0.15, 0.17, 8), Sd, trs(0, hy - 0.13, 0.0, 0, 0, 0, 1, 0.1, 1.08), J_HEAD);
  p.add(box({ size: [0.2, 0.028, 0.03] }), lin(SURFACE.socket), trs(0, hy + 0.0, 0.172), J_HEAD);
  p.add(box({ size: [0.035, 0.1, 0.3] }), cloak, trs(0, hy + 0.2, -0.02, -0.12), J_HEAD);
  const tail = sheet(
    1,
    3,
    (u, v, o) => {
      o[0] = (u - 0.5) * 0.11 * (1 - 0.4 * v);
      o[1] = hy + 0.24 - 0.34 * v * v;
      o[2] = -0.15 - 0.3 * v;
    },
    (_u, v) => v * 0.5,
  );
  p.cloth(tail, cloak, J_HEAD);
  // Arms.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    const ex = x + side * 0.03;
    seg(p, Sd, [x, shY, 0], [ex, elY, 0], 0.085, 0.075, arm, 7);
    p.add(ball(0.08, 0), S, trs(ex, elY, 0), fore);
    seg(p, S, [ex, elY, 0], [ex, wrY, 0], 0.072, 0.082, fore, 7);
    p.add(ball(0.09, 0), Sd, trs(ex, wrY - 0.05, 0), fore);
  }
  // The shield on the left forearm: a pale round with a broad rim and his colour at its heart,
  // tipped back so its face is toward the sky and the camera.
  const sx = shX + 0.15;
  const sy = 1.07;
  const tilt = PI / 2 + 0.4;
  p.add(cyl(0.37, 0.37, 12), Sd, trs(sx, sy, 0.04, 0, 0, tilt, 1, 0.05, 1), J_FORE_L);
  p.add(
    torus({ radius: 0.36, tube: 0.045, segments: [5, 14] }),
    S,
    trs(sx + 0.008, sy + 0.003, 0.04, 0, 0, tilt),
    J_FORE_L,
  );
  p.add(
    cyl(0.2, 0.2, 10),
    cloak,
    trs(sx + 0.03, sy + 0.012, 0.04, 0, 0, tilt, 1, 0.03, 1),
    J_FORE_L,
  );
  p.add(ball(0.075), S, trs(sx + 0.05, sy + 0.02, 0.04, 0, 0, 0, 0.6, 1, 1), J_FORE_L);
  // The sword in the right hand, held out from the body: grip, a wide guard, and a long broad
  // moon-silver blade that glows.
  const gx = -shX - 0.03;
  const gy = wrY - 0.05;
  p.add(box({ size: [0.04, 0.24, 0.04] }), leather, trs(gx, gy, 0.02, 1.25), J_FORE_R);
  p.add(ball(0.045, 0), S, trs(gx, gy + 0.04, -0.1), J_FORE_R);
  p.add(box({ size: [0.36, 0.05, 0.055] }), S, trs(gx, gy - 0.03, 0.13, 1.25), J_FORE_R);
  p.add(
    box({ size: [0.1, 1, 0.024] }),
    GLOW.sword,
    limb(gx, gy - 0.035, 0.14, gx - 0.05, gy - 0.27, 1.2),
    J_FORE_R,
    0.85,
  );
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: 0.05, swing: 0.03, freq: 2, roll: 0.04, idle: 0.02 },
    { pivot: [0, 1.58, 0], parent: J_SPINE, base: 0.02, idle: 0.05 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.1,
      swing: 0.14,
      phase: PI,
      idle: 0.03,
      rollBase: 0.3,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.15,
      swing: 0.2,
      phase: 0,
      reach: -1.2,
      idle: 0.04,
      rollBase: -0.34,
    },
    ...legJoints(hipY, hipX, 0.55),
    { pivot: [0, 0, 0] },
    { pivot: [shX + 0.03, elY, 0], parent: J_ARM_L, base: -1.0, idle: 0.04 },
    { pivot: [-shX - 0.03, elY, 0], parent: J_ARM_R, base: -0.62, reach: -0.3, idle: 0.04 },
    ...shinJoints(kneeY, hipX, 0.6),
  ];
  // Built at 1.9 m and scaled up: a head taller than a shambler, so he is found by size too.
  const k = WARDEN_HEIGHT / 1.9;
  return {
    name: 'warden',
    geometry: scaled(p.build(), joints, k),
    joints,
    look: {
      glow: GLOW.sword,
      edge: GLOW.ash,
      height: WARDEN_HEIGHT,
      roughness: 0.7,
      metallic: 0.1,
      rim: 0.3,
      cap: 0.97,
      cloth: [0.06 * k, 0.36 * k, 0.035 * k, 0.1 * k],
      hero: true,
      ground: 0.25,
    },
    height: WARDEN_HEIGHT,
    stride: 1.4 * k,
  };
}

/** Bodies in `ENEMY_KINDS` order. */
export function deadBodies(): Body[] {
  return [shamblerBody(), wraithBody(), bruteBody(), graveKnightBody(), bellEaterBody()];
}
