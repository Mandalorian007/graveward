/**
 * The bodies: the Warden and the five dead, each one merged mesh plus a joint table for the rig
 * material (`rig.ts`). Built once at start.
 *
 * Silhouettes are the point. Each kind must be told apart at a glance in a crowd, by shape
 * before colour:
 *
 * - Shambler: small, hunched, thin bones, arms half raised. The crowd.
 * - Wraith: a floating hooded robe with no legs, arms reaching, a pale rim light.
 * - Brute: half again as big, thick bones, rusted iron plates, a bone club.
 * - Grave Knight: tall, upright, dark plate, horns, a cape and a violet blade.
 * - Bell-Eater: huge, hunched on long arms, a bronze bell swinging inside its ribs.
 * - The Warden: steel, a plum cape, a round shield and a moon-silver sword.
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
} from '@thunderclap-engine/engine/geom';
import { limb, Parts, trs } from './geo';
import { GLOW, lin, type Rgb, SURFACE } from './palette';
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

export interface Body {
  name: string;
  geometry: Geometry;
  joints: Joint[];
  look: RigLook;
  /** Height in metres, for culling, rising and markers. */
  height: number;
  /** Stride length in metres: walk phase advances 2 pi per stride. */
  stride: number;
}

const PI = Math.PI;

function cyl(rTop: number, rBot: number, sides = 6): Geometry {
  return cylinder({ radius: [rTop, rBot], height: 1, segments: [sides, 1] });
}

function ball(r: number, sub = 1): Geometry {
  return icosphere({ radius: r, subdivisions: sub });
}

/** A bone between two points with knobbly ends. */
function bone(
  p: Parts,
  c: Rgb,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  joint: number,
): void {
  p.add(cyl(r * 0.8, r), c, limb(a[0], a[1], a[2], b[0], b[1], b[2]), joint);
  p.add(ball(r * 1.35, 0), c, trs(b[0], b[1], b[2]), joint);
}

/** Leg joints for a humanoid with hips at `hipY`, knees at `kneeY`, spread `x`. */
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

// ------------------------------------------------------------------ skeletons --

interface SkeletonSpec {
  /** Overall scale (1: a 1.7 m shambler). */
  s: number;
  /** Bone thickness multiplier. */
  th: number;
  bone: Rgb;
  hunch: number;
  armBase: number;
  armSwing: number;
  legSwing: number;
}

/** A hunched skeleton: the shambler and, scaled and armoured, the brute. */
function skeleton(p: Parts, k: SkeletonSpec): Joint[] {
  const { s, th } = k;
  const B = k.bone;
  const dark = lin(SURFACE.boneDark);
  const hipY = 0.92 * s;
  const kneeY = 0.5 * s;
  const shY = 1.42 * s;
  const elY = 1.13 * s;
  const wrY = 0.86 * s;
  const shX = 0.2 * s;
  const hipX = 0.1 * s;
  // Pelvis and loin rag.
  p.add(box({ size: [0.28 * s, 0.12 * s, 0.14 * s] }), dark, trs(0, hipY + 0.03 * s, 0), J_STILL);
  p.add(
    cyl(0.15 * s, 0.2 * s, 7),
    lin(SURFACE.cloth),
    trs(0, hipY - 0.08 * s, 0, 0, 0, 0, 1, 0.28 * s, 0.8),
    J_STILL,
  );
  // Spine and ribs.
  bone(p, B, [0, hipY, -0.02 * s], [0, shY, -0.04 * s], 0.035 * s * th, J_SPINE);
  const ribs = [0.13, 0.155, 0.165, 0.15];
  for (let i = 0; i < ribs.length; i++) {
    const y = (1.13 + i * 0.08) * s;
    p.add(
      torus({ radius: ribs[i] * s, tube: 0.022 * s * th, segments: [4, 12] }),
      B,
      trs(0, y, 0.02 * s, 0.12, 0, 0, 1, 1, 0.72),
      J_SPINE,
    );
  }
  p.add(box({ size: [0.04 * s, 0.26 * s, 0.03 * s] }), B, trs(0, 1.25 * s, 0.13 * s), J_SPINE);
  bone(p, B, [-shX, shY, 0], [shX, shY, 0], 0.025 * s * th, J_SPINE);
  // Skull: cranium, cheek, jaw, dark sockets and pale eyes.
  const hy = 1.66 * s;
  p.add(ball(0.12 * s), B, trs(0, hy, 0.01 * s, 0, 0, 0, 1, 1.05, 1.15), J_HEAD);
  p.add(box({ size: [0.14 * s, 0.07 * s, 0.1 * s] }), B, trs(0, hy - 0.09 * s, 0.06 * s), J_HEAD);
  p.add(
    box({ size: [0.11 * s, 0.035 * s, 0.09 * s] }),
    dark,
    trs(0, hy - 0.14 * s, 0.05 * s, 0.2),
    J_HEAD,
  );
  for (const sx of [-1, 1]) {
    p.add(
      ball(0.034 * s, 0),
      lin(SURFACE.socket),
      trs(sx * 0.046 * s, hy + 0.005 * s, 0.11 * s),
      J_HEAD,
    );
    p.add(
      ball(0.017 * s, 0),
      GLOW.deadEye,
      trs(sx * 0.046 * s, hy + 0.005 * s, 0.135 * s),
      J_HEAD,
      2.2,
    );
  }
  // Arms: upper arm on the shoulder joint, forearm and claw on the elbow joint.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    bone(p, B, [x, shY, 0], [x + side * 0.02 * s, elY, 0], 0.03 * s * th, arm);
    bone(p, B, [x + side * 0.02 * s, elY, 0], [x + side * 0.02 * s, wrY, 0], 0.026 * s * th, fore);
    for (let f = -1; f <= 1; f++) {
      p.add(
        cyl(0.004 * s, 0.012 * s * th, 4),
        B,
        limb(
          x + side * 0.02 * s + f * 0.025 * s,
          wrY,
          0,
          x + side * 0.02 * s + f * 0.03 * s,
          wrY - 0.13 * s,
          0.03 * s,
        ),
        fore,
      );
    }
  }
  // Legs.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    bone(p, B, [x, hipY, 0], [x * 1.1, kneeY, 0], 0.04 * s * th, leg);
    bone(p, B, [x * 1.1, kneeY, 0], [x * 1.1, 0.07 * s, -0.01 * s], 0.033 * s * th, shin);
    p.add(
      box({ size: [0.08 * s * Math.min(th, 1.25), 0.05 * s, 0.18 * s] }),
      dark,
      trs(x * 1.1, 0.03 * s, 0.05 * s),
      shin,
    );
  }
  return [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: k.hunch, swing: 0.04, freq: 2, roll: 0.07, idle: 0.04 },
    { pivot: [0, shY + 0.06 * s, 0], parent: J_SPINE, base: -0.3, idle: 0.15, roll: 0.1 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: k.armBase,
      swing: k.armSwing,
      phase: PI,
      reach: -0.9,
      idle: 0.08,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: k.armBase * 0.8,
      swing: k.armSwing,
      phase: 0,
      reach: -0.95,
      idle: 0.08,
    },
    ...legJoints(hipY, hipX, k.legSwing),
    { pivot: [0, 0, 0] },
    { pivot: [shX + 0.02 * s, elY, 0], parent: J_ARM_L, base: -0.35, reach: -0.3, idle: 0.1 },
    { pivot: [-shX - 0.02 * s, elY, 0], parent: J_ARM_R, base: -0.45, reach: -0.25, idle: 0.1 },
    ...shinJoints(kneeY, hipX * 1.1, 0.6),
  ];
}

export function shamblerBody(): Body {
  const p = new Parts(true);
  const joints = skeleton(p, {
    s: 1,
    th: 1,
    bone: lin(SURFACE.bone),
    hunch: 0.35,
    armBase: -0.75,
    armSwing: 0.25,
    legSwing: 0.5,
  });
  return {
    name: 'shambler',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.deadEye, edge: GLOW.ash, height: 1.75, roughness: 0.8 },
    height: 1.75,
    stride: 1.1,
  };
}

export function bruteBody(): Body {
  const p = new Parts(true);
  const s = 1.5;
  const joints = skeleton(p, {
    s,
    th: 1.9,
    bone: lin(SURFACE.boneOld),
    hunch: 0.28,
    armBase: -0.35,
    armSwing: 0.3,
    legSwing: 0.42,
  });
  const rust = lin(SURFACE.rust);
  const plate = lin(SURFACE.plateEdge);
  // Breastplate, belly band and shoulder plates of rusted iron.
  p.add(box({ size: [0.46, 0.42, 0.12] }), rust, trs(0, 1.27 * s, 0.17 * s, 0.15), J_SPINE);
  p.add(cyl(0.3, 0.34, 8), rust, trs(0, 1.0 * s, 0, 0, 0, 0, 1, 0.16, 0.8), J_STILL);
  for (const side of [1, -1]) {
    p.add(
      box({ size: [0.34, 0.12, 0.36] }),
      plate,
      trs(side * 0.33, 1.47 * s, 0, 0, 0, side * -0.4),
      J_SPINE,
    );
    p.add(
      cyl(0.0, 0.05, 4),
      lin(SURFACE.boneDark),
      trs(side * 0.42, 1.6 * s, 0, 0, 0, side * -0.5, 1, 0.22, 1),
      J_SPINE,
    );
  }
  // An iron cap on the skull.
  p.add(ball(0.21), rust, trs(0, 1.72 * s, 0, 0, 0, 0, 1, 0.55, 1.05), J_HEAD);
  // A thigh-bone club in the right hand, held forward and down.
  const hx = -0.24 * s;
  const hy = 0.86 * s;
  p.add(cyl(0.05, 0.035, 6), lin(SURFACE.bone), limb(hx, hy, 0.05, hx, hy - 0.2, 0.75), J_FORE_R);
  p.add(ball(0.12, 1), lin(SURFACE.bone), trs(hx, hy - 0.22, 0.78, 0, 0, 0, 1, 0.8, 1.2), J_FORE_R);
  return {
    name: 'brute',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.deadEye, edge: GLOW.ash, height: 1.75 * s, roughness: 0.75, metallic: 0.1 },
    height: 1.75 * s,
    stride: 1.5,
  };
}

// ------------------------------------------------------------------- wraith --

export function wraithBody(): Body {
  const p = new Parts(true);
  const C = lin(SURFACE.shroud);
  const D = lin(SURFACE.shroudDark);
  const robe = lathe(
    [0.5, 0.0, 0.47, 0.25, 0.4, 0.7, 0.32, 1.15, 0.28, 1.42, 0.25, 1.58, 0.16, 1.66, 0.0, 1.7],
    { segments: 14 },
  );
  p.add(robe, C, undefined, J_SPINE);
  // Hood and its peak, the dark face and two pale eyes.
  p.add(ball(0.21), C, trs(0, 1.8, -0.03, 0, 0, 0, 1, 1.15, 1.1), J_HEAD);
  p.add(cyl(0, 0.13, 6), C, trs(0, 2.0, -0.1, -0.6, 0, 0, 1, 0.3, 1), J_HEAD);
  p.add(ball(0.15), lin(SURFACE.socket), trs(0, 1.77, 0.1, 0, 0, 0, 1, 1.15, 0.6), J_HEAD);
  for (const sx of [-1, 1]) {
    p.add(ball(0.024, 0), GLOW.deadEye, trs(sx * 0.055, 1.79, 0.19), J_HEAD, 3.5);
  }
  // Sleeves and bone fingers.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const sh = [side * 0.24, 1.5, 0] as const;
    const wr = [side * 0.28, 1.05, 0] as const;
    p.add(cyl(0.07, 0.13, 7), D, limb(sh[0], sh[1], sh[2], wr[0], wr[1], wr[2]), arm);
    for (let f = -1; f <= 1; f++) {
      p.add(
        cyl(0.004, 0.013, 4),
        lin(SURFACE.bone),
        limb(wr[0] + f * 0.03, wr[1], 0, wr[0] + f * 0.04, wr[1] - 0.18, 0.04),
        arm,
      );
    }
  }
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, 1.0, 0], base: 0.12, swing: 0.05, freq: 2, roll: 0.06, idle: 0.05 },
    { pivot: [0, 1.62, 0], parent: J_SPINE, base: 0.15, idle: 0.12 },
    {
      pivot: [0.24, 1.5, 0],
      parent: J_SPINE,
      base: -1.1,
      swing: 0.12,
      phase: PI,
      reach: -0.4,
      idle: 0.12,
    },
    {
      pivot: [-0.24, 1.5, 0],
      parent: J_SPINE,
      base: -1.2,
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
      glow: GLOW.wraith,
      edge: GLOW.ash,
      height: 2.0,
      roughness: 1,
      rim: 0.35,
      flutter: 0.07,
      hem: 0.55,
    },
    height: 2.1,
    stride: 1.6,
  };
}

// ------------------------------------------------------------- grave knight --

export function graveKnightBody(): Body {
  const p = new Parts(true);
  const s = 1.65;
  const P = lin(SURFACE.plate);
  const E = lin(SURFACE.plateEdge);
  const cloth = lin(SURFACE.cloth);
  const hipY = 0.95 * s;
  const kneeY = 0.52 * s;
  const shY = 1.5 * s;
  const shX = 0.3 * s;
  const elY = 1.2 * s;
  const wrY = 0.95 * s;
  // Legs: greaves, knee cops, sabatons.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * 0.13 * s;
    p.add(cyl(0.085 * s, 0.1 * s, 7), P, limb(x, hipY, 0, x, kneeY, 0), leg);
    p.add(ball(0.08 * s, 1), E, trs(x, kneeY, 0.04 * s), shin);
    p.add(cyl(0.065 * s, 0.085 * s, 7), P, limb(x, kneeY, 0, x, 0.08 * s, 0), shin);
    p.add(box({ size: [0.12 * s, 0.08 * s, 0.26 * s] }), E, trs(x, 0.04 * s, 0.05 * s), shin);
  }
  // Skirt of plates and a tabard.
  p.add(
    cyl(0.25 * s, 0.36 * s, 8),
    P,
    trs(0, hipY - 0.05 * s, 0, 0, PI / 8, 0, 1, 0.4 * s, 0.85),
    J_STILL,
  );
  p.add(
    box({ size: [0.26 * s, 0.6 * s, 0.03 * s] }),
    cloth,
    trs(0, hipY - 0.2 * s, 0.3 * s, -0.08),
    J_STILL,
  );
  // Torso: breastplate, waist, gorget.
  p.add(cyl(0.3 * s, 0.22 * s, 8), P, trs(0, 1.27 * s, 0, 0, PI / 8, 0, 1, 0.5 * s, 0.72), J_SPINE);
  p.add(
    box({ size: [0.05 * s, 0.4 * s, 0.05 * s] }),
    E,
    trs(0, 1.28 * s, 0.2 * s, -0.1, 0, PI / 4),
    J_SPINE,
  );
  p.add(cyl(0.13 * s, 0.17 * s, 8), E, trs(0, 1.55 * s, 0, 0, 0, 0, 1, 0.12 * s, 1), J_SPINE);
  // Pauldrons with spikes.
  for (const side of [1, -1]) {
    p.add(
      ball(0.17 * s),
      E,
      trs(side * shX, shY + 0.04 * s, 0, 0, 0, 0, 1.15, 0.75, 1.05),
      J_SPINE,
    );
    p.add(
      cyl(0, 0.04 * s, 4),
      P,
      trs(side * (shX + 0.08 * s), shY + 0.2 * s, -0.02 * s, 0, 0, side * -0.5, 1, 0.24 * s, 1),
      J_SPINE,
    );
  }
  // Cape from the shoulders.
  p.add(
    box({ size: [0.62 * s, 1.25 * s, 0.03 * s] }),
    cloth,
    trs(0, shY - 0.62 * s, -0.22 * s, 0.08),
    J_EXTRA,
  );
  // Helm: a tall barrel, a violet slit, two swept horns.
  const hy = 1.75 * s;
  p.add(cyl(0.14 * s, 0.15 * s, 8), P, trs(0, hy, 0, 0, PI / 8, 0, 1, 0.32 * s, 1), J_HEAD);
  p.add(ball(0.14 * s), P, trs(0, hy + 0.15 * s, 0, 0, 0, 0, 1, 0.6, 1), J_HEAD);
  p.add(
    box({ size: [0.2 * s, 0.025 * s, 0.03 * s] }),
    GLOW.witch,
    trs(0, hy + 0.04 * s, 0.13 * s),
    J_HEAD,
    2,
  );
  p.add(
    box({ size: [0.02 * s, 0.12 * s, 0.03 * s] }),
    lin(SURFACE.socket),
    trs(0, hy - 0.04 * s, 0.135 * s),
    J_HEAD,
  );
  for (const side of [1, -1]) {
    const bx = side * 0.13 * s;
    const by = hy + 0.12 * s;
    p.add(
      cyl(0.025 * s, 0.045 * s, 5),
      lin(SURFACE.boneOld),
      limb(bx, by, 0, bx + side * 0.18 * s, by + 0.12 * s, -0.05 * s),
      J_HEAD,
    );
    p.add(
      cyl(0.0, 0.025 * s, 5),
      lin(SURFACE.boneOld),
      limb(
        bx + side * 0.18 * s,
        by + 0.12 * s,
        -0.05 * s,
        bx + side * 0.22 * s,
        by + 0.34 * s,
        -0.16 * s,
      ),
      J_HEAD,
    );
  }
  // Arms: rerebrace, vambrace, gauntlet.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    p.add(cyl(0.07 * s, 0.08 * s, 7), P, limb(x, shY, 0, x + side * 0.03 * s, elY, 0), arm);
    p.add(ball(0.07 * s, 0), E, trs(x + side * 0.03 * s, elY, 0), fore);
    p.add(
      cyl(0.065 * s, 0.075 * s, 7),
      P,
      limb(x + side * 0.03 * s, elY, 0, x + side * 0.03 * s, wrY, 0),
      fore,
    );
    p.add(
      box({ size: [0.1 * s, 0.12 * s, 0.12 * s] }),
      E,
      trs(x + side * 0.03 * s, wrY - 0.06 * s, 0),
      fore,
    );
  }
  // The blade: a long greatsword in the right hand, edge burning violet.
  const gx = -shX - 0.03 * s;
  const gy = wrY - 0.06 * s;
  p.add(
    box({ size: [0.04 * s, 0.28 * s, 0.04 * s] }),
    lin(SURFACE.leather),
    trs(gx, gy, 0.02 * s, 1.0),
    J_FORE_R,
  );
  p.add(
    box({ size: [0.36 * s, 0.05 * s, 0.06 * s] }),
    E,
    trs(gx, gy - 0.05 * s, 0.17 * s, 1.1),
    J_FORE_R,
  );
  p.add(
    box({ size: [0.1 * s, 1, 0.025 * s] }),
    E,
    limb(gx, gy - 0.05 * s, 0.18 * s, gx, gy - 0.6 * s, 1.35 * s),
    J_FORE_R,
    0.25,
  );
  p.add(
    box({ size: [0.03 * s, 1, 0.03 * s] }),
    GLOW.witch,
    limb(gx, gy - 0.04 * s, 0.2 * s, gx, gy - 0.6 * s, 1.36 * s),
    J_FORE_R,
    0.9,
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
      swing: 0.15,
      phase: 0,
      reach: -1.6,
      idle: 0.05,
      rollBase: -0.1,
    },
    ...legJoints(hipY, 0.13 * s, 0.4),
    { pivot: [0, shY, -0.2 * s], parent: J_SPINE, base: 0.06, swing: 0.08, freq: 2, idle: 0.04 },
    { pivot: [shX + 0.03 * s, elY, 0], parent: J_ARM_L, base: -0.3, idle: 0.05 },
    { pivot: [-shX - 0.03 * s, elY, 0], parent: J_ARM_R, base: -0.5, reach: 0.6, idle: 0.05 },
    ...shinJoints(kneeY, 0.13 * s, 0.5),
  ];
  return {
    name: 'grave-knight',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.witch, edge: GLOW.ash, height: 2.0 * s, roughness: 0.45, metallic: 0.65 },
    height: 2.05 * s,
    stride: 1.9,
  };
}

// --------------------------------------------------------------- bell-eater --

export function bellEaterBody(): Body {
  const p = new Parts(true);
  const B = lin(SURFACE.boneOld);
  const Bd = lin(SURFACE.boneDark);
  const hipY = 1.9;
  const kneeY = 1.0;
  const shY = 4.0;
  const shX = 1.05;
  // Legs: short and thick, digitigrade.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * 0.55;
    bone(p, B, [x, hipY, 0], [x * 1.15, kneeY, 0.35], 0.17, leg);
    bone(p, B, [x * 1.15, kneeY, 0.35], [x * 1.15, 0.12, -0.1], 0.13, shin);
    for (let t = -1; t <= 1; t++) {
      p.add(
        cyl(0.0, 0.07, 4),
        Bd,
        limb(x * 1.15 + t * 0.12, 0.1, 0, x * 1.15 + t * 0.16, 0.04, 0.45),
        shin,
      );
    }
  }
  p.add(box({ size: [1.0, 0.4, 0.5] }), Bd, trs(0, hipY + 0.1, 0), J_STILL);
  // Spine and a great open ribcage.
  bone(p, B, [0, hipY, -0.1], [0, shY + 0.1, -0.2], 0.16, J_SPINE);
  const ribs = [0.75, 0.9, 0.98, 0.98, 0.9, 0.75];
  for (let i = 0; i < ribs.length; i++) {
    p.add(
      torus({ radius: ribs[i], tube: 0.075, segments: [5, 16] }),
      B,
      trs(0, 2.55 + i * 0.27, 0.1, 0.15, 0, 0, 1, 1, 0.8),
      J_SPINE,
    );
  }
  bone(p, B, [-shX, shY, 0], [shX, shY, 0], 0.12, J_SPINE);
  // The bell, swinging inside the ribs on its own joint, lit from within.
  const bell = lathe(
    [0.0, 0.62, 0.22, 0.6, 0.36, 0.45, 0.42, 0.15, 0.47, -0.15, 0.6, -0.45, 0.62, -0.52, 0.5, -0.5],
    { segments: 18 },
  );
  p.add(bell, lin(SURFACE.bronze), trs(0, 3.05, 0.15), J_EXTRA);
  p.add(ball(0.33), GLOW.witch, trs(0, 2.72, 0.15, 0, 0, 0, 1, 0.5, 1), J_EXTRA, 2.4);
  p.add(ball(0.12), lin(SURFACE.iron), trs(0, 2.45, 0.15), J_EXTRA);
  p.add(cyl(0.04, 0.04, 5), lin(SURFACE.iron), trs(0, 3.85, 0.15, 0, 0, 0, 1, 0.6, 1), J_EXTRA);
  // Skull: long, horned, jaw hanging open, witchfire eyes.
  const hy = 4.45;
  p.add(ball(0.5), B, trs(0, hy, 0.55, 0, 0, 0, 1, 0.85, 1.4), J_HEAD);
  p.add(box({ size: [0.62, 0.18, 0.7] }), Bd, trs(0, hy - 0.5, 0.75, 0.35), J_HEAD);
  for (let t = -2; t <= 2; t++) {
    p.add(
      cyl(0, 0.04, 4),
      lin(SURFACE.bone),
      trs(t * 0.11, hy - 0.3, 1.1, PI, 0, 0, 1, 0.22, 1),
      J_HEAD,
    );
  }
  for (const sx of [-1, 1]) {
    p.add(ball(0.11, 0), lin(SURFACE.socket), trs(sx * 0.2, hy + 0.05, 1.1), J_HEAD);
    p.add(ball(0.06, 0), GLOW.witch, trs(sx * 0.2, hy + 0.05, 1.17), J_HEAD, 3.5);
    p.add(
      cyl(0.06, 0.13, 6),
      Bd,
      limb(sx * 0.35, hy + 0.25, 0.4, sx * 0.85, hy + 0.65, 0.0),
      J_HEAD,
    );
    p.add(
      cyl(0.0, 0.06, 6),
      Bd,
      limb(sx * 0.85, hy + 0.65, 0.0, sx * 0.95, hy + 1.25, -0.5),
      J_HEAD,
    );
  }
  // Long arms that reach the ground, with great claws.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    bone(p, B, [x, shY, 0], [x * 1.3, 2.5, 0.2], 0.15, arm);
    bone(p, B, [x * 1.3, 2.5, 0.2], [x * 1.3, 0.75, 0.3], 0.12, fore);
    for (let f = -1; f <= 1; f++) {
      p.add(
        cyl(0.0, 0.06, 4),
        Bd,
        limb(x * 1.3 + f * 0.14, 0.75, 0.3, x * 1.3 + f * 0.2, 0.05, 0.75),
        fore,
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
    ...legJoints(hipY, 0.55, 0.35),
    {
      pivot: [0, 3.95, 0.15],
      parent: J_SPINE,
      base: -0.4,
      swing: 0.35,
      freq: 1,
      idle: 0.25,
      roll: 0.15,
    },
    { pivot: [shX * 1.3, 2.5, 0.2], parent: J_ARM_L, base: 0.25, idle: 0.05, reach: -0.4 },
    { pivot: [-shX * 1.3, 2.5, 0.2], parent: J_ARM_R, base: 0.25, idle: 0.05, reach: -0.4 },
    ...shinJoints(kneeY, 0.63, 0.4),
  ];
  return {
    name: 'bell-eater',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.witch, edge: GLOW.ash, height: 5.5, roughness: 0.75, metallic: 0.15 },
    height: 5.6,
    stride: 2.6,
  };
}

// ---------------------------------------------------------------- the warden --

export function wardenBody(): Body {
  const p = new Parts(true);
  const S = lin(SURFACE.steel);
  const Sd = lin(SURFACE.steelDark);
  const plum = lin(SURFACE.plum);
  const leather = lin(SURFACE.leather);
  const hipY = 0.95;
  const kneeY = 0.52;
  const shY = 1.47;
  const shX = 0.26;
  const elY = 1.2;
  const wrY = 0.96;
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * 0.12;
    p.add(cyl(0.075, 0.09, 8), Sd, limb(x, hipY, 0, x, kneeY, 0), leg);
    p.add(ball(0.07, 1), S, trs(x, kneeY, 0.04), shin);
    p.add(cyl(0.06, 0.075, 8), S, limb(x, kneeY, 0, x, 0.08, 0), shin);
    p.add(box({ size: [0.11, 0.08, 0.24] }), Sd, trs(x, 0.04, 0.05), shin);
  }
  // Hips: fauld, belt and a plum tabard front.
  p.add(cyl(0.22, 0.28, 10), S, trs(0, hipY - 0.04, 0, 0, 0, 0, 1, 0.26, 0.85), J_STILL);
  p.add(box({ size: [0.24, 0.46, 0.025] }), plum, trs(0, hipY - 0.2, 0.25, -0.1), J_STILL);
  p.add(
    torus({ radius: 0.235, tube: 0.03, segments: [5, 18] }),
    leather,
    trs(0, hipY + 0.1, 0, 0, 0, 0, 1, 1, 0.8),
    J_SPINE,
  );
  // Cuirass and gorget.
  p.add(cyl(0.26, 0.21, 10), S, trs(0, 1.27, 0, 0, 0, 0, 1, 0.42, 0.74), J_SPINE);
  p.add(
    box({ size: [0.03, 0.34, 0.03] }),
    lin(SURFACE.stoneLight),
    trs(0, 1.27, 0.19, -0.12),
    J_SPINE,
  );
  p.add(cyl(0.12, 0.16, 10), Sd, trs(0, 1.52, 0, 0, 0, 0, 1, 0.1, 1), J_SPINE);
  for (const side of [1, -1]) {
    p.add(
      ball(0.15),
      S,
      trs(side * shX, shY + 0.03, 0, 0, 0, side * -0.25, 1.1, 0.7, 1.05),
      J_SPINE,
    );
  }
  // Cape.
  p.add(box({ size: [0.52, 1.12, 0.03] }), plum, trs(0, shY - 0.55, -0.2, 0.06), J_EXTRA);
  p.add(box({ size: [0.6, 0.08, 0.06] }), plum, trs(0, shY + 0.02, -0.17), J_EXTRA);
  // Helm: a great helm with a dark visor slit and a low crest.
  const hy = 1.7;
  p.add(cyl(0.135, 0.14, 10), S, trs(0, hy, 0, 0, 0, 0, 1, 0.28, 1), J_HEAD);
  p.add(ball(0.135), S, trs(0, hy + 0.13, 0, 0, 0, 0, 1, 0.55, 1), J_HEAD);
  p.add(box({ size: [0.19, 0.025, 0.03] }), lin(SURFACE.socket), trs(0, hy + 0.03, 0.13), J_HEAD);
  p.add(box({ size: [0.025, 0.08, 0.3] }), Sd, trs(0, hy + 0.2, -0.01), J_HEAD);
  // Arms.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    p.add(cyl(0.055, 0.065, 8), Sd, limb(x, shY, 0, x + side * 0.03, elY, 0), arm);
    p.add(ball(0.06, 0), S, trs(x + side * 0.03, elY, 0), fore);
    p.add(cyl(0.05, 0.06, 8), S, limb(x + side * 0.03, elY, 0, x + side * 0.03, wrY, 0), fore);
    p.add(box({ size: [0.08, 0.1, 0.1] }), Sd, trs(x + side * 0.03, wrY - 0.05, 0), fore);
  }
  // Round shield on the left forearm: a plum field, a steel rim and boss.
  const sx = shX + 0.13;
  p.add(cyl(0.3, 0.3, 16), plum, trs(sx, 1.08, 0.05, 0, 0, PI / 2, 1, 0.04, 1), J_FORE_L);
  p.add(
    torus({ radius: 0.3, tube: 0.025, segments: [5, 20] }),
    S,
    trs(sx + 0.005, 1.08, 0.05, 0, 0, PI / 2),
    J_FORE_L,
  );
  p.add(ball(0.07), S, trs(sx + 0.03, 1.08, 0.05, 0, 0, 0, 0.6, 1, 1), J_FORE_L);
  // The sword in the right hand: grip, guard, a moon-silver blade that glows.
  const gx = -shX - 0.03;
  const gy = wrY - 0.05;
  p.add(box({ size: [0.03, 0.2, 0.03] }), leather, trs(gx, gy, 0.02, 1.1), J_FORE_R);
  p.add(ball(0.035, 0), S, trs(gx, gy + 0.04, -0.08), J_FORE_R);
  p.add(box({ size: [0.24, 0.035, 0.04] }), S, trs(gx, gy - 0.04, 0.12, 1.1), J_FORE_R);
  p.add(
    box({ size: [0.055, 1, 0.012] }),
    GLOW.sword,
    limb(gx, gy - 0.05, 0.13, gx, gy - 0.38, 1.0),
    J_FORE_R,
    1.3,
  );
  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    { pivot: [0, hipY, 0], base: 0.05, swing: 0.03, freq: 2, roll: 0.04, idle: 0.02 },
    { pivot: [0, 1.58, 0], parent: J_SPINE, base: 0.02, idle: 0.05 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: -0.15,
      swing: 0.3,
      phase: PI,
      idle: 0.04,
      rollBase: 0.15,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: -0.2,
      swing: 0.25,
      phase: 0,
      reach: -1.2,
      idle: 0.04,
      rollBase: -0.1,
    },
    ...legJoints(hipY, 0.12, 0.55),
    {
      pivot: [0, shY, -0.18],
      parent: J_SPINE,
      base: 0.08,
      swing: 0.1,
      freq: 2,
      idle: 0.04,
      reach: 0.4,
    },
    { pivot: [shX + 0.03, elY, 0], parent: J_ARM_L, base: -0.9, idle: 0.04 },
    { pivot: [-shX - 0.03, elY, 0], parent: J_ARM_R, base: -0.4, reach: -0.3, idle: 0.04 },
    ...shinJoints(kneeY, 0.12, 0.6),
  ];
  return {
    name: 'warden',
    geometry: p.build(),
    joints,
    look: { glow: GLOW.sword, edge: GLOW.ash, height: 1.9, roughness: 0.38, metallic: 0.75 },
    height: 1.9,
    stride: 1.4,
  };
}

/** Bodies in `ENEMY_KINDS` order. */
export function deadBodies(): Body[] {
  return [shamblerBody(), wraithBody(), bruteBody(), graveKnightBody(), bellEaterBody()];
}
