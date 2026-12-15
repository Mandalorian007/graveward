/**
 * The Warden's body: one merged mesh plus a joint table for the rig material (`rig.ts`), built
 * once at start. The dead are built in `dead-bodies.ts`; this file keeps the sizes of each kind
 * (`KIND_HEIGHT`, `KIND_RADIUS`) that the rules of drawing share.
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
  flatShade,
  type Geometry,
  icosphere,
  lathe,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import { addKit, kitSkips, type WardenKit } from './gear';
import { limb, Parts, sheet, trs } from './geo';
import { BRASS, GLOW, HERO, lin, mul, type Rgb, SURFACE } from './palette';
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

export function cyl(rTop: number, rBot: number, sides = 6): Geometry {
  return cylinder({ radius: [rTop, rBot], height: 1, segments: [sides, 1] });
}

export function ball(r: number, sub = 1): Geometry {
  return icosphere({ radius: r, subdivisions: sub });
}

/** A tapered limb from `a` (radius `ra`) to `b` (radius `rb`). */
export function seg(
  p: Parts,
  c: Rgb,
  a: V3,
  b: V3,
  ra: number,
  rb: number,
  joint: number,
  sides = 6,
) {
  // The unit cylinder's top (+y) lands on `b`.
  p.add(cyl(rb, ra, sides), c, limb(a[0], a[1], a[2], b[0], b[1], b[2]), joint);
}

/** Leg joints for a humanoid with hips at `hipY`, spread `x`. */
export function legJoints(hipY: number, x: number, swing: number): Joint[] {
  return [
    { pivot: [x, hipY, 0], swing, phase: 0, idle: 0.02 },
    { pivot: [-x, hipY, 0], swing, phase: PI, idle: 0.02 },
  ];
}

export function shinJoints(kneeY: number, x: number, knee: number): Joint[] {
  return [
    { pivot: [x, kneeY, 0], parent: J_LEG_L, base: knee * 0.5, swing: knee * 0.5, phase: -PI / 2 },
    { pivot: [-x, kneeY, 0], parent: J_LEG_R, base: knee * 0.5, swing: knee * 0.5, phase: PI / 2 },
  ];
}

/** Scale a finished body about its feet (geometry and joint pivots). */
export function scaled(g: Geometry, joints: Joint[], k: number): Geometry {
  transformGeometry(g, trs(0, 0, 0, 0, 0, 0, k));
  for (const j of joints) j.pivot = [j.pivot[0] * k, j.pivot[1] * k, j.pivot[2] * k];
  return g;
}

/** A flat plate cut to `outline` (x, y pairs), `depth` thick, with chamfered edges. */
export function cut(outline: number[], depth: number, bevel = 0): Geometry {
  return extrude(outline, { depth, bevel });
}

/**
 * Paint the form into the colours, once, at build: a surface that faces the sky is lighter, one
 * that faces the ground darker, and everything darkens a little toward the feet. Lights come
 * and go across a body in the night; this stays, so its masses read in any light. Glowing parts
 * are left alone.
 */
export function bake(g: Geometry, height: number, sky = 0.2, feet = 0.12): Geometry {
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

// ---------------------------------------------------------------- the warden --

/**
 * The Warden, read from above at 40 to 100 px, from every side. He is the knight of the look
 * reference (`pitch-demo.html`): steel plate, a deep red cloak, an old brass pommel. The rule for him
 * is that no facing shows one colour only: pale steel and his red are both in view whichever way
 * he turns (`hero.test.ts` counts them).
 *
 * - Front: a beaked helm with a lit sight and a steel comb, layered pauldrons, a breastplate, a
 *   red tabard, the heater shield with his steel device on the left, the long bright sword with a
 *   brass pommel on the right.
 * - Back: the red cape hangs between the pauldrons and is narrower than they are, so the
 *   helm, both shoulders, both arms, the shield's rim, the sword and the greaves below its hem
 *   stay steel around it. A darker band of the same red edges the hem.
 * - Above all of it: the plume on the helm and the pennon on his back-standard, both red,
 *   both streaming when he runs.
 */
export function wardenBody(smooth = false, kit?: WardenKit): Body {
  const p = new Parts(true);
  // What he wears takes the place of some of his own plate (`gear.ts`).
  const skip = kitSkips(kit);
  // Plate is hammered to planes: every steel part is flat-shaded, so each facet takes the moon
  // or a fire at its own angle and the edge between two of them is a hard line.
  const F = (g: Geometry): Geometry => (smooth ? g : flatShade(g));
  /** A turned plate with flat facets; `turn` (radians about y) puts an edge or a face forward. */
  const plate = (profile: number[], sides = 8, turn = 0): Geometry => {
    const g = F(lathe(profile, { segments: sides }));
    return turn ? transformGeometry(g, trs(0, 0, 0, 0, turn, 0)) : g;
  };
  /** A tapered plate limb from `a` to `b`, flat-faced. */
  const bar = (c: Rgb, a: V3, b: V3, ra: number, rb: number, joint: number, sides = 6): void => {
    p.add(F(cyl(rb, ra, sides)), c, limb(a[0], a[1], a[2], b[0], b[1], b[2]), joint);
  };
  /** A rivet head: a small bright stud. */
  const rivet = (x: number, y: number, z: number, joint: number, r = 0.013): void => {
    p.add(F(ball(r, 0)), T, trs(x, y, z), joint);
  };
  /** A leather strap round a limb at `at`, `r` wide, with a small buckle on its outer face. */
  const strap = (at: V3, r: number, h: number, joint: number): void => {
    p.add(F(cyl(r, r, 8)), leather, trs(at[0], at[1], at[2], 0, 0, 0, 1, h, 1), joint);
    const out = at[0] >= 0 ? 1 : -1;
    p.add(F(box({ size: [0.016, h * 1.3, 0.04] })), T, trs(at[0] + out * r, at[1], at[2]), joint);
  };
  // Three values of steel and the dark between them. The plates are dark polished steel, which
  // the rig lights like a mirror of the sky; the trims are bright, and it is the trims and the
  // dark gaps that draw him at 22 m.
  const T = mul(lin(SURFACE.steel), 0.62);
  const S = mul(lin(SURFACE.steel), 0.27);
  const Sd = mul(lin(SURFACE.steelDark), 0.34);
  const M = mul(lin(SURFACE.mail), 0.3);
  const dark = lin(SURFACE.pitch);
  const leather = lin(SURFACE.leather);
  const cloak = HERO.cloak;
  const cloakD = HERO.cloakDark;
  /** Old brass, on the sword's pommel only: anything larger costs him bright steel. */
  const brass = BRASS.brass;
  const hipY = 0.98;
  const kneeY = 0.53;
  const shY = 1.5;
  const shX = 0.3;
  const elY = 1.22;
  const wrY = 0.97;
  const hipX = 0.14;
  const legSwing = 0.62;

  // Legs: dark mail at the thigh under a ridged cuisse, a bright winged knee, a ridged greave
  // with a bright band at the ankle, a pointed foot.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, M, [x, hipY, 0], [x, kneeY, 0], 0.1, 0.078, leg, 6);
    p.add(
      plate([0.09, 0, 0.118, 0.08, 0.124, 0.25, 0.104, 0.34], 6, PI / 6),
      S,
      trs(x + side * 0.012, 0.585, 0.02, 0, 0, 0, 1, 1, 0.95),
      leg,
    );
    p.add(
      plate([0.127, 0.25, 0.13, 0.295, 0.108, 0.345], 6, PI / 6),
      T,
      trs(x + side * 0.012, 0.585, 0.02, 0, 0, 0, 1, 1, 0.95),
      leg,
    );
    p.add(F(ball(0.094, 0)), T, trs(x, kneeY, 0.05, 0, 0, 0, 1, 1.05, 0.95), shin);
    p.add(
      F(cut([0, 0.085, -0.03, 0, 0, -0.085, 0.075, 0], 0.02)),
      S,
      trs(x + side * 0.095, kneeY, 0.0, 0, side * (PI / 2), 0),
      shin,
    );
    p.add(
      plate([0.07, 0.085, 0.086, 0.2, 0.112, 0.35, 0.102, 0.44, 0.08, 0.49], 6, PI / 6),
      S,
      trs(x, 0, -0.005, 0, 0, 0, 1, 1, 1.12),
      shin,
    );
    p.add(
      plate([0.084, 0.06, 0.088, 0.115, 0.074, 0.125], 6, PI / 6),
      T,
      trs(x, 0, -0.005, 0, 0, 0, 1, 1, 1.15),
      shin,
    );
    strap([x, 0.27, -0.005], 0.112, 0.028, shin);
    p.add(F(ball(0.086, 0)), Sd, trs(x, 0.055, 0.06, 0, 0, 0, 1, 0.66, 1.6), shin);
    bar(Sd, [x, 0.06, 0.12], [x, 0.028, 0.31], 0.074, 0.012, shin, 4);
  }
  // Hips: a fauld of three lames, each wider than the one above, dark and mid by turns, each
  // with a bright lower edge. Dark mail shows under the last.
  const hipM = trs(0, 0, 0, 0, 0, 0, 1, 1, 0.82);
  p.add(plate([0.245, 0.955, 0.228, 1.06], 8), S, hipM, J_STILL);
  p.add(plate([0.28, 0.86, 0.252, 0.965], 8), Sd, hipM, J_STILL);
  p.add(plate([0.312, 0.765, 0.284, 0.87], 8), S, hipM, J_STILL);
  p.add(plate([0.318, 0.75, 0.318, 0.79, 0.3, 0.8], 8), T, hipM, J_STILL);
  p.add(plate([0.284, 0.85, 0.286, 0.882, 0.27, 0.89], 8), T, hipM, J_STILL);
  p.add(plate([0.3, 0.715, 0.3, 0.76], 8), dark, hipM, J_STILL);
  // The belt is leather, with a steel buckle; the tabard hangs from it.
  p.add(plate([0.236, 1.03, 0.25, 1.075, 0.236, 1.12], 8), leather, hipM, J_SPINE);
  p.add(F(box({ size: [0.09, 0.08, 0.03] })), T, trs(0, 1.075, 0.205), J_SPINE);
  const tabard = sheet(
    2,
    4,
    (u, v, o) => {
      // Cut to a point at the bottom.
      const cutY = 0.12 * (1 - Math.abs(u * 2 - 1)) * v;
      o[0] = (u - 0.5) * 0.25 * (1 - 0.1 * v);
      o[1] = 1.04 - v * 0.5 - cutY;
      o[2] = 0.225 + 0.06 * Math.sin(v * PI * 0.6);
    },
    (_u, v) => v * 0.16,
  );
  p.cloth(tabard, cloak, J_STILL, 0.12);
  // Breast and back: an eight-sided shell with an edge down the front (the keel), narrow at the
  // waist and deep at the chest. Over its lower half a darker plackart, cut off by a bright
  // band across the ribs: the line that divides his trunk at any distance.
  const chestM = trs(0, 0, 0.005, 0, 0, 0, 1, 1, 0.78);
  p.add(
    plate([0.2, 1.08, 0.226, 1.17, 0.276, 1.33, 0.28, 1.41, 0.236, 1.49, 0.15, 1.535], 8),
    S,
    chestM,
    J_SPINE,
  );
  p.add(plate([0.212, 1.085, 0.238, 1.17, 0.268, 1.265], 8), Sd, chestM, J_SPINE);
  p.add(plate([0.27, 1.245, 0.283, 1.29, 0.272, 1.3], 8), T, chestM, J_SPINE);
  // The gorget: a dark collar, the gap that makes the helm a head, and a bright ring on it.
  p.add(plate([0.135, 1.5, 0.116, 1.6], 8), dark, undefined, J_SPINE);
  p.add(plate([0.165, 1.515, 0.158, 1.555, 0.13, 1.565], 8), T, undefined, J_SPINE);
  // Rivets along the band across the ribs, and a leather baldric from the right shoulder to
  // the left hip, buckled on the chest.
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.36;
    rivet(Math.sin(a) * 0.283, 1.275, 0.005 + Math.cos(a) * 0.283 * 0.78, J_SPINE, 0.012);
  }
  for (let i = 0; i < 4; i++) {
    const a0 = -0.95 + i * 0.5;
    const a1 = a0 + 0.5;
    const y0 = 1.46 - i * 0.09;
    const y1 = y0 - 0.09;
    const r0 = 0.262 - Math.abs(i - 1.5) * 0.012;
    p.add(
      F(box({ size: [0.045, 1, 0.014] })),
      leather,
      limb(
        Math.sin(a0) * r0,
        y0,
        0.005 + Math.cos(a0) * r0 * 0.8,
        Math.sin(a1) * r0,
        y1,
        0.005 + Math.cos(a1) * r0 * 0.8,
      ),
      J_SPINE,
    );
  }
  p.add(F(box({ size: [0.05, 0.05, 0.02] })), T, trs(-0.06, 1.345, 0.225, 0, 0, 0.5), J_SPINE);
  // Pauldrons: three angular lames a side, stepping down and out over the arm, wider than the
  // hips. Steel, dark steel, steel; each lip is a bright line.
  const lameOf = (
    c: Rgb,
    r: number,
    h: number,
    m: Float32Array,
    joint: number,
    lip: Rgb = T,
  ): void => {
    p.add(plate([r, 0, r * 0.88, h * 0.5, r * 0.5, h * 0.94, 0, h], 6, PI / 6), c, m, joint);
    p.add(
      plate([r * 1.1, -h * 0.3, r * 1.12, h * 0.06, r * 0.98, h * 0.14], 6, PI / 6),
      lip,
      m,
      joint,
    );
  };
  for (const side of skip.pauldrons ? [] : [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    lameOf(
      S,
      0.172,
      0.11,
      trs(side * (shX + 0.03), shY + 0.012, 0, 0, 0, side * -0.38, 1.1, 1, 1.22),
      J_SPINE,
    );
    lameOf(
      Sd,
      0.148,
      0.09,
      trs(side * (shX + 0.108), shY - 0.07, 0, 0, 0, side * -0.8, 1.05, 1, 1.2),
      arm,
    );
    lameOf(
      S,
      0.126,
      0.08,
      trs(side * (shX + 0.145), shY - 0.165, 0, 0, 0, side * -1.1, 1, 1, 1.15),
      arm,
    );
    // Three rivets down the top lame, and the strap that holds the pauldron to the arm.
    for (let i = -1; i <= 1; i++) {
      rivet(side * (shX + 0.045), shY + 0.1, i * 0.1, J_SPINE);
    }
    strap([side * (shX + 0.04), shY - 0.2, 0], 0.088, 0.03, arm);
    // A standing guard at the neck edge of each: it catches the light from behind.
    p.add(
      F(box({ size: [0.024, 0.1, 0.25] })),
      T,
      trs(side * (shX - 0.085), shY + 0.12, 0, 0, 0, side * 0.35),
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
    // The hem is worn: it hangs unevenly, torn shorter in places.
    const worn =
      v > 0.8
        ? (v - 0.8) * 5 * 0.07 * (0.5 + 0.5 * Math.sin(u * 61.0) * Math.sin(u * 23.0 + 1.3))
        : 0;
    o[1] = capeTop + (capeHem - capeTop) * v * (1 - 0.3 * tail * tail) + worn;
    o[2] = -Math.cos(th) * r * 0.8 - 0.03 - 0.1 * v;
  };
  p.cloth(
    sheet(
      20,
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
      20,
      1,
      (u, v, o) => capeAt(u, braid + v * (1 - braid), o),
      (_u, v) => braid + v * (1 - braid),
    ),
    cloakD,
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
  p.add(F(ball(0.042, 0)), T, trs(px, 2.18, pz), J_SPINE);
  p.add(F(cyl(0, 0.036, 4)), T, trs(px, poleTop + 0.08, pz, 0, 0, 0, 1, 0.2, 1), J_SPINE);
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
  // Helm: an eight-sided sallet with an edge down the brow, drawn out to a tail behind; a dark
  // pointed visor with a black sight; a bright band at the brim and a steel
  // comb; and a plume of his red that runs back off the crown.
  const hy = 1.75;
  const helmM = trs(0, hy, -0.01, 0, 0, 0, 1, 1, 1.16);
  if (!skip.helm) {
    p.add(
      plate(
        [0.1, -0.165, 0.144, -0.11, 0.168, -0.02, 0.164, 0.06, 0.13, 0.14, 0.07, 0.185, 0, 0.195],
        8,
      ),
      S,
      helmM,
      J_HEAD,
    );
    p.add(plate([0.15, -0.12, 0.176, -0.035, 0.168, -0.02], 8), T, helmM, J_HEAD);
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * (PI / 4);
      rivet(Math.sin(a) * 0.172, hy - 0.06, -0.01 + Math.cos(a) * 0.172 * 1.16, J_HEAD, 0.011);
    }
    // The tail of the sallet, out over the back of the neck.
    p.add(F(ball(0.15, 1)), S, trs(0, hy - 0.085, -0.13, -0.45, 0, 0, 0.92, 0.3, 1.05), J_HEAD);
    // The visor: a four-sided beak, darker than the skull, so he has a face.
    bar(Sd, [0, hy - 0.03, 0.07], [0, hy - 0.08, 0.29], 0.132, 0.016, J_HEAD, 4);
    p.add(box({ size: [0.25, 0.03, 0.09] }), dark, trs(0, hy + 0.035, 0.14), J_HEAD);
    p.add(F(box({ size: [0.03, 0.07, 0.34] })), T, trs(0, hy + 0.185, -0.03, -0.1), J_HEAD);
  }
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
  if (!skip.plume) p.cloth(plume, cloak, J_HEAD, 0.14);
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
  if (!skip.plume) p.cloth(plumeEdge, cloak, J_HEAD, 0.1);
  // Arms: dark mail above the elbow, a bright faceted couter with a wing, a six-sided vambrace,
  // a flared gauntlet with a bright cuff.
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * shX;
    const ex = x + side * 0.03;
    seg(p, M, [x, shY, 0], [ex, elY, 0], 0.076, 0.064, arm, 6);
    p.add(F(ball(0.082, 0)), T, trs(ex, elY, -0.01), fore);
    p.add(F(box({ size: [0.022, 0.11, 0.13] })), S, trs(ex + side * 0.078, elY, -0.01), fore);
    bar(S, [ex, elY - 0.02, 0], [ex, wrY + 0.05, 0], 0.082, 0.062, fore, 6);
    strap([ex, elY - 0.11, 0], 0.083, 0.026, fore);
    bar(T, [ex, wrY + 0.095, 0], [ex, wrY + 0.04, 0], 0.066, 0.088, fore, 6);
    bar(Sd, [ex, wrY + 0.04, 0], [ex, wrY - 0.01, 0], 0.088, 0.092, fore, 6);
    p.add(F(ball(0.072, 0)), M, trs(ex, wrY - 0.055, 0.005, 0, 0, 0, 1, 1.15, 1.05), fore);
  }
  // The shield on the left forearm: a heater with a bright rim, a dark steel face, and his
  // device on it: a steel grave cross on a dark-edged field of red. At rest its top points
  // forward; the bent arm stands it up, its face out and to the sky.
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
  p.add(cut(heater(1.04), 0.035, 0.012), T, face(0), J_FORE_L);
  p.add(cut(heater(0.86), 0.03, 0.01), Sd, face(0.02), J_FORE_L);
  p.add(cut(heater(0.6), 0.03, 0.008), cloakD, face(0.034), J_FORE_L);
  p.add(cut(heater(0.52), 0.03, 0.008), cloak, face(0.044), J_FORE_L);
  // The device: a grave cross in bright steel on the red field.
  const dev = face(0.075);
  const onFace = (ax: number, ay: number, w: number, h: number): void => {
    // Outline x runs up the body and outline y forward: a box laid in the plane of the face.
    const g = F(box({ size: [w, h, 0.014] }));
    transformGeometry(g, trs(ax, ay, 0));
    p.add(g, T, dev, J_FORE_L);
  };
  onFace(0, -0.02, 0.04, 0.3);
  onFace(0, 0.045, 0.17, 0.04);
  // Rivets round the rim.
  for (const [rx, ry] of [
    [-0.185, 0.25],
    [0.185, 0.25],
    [-0.19, 0.08],
    [0.19, 0.08],
    [-0.15, -0.16],
    [0.15, -0.16],
    [0, -0.31],
    [0, 0.275],
  ] as const) {
    const g = F(ball(0.014, 0));
    transformGeometry(g, trs(rx, ry, 0));
    p.add(g, Sd, face(0.04), J_FORE_L);
  }
  // The sword in the right hand: a brass wheel pommel, a long grip, a wide steel cross, and a
  // broad blade.
  const gx = -shX - 0.03;
  const gy = wrY - 0.055;
  const lie = 1.66; // the blade points forward and a little down at rest; the arm raises it
  const dy = Math.cos(lie);
  const dz = Math.sin(lie);
  const on = (d: number): V3 => [gx, gy + dy * d, 0.01 + dz * d];
  if (!skip.sword) {
    const pommel = on(-0.15);
    const cross = on(0.11);
    seg(p, leather, on(-0.13), on(0.1), 0.024, 0.024, J_FORE_R, 6);
    p.add(
      F(ball(0.044, 0)),
      brass,
      trs(pommel[0], pommel[1], pommel[2], 0, 0, 0, 0.6, 1, 1),
      J_FORE_R,
    );
    p.add(
      F(box({ size: [0.36, 0.05, 0.045] })),
      T,
      trs(cross[0], cross[1], cross[2], lie),
      J_FORE_R,
    );
    // The blade is steel, not light: a bright polished flat with a dark fuller down it, ground to
    // a brighter edge on both sides. It lies flat to the sky, so it takes the moon along its
    // whole length and the camera sees its width.
    const bladeLen = 1.16;
    const b0 = on(0.12);
    const bladeM = trs(b0[0], b0[1], b0[2], lie);
    const edgeC = lin(SURFACE.blade);
    p.add(
      F(
        cut(
          [-0.058, 0, 0.058, 0, 0.046, bladeLen * 0.8, 0, bladeLen, -0.046, bladeLen * 0.8],
          0.016,
        ),
      ),
      edgeC,
      bladeM,
      J_FORE_R,
    );
    p.add(
      F(
        cut(
          [
            -0.036,
            0,
            0.036,
            0,
            0.027,
            bladeLen * 0.78,
            0,
            bladeLen * 0.93,
            -0.027,
            bladeLen * 0.78,
          ],
          0.024,
        ),
      ),
      T,
      bladeM,
      J_FORE_R,
    );
    p.add(
      F(cut([-0.011, 0.02, 0.011, 0.02, 0.008, bladeLen * 0.62, -0.008, bladeLen * 0.62], 0.03)),
      Sd,
      bladeM,
      J_FORE_R,
    );
  }
  addKit({ p, smooth, on, lie, face, hy, shX, shY, hipX, kneeY }, kit);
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
    geometry: scaled(bake(p.build(), 1.9, 0.3, 0.2), joints, k),
    joints,
    look: {
      glow: GLOW.sword,
      edge: GLOW.ash,
      height: WARDEN_HEIGHT,
      roughness: 0.4,
      metallic: 0.6,
      rim: 0.3,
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
