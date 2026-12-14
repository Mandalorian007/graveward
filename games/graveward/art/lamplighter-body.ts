/**
 * The Lamplighter's body: one merged mesh and a joint table for the rig material (`rig.ts`),
 * built once. Same joint layout as every humanoid (see `bodies.ts`); joint 7, the extra, is her
 * pole.
 *
 * Read from above at 40 to 100 px, she must never be taken for the Warden. He is broad, pale
 * steel and violet, with a shield and a sword. She is narrow and tall: a pointed hood, a short
 * dark cape over a long green coat that flares to the calf, and a pole taller than she is with a
 * lantern hung from its crook. The lantern's flame is the only thing on her that glows.
 *
 * - Front: the pale gaunt face under the hood's brim, a pale scarf, buttons down the coat, the
 *   pole in the right hand in front of her.
 * - Back: the hood's point, the dark cape with its pale braid, the scarf's tail, the long coat
 *   split up the back, a satchel on the left hip. The pole and the lantern stand clear above.
 */
import {
  box,
  flatShade,
  type Geometry,
  lathe,
} from '@thunderclap-engine/engine/geom';
import {
  type Body,
  bake,
  ball,
  cyl,
  J_ARM_L,
  J_ARM_R,
  J_EXTRA,
  J_FORE_L,
  J_FORE_R,
  J_HEAD,
  J_LEG_L,
  J_LEG_R,
  J_SHIN_L,
  J_SHIN_R,
  J_SPINE,
  J_STILL,
  legJoints,
  scaled,
  seg,
  shinJoints,
} from './bodies';
import { limb, Parts, sheet, trs } from './geo';
import { FIRE, GLOW, LAMP, lin, mul, SURFACE } from './palette';
import type { Joint } from './rig';

/** The Lamplighter's height (to the hood's point) and footprint radius. */
export const LAMPLIGHTER_HEIGHT = 2.3;
export const LAMPLIGHTER_RADIUS = 0.5;

const PI = Math.PI;
type V3 = readonly [number, number, number];

/** The rig's joint rotation (pitch about x, then roll about z), about `pivot`. */
function turn(p: V3, pivot: V3, ax: number, az: number): V3 {
  const x = p[0] - pivot[0];
  const y = p[1] - pivot[1];
  const z = p[2] - pivot[2];
  const y1 = y * Math.cos(ax) - z * Math.sin(ax);
  const z1 = y * Math.sin(ax) + z * Math.cos(ax);
  return [
    x * Math.cos(az) - y1 * Math.sin(az) + pivot[0],
    x * Math.sin(az) + y1 * Math.cos(az) + pivot[1],
    z1 + pivot[2],
  ];
}

export interface LamplighterBody extends Body {
  /** Where the lantern's flame hangs at rest, in model space (metres, facing +z). */
  lantern: V3;
}

export function lamplighterBody(smooth = false): LamplighterBody {
  const p = new Parts(true);
  const F = (g: Geometry): Geometry => (smooth ? g : flatShade(g));
  const turned = (profile: number[], sides = 8): Geometry => F(lathe(profile, { segments: sides }));
  const coat = LAMP.coat;
  const coatD = LAMP.coatDark;
  const braid = LAMP.coatLight;
  // Everything that is not her coat is a grey: pale wrappings, dark wool, leather, old iron.
  const pale = mul(lin(SURFACE.wraithPale), 0.95);
  const skin = mul(lin(SURFACE.bone), 0.9);
  const wool = mul(lin(SURFACE.cloth), 1.2);
  const dark = lin(SURFACE.pitch);
  const leather = lin(SURFACE.leather);
  const wood = lin(SURFACE.wood);
  const iron = lin(SURFACE.ironWorn);
  const brass = mul(lin(SURFACE.bronze), 0.9);

  const hipY = 1.0;
  const kneeY = 0.53;
  const shY = 1.5;
  const shX = 0.21;
  const elY = 1.22;
  const wrY = 0.96;
  const hipX = 0.1;
  const legSwing = 0.56;

  // Legs: thin, in dark wool, with tall leather boots turned down below the knee.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, wool, [x, hipY, 0], [x, kneeY, 0], 0.078, 0.06, leg, 6);
    seg(p, leather, [x, kneeY + 0.02, 0], [x, 0.08, 0], 0.062, 0.05, shin, 6);
    p.add(F(cyl(0.074, 0.068, 6)), dark, trs(x, kneeY - 0.07, 0, 0, 0, 0, 1, 0.07, 1), shin);
    p.add(F(ball(0.07, 0)), leather, trs(x, 0.05, 0.05, 0, 0, 0, 1, 0.62, 1.75), shin);
  }

  // The coat's body: narrow at the waist, a little deeper at the chest, buttoned down the front.
  const trunk = trs(0, 0, 0, 0, 0, 0, 1, 1, 0.74);
  p.add(turned([0.175, 0.98, 0.19, 1.1, 0.22, 1.3, 0.2, 1.44, 0.12, 1.54]), coat, trunk, J_SPINE);
  p.add(F(box({ size: [0.055, 0.44, 0.014] })), coatD, trs(0, 1.23, 0.158), J_SPINE);
  for (let i = 0; i < 4; i++) {
    p.add(F(ball(0.017, 0)), pale, trs(0, 1.07 + i * 0.105, 0.168), J_SPINE);
  }
  // The belt, its buckle, a satchel of wicks on the left hip and an oil flask on the right.
  p.add(turned([0.2, 0.99, 0.207, 1.03, 0.2, 1.07]), leather, trunk, J_SPINE);
  p.add(F(box({ size: [0.07, 0.065, 0.02] })), pale, trs(0, 1.03, 0.158), J_SPINE);
  p.add(F(box({ size: [0.09, 0.17, 0.15] })), leather, trs(0.215, 0.92, -0.04), J_SPINE);
  p.add(F(box({ size: [0.1, 0.07, 0.16] })), mul(leather, 1.5), trs(0.22, 0.98, -0.04), J_SPINE);
  p.add(F(box({ size: [0.02, 0.03, 0.03] })), pale, trs(0.272, 0.955, -0.04), J_SPINE);
  p.add(F(cyl(0.03, 0.042, 6)), brass, trs(-0.205, 0.93, 0.03, 0, 0, 0, 1, 0.13, 1), J_SPINE);
  p.add(F(cyl(0.014, 0.014, 5)), dark, trs(-0.205, 1.01, 0.03, 0, 0, 0, 1, 0.04, 1), J_SPINE);
  // The satchel's strap, from the right shoulder to the left hip.
  for (let i = 0; i < 4; i++) {
    const a0 = -0.9 + i * 0.48;
    const a1 = a0 + 0.48;
    const y0 = 1.44 - i * 0.1;
    const r0 = 0.216 - Math.abs(i - 1.5) * 0.008;
    p.add(
      F(box({ size: [0.04, 1, 0.012] })),
      leather,
      limb(
        Math.sin(a0) * r0,
        y0,
        Math.cos(a0) * r0 * 0.76,
        Math.sin(a1) * r0,
        y0 - 0.1,
        Math.cos(a1) * r0 * 0.76,
      ),
      J_SPINE,
    );
  }

  // The coat's skirt: cloth, hung from the belt, open down the front so her stride shows, split
  // up the back. It trails and ripples at the back; the front edges barely move.
  const skirtTop = 1.03;
  const skirtHem = 0.34;
  const skirtAt = (u: number, v: number, o: number[]): void => {
    const th = (u - 0.5) * 5.5;
    const pleat = Math.cos(u * PI * 14) * 0.03 * Math.min(1, v * 1.5);
    const r = 0.2 + 0.2 * v + pleat;
    // Worn: the hem hangs unevenly, and a notch is cut up the middle of the back.
    const worn = v > 0.8 ? (v - 0.8) * 5 * 0.06 * Math.sin(u * 53.0) * Math.sin(u * 19.0 + 0.7) : 0;
    const vent = Math.max(0, 1 - Math.abs(u - 0.5) * 16) * 0.2 * v * v;
    o[0] = Math.sin(th) * r;
    o[1] = skirtTop + (skirtHem - skirtTop) * v * (1 - vent) + worn;
    o[2] = -Math.cos(th) * r * 0.82;
  };
  const skirtW = (u: number, v: number): number => {
    const back = Math.cos((u - 0.5) * 2.75) ** 2;
    return v * (0.22 + 0.78 * back);
  };
  const hemAt = 0.9;
  p.cloth(
    sheet(
      26,
      6,
      (u, v, o) => skirtAt(u, v * hemAt, o),
      (u, v) => skirtW(u, v * hemAt),
    ),
    coat,
    J_STILL,
    0.2,
  );
  // A darker, mud-stained band at the hem.
  p.cloth(
    sheet(
      26,
      1,
      (u, v, o) => skirtAt(u, hemAt + v * (1 - hemAt), o),
      (u, v) => skirtW(u, hemAt + v * (1 - hemAt)),
    ),
    coatD,
    J_STILL,
    0.1,
  );

  // The cape: short, dark, ten-sided, with a pale braid at its edge. It is what makes her
  // shoulders from above.
  const capeM = trs(0, 0, -0.01, 0, 0, 0, 1, 1, 0.84);
  p.add(turned([0.35, 1.3, 0.325, 1.41, 0.22, 1.52, 0.11, 1.6], 10), coatD, capeM, J_SPINE);
  p.add(turned([0.356, 1.285, 0.362, 1.312, 0.346, 1.322], 10), braid, capeM, J_SPINE);
  // The scarf: pale wrappings at the throat, and a tail of them down her back.
  p.add(turned([0.125, 1.52, 0.142, 1.585, 0.118, 1.64], 8), pale, undefined, J_SPINE);
  p.cloth(
    sheet(
      2,
      4,
      (u, v, o) => {
        o[0] = 0.06 + (u - 0.5) * 0.11;
        o[1] = 1.6 - v * 0.62;
        o[2] = -0.19 - 0.1 * Math.sin(v * PI * 0.5) - 0.06 * v;
      },
      (_u, v) => v * 0.7,
    ),
    pale,
    J_SPINE,
    0.12,
  );

  // The head: a gaunt pale face with dark sockets, deep in a pointed hood whose brim overhangs it.
  p.add(F(ball(0.1, 1)), skin, trs(0, 1.715, 0.06, 0, 0, 0, 0.8, 1.15, 0.9), J_HEAD);
  for (const side of [1, -1]) {
    p.add(F(ball(0.022, 0)), dark, trs(side * 0.036, 1.74, 0.14, 0, 0, 0, 1.2, 0.8, 0.6), J_HEAD);
  }
  p.add(F(box({ size: [0.05, 0.012, 0.02] })), dark, trs(0, 1.66, 0.143), J_HEAD);
  const hoodM = trs(0, 1.66, 0.075, -1.2, 0, 0, 1, 1.12, 1);
  p.add(
    turned([0.16, 0, 0.172, 0.09, 0.15, 0.2, 0.09, 0.29, 0.03, 0.345, 0, 0.36], 8),
    coatD,
    hoodM,
    J_HEAD,
  );
  p.add(turned([0.163, -0.012, 0.178, 0.012, 0.165, 0.03], 8), braid, hoodM, J_HEAD);

  // Arms: thin sleeves in the coat's green, pale cuffs, leather gloves.
  const armBase = { l: 0.04, r: -0.22 };
  const armRoll = { l: 0.1, r: -0.16 };
  const foreBase = { l: -0.22, r: -0.85 };
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * (shX + 0.035);
    p.add(F(ball(0.075, 0)), coat, trs(side * shX, shY - 0.02, 0), arm);
    seg(p, coat, [side * (shX + 0.01), shY - 0.02, 0], [x, elY, 0], 0.066, 0.054, arm, 6);
    seg(p, coat, [x, elY + 0.01, 0], [x, wrY + 0.02, 0], 0.056, 0.064, fore, 6);
    p.add(F(cyl(0.07, 0.07, 6)), braid, trs(x, wrY + 0.015, 0, 0, 0, 0, 1, 0.035, 1), fore);
    p.add(F(ball(0.05, 0)), leather, trs(x, wrY - 0.045, 0, 0, 0, 0, 0.9, 1.15, 0.9), fore);
  }

  // Where the right hand comes to rest: the pole stands through it.
  const spineBase = 0.05;
  const handRest: V3 = [-(shX + 0.035), wrY - 0.045, 0];
  let grip = turn(handRest, [-(shX + 0.035), elY, 0], foreBase.r, 0);
  grip = turn(grip, [-shX, shY, 0], armBase.r, armRoll.r);
  grip = turn(grip, [0, hipY, 0], spineBase, 0);
  const gx = grip[0];
  const gz = grip[2] + 0.02;
  const poleFoot = 0.04;
  const poleTop = 2.3;
  // The pole: weathered wood, an iron shoe, a leather grip, and an iron crook at the top.
  seg(p, wood, [gx, poleFoot, gz], [gx, poleTop, gz], 0.024, 0.02, J_EXTRA, 6);
  p.add(F(cyl(0.028, 0.02, 6)), iron, trs(gx, poleFoot + 0.05, gz, 0, 0, 0, 1, 0.1, 1), J_EXTRA);
  p.add(F(cyl(0.03, 0.03, 6)), leather, trs(gx, grip[1], gz, 0, 0, 0, 1, 0.22, 1), J_EXTRA);
  p.add(F(cyl(0.03, 0.03, 6)), iron, trs(gx, poleTop - 0.03, gz, 0, 0, 0, 1, 0.08, 1), J_EXTRA);
  const hookZ = gz + 0.25;
  const hookY = poleTop + 0.05;
  seg(p, iron, [gx, poleTop, gz], [gx, poleTop + 0.11, gz + 0.09], 0.016, 0.014, J_EXTRA, 5);
  seg(p, iron, [gx, poleTop + 0.11, gz + 0.09], [gx, hookY, hookZ], 0.014, 0.012, J_EXTRA, 5);
  // The lantern: an iron cage with a brass cap, hung from the crook on a short chain. Its flame
  // is the one thing on her that glows.
  const lanY = hookY - 0.31;
  seg(p, iron, [gx, hookY, hookZ], [gx, lanY + 0.2, hookZ], 0.008, 0.008, J_EXTRA, 4);
  const lanW = 0.085;
  p.add(
    turned([0.125, 0, 0.07, 0.05, 0.02, 0.1], 4),
    brass,
    trs(gx, lanY + 0.12, hookZ, 0, PI / 4, 0),
    J_EXTRA,
  );
  p.add(
    F(box({ size: [lanW * 2.3, 0.022, lanW * 2.3] })),
    iron,
    trs(gx, lanY + 0.115, hookZ),
    J_EXTRA,
  );
  p.add(
    F(box({ size: [lanW * 2.3, 0.03, lanW * 2.3] })),
    iron,
    trs(gx, lanY - 0.115, hookZ),
    J_EXTRA,
  );
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      p.add(
        F(box({ size: [0.018, 0.22, 0.018] })),
        iron,
        trs(gx + sx * lanW, lanY, hookZ + sz * lanW),
        J_EXTRA,
      );
    }
  }
  // The glass and the flame in it: pale tallow, the fires' colour, never Candlelight's orange.
  p.add(
    F(box({ size: [lanW * 1.75, 0.2, lanW * 1.75] })),
    mul(FIRE.brazierCore, 0.9),
    trs(gx, lanY, hookZ),
    J_EXTRA,
    1.5,
  );

  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    // A stoop: she leans into the walk and a little more into a cast.
    {
      pivot: [0, hipY, 0],
      base: spineBase,
      swing: 0.03,
      freq: 2,
      roll: 0.04,
      idle: 0.018,
      reach: 0.1,
    },
    // The head is bowed under the hood; she looks up as the lantern goes out in front of her.
    { pivot: [0, 1.6, 0], parent: J_SPINE, base: 0.1, idle: 0.04, reach: -0.22 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: armBase.l,
      swing: 0.34,
      phase: PI,
      idle: 0.03,
      rollBase: armRoll.l,
      reach: 0.25,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: armBase.r,
      swing: 0.03,
      freq: 2,
      idle: 0.012,
      rollBase: armRoll.r,
      reach: -0.42,
    },
    ...legJoints(hipY, hipX, legSwing),
    // The pole turns about its foot: it nods with her step, and a cast swings the lantern out.
    {
      pivot: [gx, poleFoot, gz],
      parent: J_SPINE,
      swing: 0.022,
      freq: 2,
      idle: 0.012,
      reach: 0.3,
    },
    {
      pivot: [shX + 0.035, elY, 0],
      parent: J_ARM_L,
      base: foreBase.l,
      swing: 0.16,
      phase: PI,
      idle: 0.03,
    },
    { pivot: [-(shX + 0.035), elY, 0], parent: J_ARM_R, base: foreBase.r, idle: 0.012 },
    ...shinJoints(kneeY, hipX, 0.9),
  ];
  const k = LAMPLIGHTER_HEIGHT / 1.9;
  return {
    name: 'lamplighter',
    geometry: scaled(bake(p.build(), 1.9, 0.3, 0.2), joints, k),
    joints,
    look: {
      glow: mul(FIRE.brazier, 1.25),
      edge: GLOW.ash,
      height: LAMPLIGHTER_HEIGHT,
      roughness: 0.85,
      // No polished plate on her: every grey is wool, leather, wood or old iron.
      metallic: 0,
      rim: 0.22,
      cap: 0.9,
      cloth: [0.03 * k, 0.24 * k, 0.03 * k, 0.07 * k],
      hero: true,
      ground: 0.12,
      fill: 0.16,
    },
    height: LAMPLIGHTER_HEIGHT,
    stride: 4 * hipY * Math.sin(legSwing) * k,
    lantern: [gx * k, lanY * k, hookZ * k],
  };
}
