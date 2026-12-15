/**
 * The Ossuarist's body: one merged mesh and a joint table for the rig material (`rig.ts`), built
 * once. Same joint layout as every humanoid (see `bodies.ts`); joint 7, the extra, is his spade.
 *
 * Read from above at 40 to 100 px, he must never be taken for the Warden, the Lamplighter or one
 * of the dead. The Warden is steel with a sword and shield; the Lamplighter is narrow, with a
 * pointed hood and a lantern pole. He is broad and stooped: a deep round cowl, a long umber coat
 * to the ankles, a short dark mantle across wide shoulders, and on his back a tall wooden ossuary
 * chest, bound in iron, that stands above his head. The chest is his shape from every side: a
 * square block behind a round hood. In his right hand, blade down, a long gravedigger's spade.
 * Nothing on him glows, and nothing on him is bone: the dead are pale, he is the dark shape
 * among them.
 *
 * - Front: the cowl's dark opening over a shadowed face, a leather apron down the coat, the
 *   spade's shaft and iron blade in front of his right side.
 * - Back: the chest, its lid and iron bands and the straps over his shoulders, over the mantle
 *   and the long coat split up the back.
 */
import { box, flatShade, type Geometry, lathe } from '@thunderclap-engine/engine/geom';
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
import { GLOW, lin, mul, OSS, SURFACE } from './palette';
import type { Joint } from './rig';

/** The Ossuarist's height (to the top of the chest on his back) and footprint radius. */
export const OSSUARIST_HEIGHT = 2.25;
export const OSSUARIST_RADIUS = 0.55;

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

export function ossuaristBody(smooth = false): Body {
  const p = new Parts(true);
  const F = (g: Geometry): Geometry => (smooth ? g : flatShade(g));
  const turned = (profile: number[], sides = 8): Geometry => F(lathe(profile, { segments: sides }));
  const coat = OSS.coat;
  const coatD = OSS.coatDark;
  const seam = OSS.coatLight;
  // Everything that is not his coat is dark: wool, leather, old wood and blackened iron.
  const face = mul(lin(SURFACE.fleshDark), 0.8);
  const wool = mul(lin(SURFACE.cloth), 1.2);
  const dark = lin(SURFACE.pitch);
  const leather = lin(SURFACE.leather);
  const wood = mul(lin(SURFACE.wood), 0.8);
  const chest = OSS.chest;
  const iron = lin(SURFACE.ironWorn);

  const hipY = 0.96;
  const kneeY = 0.5;
  const shY = 1.44;
  const shX = 0.27;
  const elY = 1.15;
  const wrY = 0.9;
  const hipX = 0.12;
  const legSwing = 0.46;

  // Legs: heavy, in dark wool, with thick boots. Mostly under the coat.
  for (const side of [1, -1]) {
    const leg = side > 0 ? J_LEG_L : J_LEG_R;
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    seg(p, wool, [x, hipY, 0], [x, kneeY, 0], 0.095, 0.075, leg, 6);
    seg(p, leather, [x, kneeY + 0.02, 0], [x, 0.08, 0], 0.075, 0.068, shin, 6);
    p.add(F(ball(0.085, 0)), leather, trs(x, 0.06, 0.05, 0, 0, 0, 1.05, 0.66, 1.7), shin);
  }

  // The coat's body: broad and deep, a barrel of a chest under the mantle.
  const trunk = trs(0, 0, 0, 0, 0, 0, 1, 1, 0.8);
  p.add(turned([0.24, 0.94, 0.26, 1.08, 0.29, 1.26, 0.28, 1.4, 0.16, 1.5]), coat, trunk, J_SPINE);
  // A leather apron down the front, a belt, and a ring of keys on the left hip.
  p.add(F(box({ size: [0.24, 0.5, 0.02] })), leather, trs(0, 1.1, 0.235), J_SPINE);
  p.add(turned([0.265, 0.95, 0.272, 0.99, 0.265, 1.03]), leather, trunk, J_SPINE);
  p.add(F(box({ size: [0.07, 0.065, 0.025] })), iron, trs(0, 0.99, 0.22), J_SPINE);
  p.add(F(cyl(0.045, 0.045, 6)), iron, trs(0.27, 0.9, 0.04, PI / 2, 0, 0, 1, 0.02, 1), J_SPINE);
  p.add(F(box({ size: [0.018, 0.1, 0.012] })), iron, trs(0.275, 0.83, 0.05, 0, 0, 0.3), J_SPINE);

  // The coat's skirt: heavy cloth to the ankle, closed in front, split up the back. It hangs
  // and barely moves: he does not hurry.
  const skirtTop = 0.99;
  const skirtHem = 0.12;
  const skirtAt = (u: number, v: number, o: number[]): void => {
    const th = (u - 0.5) * 6.1;
    const pleat = Math.cos(u * PI * 12) * 0.025 * Math.min(1, v * 1.5);
    const r = 0.26 + 0.14 * v + pleat;
    const worn =
      v > 0.85 ? (v - 0.85) * 6 * 0.05 * Math.sin(u * 47.0) * Math.sin(u * 13.0 + 0.4) : 0;
    const vent = Math.max(0, 1 - Math.abs(u - 0.5) * 18) * 0.25 * v * v;
    o[0] = Math.sin(th) * r;
    o[1] = skirtTop + (skirtHem - skirtTop) * v * (1 - vent) + worn;
    o[2] = -Math.cos(th) * r * 0.85;
  };
  const skirtW = (u: number, v: number): number => {
    const back = Math.cos((u - 0.5) * 2.9) ** 2;
    return v * (0.15 + 0.5 * back);
  };
  const hemAt = 0.88;
  p.cloth(
    sheet(
      28,
      6,
      (u, v, o) => skirtAt(u, v * hemAt, o),
      (u, v) => skirtW(u, v * hemAt),
    ),
    coat,
    J_STILL,
    0.18,
  );
  // A darker band at the hem: mud from the graves.
  p.cloth(
    sheet(
      28,
      1,
      (u, v, o) => skirtAt(u, hemAt + v * (1 - hemAt), o),
      (u, v) => skirtW(u, hemAt + v * (1 - hemAt)),
    ),
    coatD,
    J_STILL,
    0.1,
  );

  // The mantle: short, dark, round over the wide shoulders, with a worn pale seam at its edge.
  const mantleM = trs(0, 0, 0, 0, 0, 0, 1, 1, 0.86);
  p.add(turned([0.42, 1.24, 0.4, 1.36, 0.3, 1.47, 0.15, 1.55], 10), coatD, mantleM, J_SPINE);
  p.add(turned([0.425, 1.225, 0.43, 1.25, 0.415, 1.26], 10), seam, mantleM, J_SPINE);

  // The head: a shadowed face deep in a round cowl. The cowl is wide and low, not pointed.
  p.add(F(ball(0.1, 1)), face, trs(0, 1.64, 0.07, 0, 0, 0, 0.85, 1.05, 0.85), J_HEAD);
  for (const side of [1, -1]) {
    p.add(F(ball(0.02, 0)), dark, trs(side * 0.036, 1.67, 0.145, 0, 0, 0, 1.2, 0.7, 0.6), J_HEAD);
  }
  const cowlM = trs(0, 1.56, 0.06, -1.35, 0, 0, 1.1, 1, 1);
  p.add(
    turned([0.19, 0, 0.205, 0.08, 0.2, 0.17, 0.16, 0.25, 0.08, 0.3, 0, 0.31], 9),
    coatD,
    cowlM,
    J_HEAD,
  );
  p.add(turned([0.192, -0.014, 0.21, 0.01, 0.198, 0.03], 9), seam, cowlM, J_HEAD);

  // The ossuary chest on his back: tall, square, old wood, bound in iron, a peaked lid. It stands
  // a hand above his cowl, so his shape from above is a block behind a round hood.
  const cz = -0.37;
  const cw = 0.5;
  const ch = 0.8;
  const cd = 0.3;
  const cy = 1.53;
  p.add(F(box({ size: [cw, ch, cd] })), chest, trs(0, cy, cz), J_SPINE);
  // The lid: a low gable, and a dark iron cap along its ridge.
  p.add(
    F(box({ size: [cw + 0.06, 0.05, cd + 0.06] })),
    mul(chest, 0.7),
    trs(0, cy + ch / 2 + 0.02, cz),
    J_SPINE,
  );
  for (const side of [1, -1]) {
    p.add(
      F(box({ size: [cw * 0.56, 0.035, cd + 0.06] })),
      mul(chest, 0.85),
      trs(side * cw * 0.24, cy + ch / 2 + 0.085, cz, 0, 0, -side * 0.42),
      J_SPINE,
    );
  }
  p.add(F(box({ size: [0.05, 0.05, cd + 0.08] })), iron, trs(0, cy + ch / 2 + 0.14, cz), J_SPINE);
  // Iron bands round the chest, and iron at its four upright edges.
  for (const by of [-0.3, 0.05, 0.32]) {
    p.add(F(box({ size: [cw + 0.025, 0.045, cd + 0.025] })), iron, trs(0, cy + by, cz), J_SPINE);
  }
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      p.add(
        F(box({ size: [0.04, ch + 0.02, 0.04] })),
        iron,
        trs(sx * cw * 0.5, cy, cz + sz * cd * 0.5),
        J_SPINE,
      );
    }
  }
  // A small iron grille in its back: the ossuary's window, dark inside.
  p.add(F(box({ size: [0.2, 0.16, 0.02] })), dark, trs(0, cy + 0.18, cz - cd / 2 - 0.005), J_SPINE);
  for (const gx of [-0.05, 0, 0.05]) {
    p.add(
      F(box({ size: [0.014, 0.17, 0.02] })),
      iron,
      trs(gx, cy + 0.18, cz - cd / 2 - 0.012),
      J_SPINE,
    );
  }
  // The straps that carry it: from over each shoulder down to the chest's foot.
  for (const side of [1, -1]) {
    const x = side * 0.17;
    p.add(F(box({ size: [0.06, 1, 0.025] })), leather, limb(x, 1.12, 0.21, x, 1.5, 0.12), J_SPINE);
    p.add(F(box({ size: [0.06, 1, 0.025] })), leather, limb(x, 1.5, 0.12, x, 1.52, -0.2), J_SPINE);
  }

  // Arms: heavy sleeves in the coat's umber, dark cuffs, leather gloves.
  const armBase = { l: 0.05, r: -0.25 };
  const armRoll = { l: 0.14, r: -0.2 };
  const foreBase = { l: -0.3, r: -0.9 };
  for (const side of [1, -1]) {
    const arm = side > 0 ? J_ARM_L : J_ARM_R;
    const fore = side > 0 ? J_FORE_L : J_FORE_R;
    const x = side * (shX + 0.04);
    p.add(F(ball(0.095, 0)), coat, trs(side * shX, shY - 0.03, 0), arm);
    seg(p, coat, [side * (shX + 0.01), shY - 0.03, 0], [x, elY, 0], 0.085, 0.07, arm, 6);
    seg(p, coat, [x, elY + 0.01, 0], [x, wrY + 0.03, 0], 0.07, 0.078, fore, 6);
    p.add(F(cyl(0.085, 0.085, 6)), coatD, trs(x, wrY + 0.02, 0, 0, 0, 0, 1, 0.045, 1), fore);
    p.add(F(ball(0.062, 0)), leather, trs(x, wrY - 0.04, 0, 0, 0, 0, 0.95, 1.1, 0.95), fore);
  }

  // Where the right hand rests: the spade's shaft stands through it, blade down.
  const spineBase = 0.12;
  const handRest: V3 = [-(shX + 0.04), wrY - 0.04, 0];
  let grip = turn(handRest, [-(shX + 0.04), elY, 0], foreBase.r, 0);
  grip = turn(grip, [-shX, shY, 0], armBase.r, armRoll.r);
  grip = turn(grip, [0, hipY, 0], spineBase, 0);
  const gx = grip[0] - 0.02;
  const gz = grip[2] + 0.03;
  const bladeFoot = 0.06;
  const bladeTop = 0.42;
  const shaftTop = 1.7;
  // The spade: a long ash shaft, an iron socket, a broad iron blade with a worn edge, and a
  // T-grip at the top, above his fist.
  seg(p, wood, [gx, bladeTop, gz], [gx, shaftTop, gz], 0.026, 0.023, J_EXTRA, 6);
  p.add(F(cyl(0.032, 0.04, 6)), iron, trs(gx, bladeTop + 0.03, gz, 0, 0, 0, 1, 0.12, 1), J_EXTRA);
  p.add(
    F(box({ size: [0.24, bladeTop - bladeFoot, 0.025] })),
    iron,
    trs(gx, (bladeTop + bladeFoot) / 2, gz),
    J_EXTRA,
  );
  p.add(
    F(box({ size: [0.2, 0.03, 0.027] })),
    mul(iron, 1.5),
    trs(gx, bladeFoot + 0.01, gz),
    J_EXTRA,
  );
  p.add(F(cyl(0.022, 0.022, 6)), wood, trs(gx, shaftTop, gz, 0, 0, PI / 2, 1, 0.2, 1), J_EXTRA);
  p.add(F(cyl(0.034, 0.034, 6)), leather, trs(gx, grip[1], gz, 0, 0, 0, 1, 0.2, 1), J_EXTRA);

  const joints: Joint[] = [
    { pivot: [0, 0, 0] },
    // A heavy stoop under the chest; he leans into a cast.
    {
      pivot: [0, hipY, 0],
      base: spineBase,
      swing: 0.025,
      freq: 2,
      roll: 0.05,
      idle: 0.015,
      reach: 0.12,
    },
    // The head is bowed in the cowl; he looks up at a cast.
    { pivot: [0, 1.52, 0], parent: J_SPINE, base: 0.12, idle: 0.035, reach: -0.2 },
    {
      pivot: [shX, shY, 0],
      parent: J_SPINE,
      base: armBase.l,
      swing: 0.3,
      phase: PI,
      idle: 0.03,
      rollBase: armRoll.l,
      reach: 0.35,
    },
    {
      pivot: [-shX, shY, 0],
      parent: J_SPINE,
      base: armBase.r,
      swing: 0.03,
      freq: 2,
      idle: 0.012,
      rollBase: armRoll.r,
      reach: -0.3,
    },
    ...legJoints(hipY, hipX, legSwing),
    // The spade turns about its blade: it nods with his step, and a cast drives it down.
    {
      pivot: [gx, bladeFoot, gz],
      parent: J_SPINE,
      swing: 0.02,
      freq: 2,
      idle: 0.01,
      reach: 0.22,
    },
    {
      pivot: [shX + 0.04, elY, 0],
      parent: J_ARM_L,
      base: foreBase.l,
      swing: 0.14,
      phase: PI,
      idle: 0.03,
    },
    { pivot: [-(shX + 0.04), elY, 0], parent: J_ARM_R, base: foreBase.r, idle: 0.012 },
    ...shinJoints(kneeY, hipX, 0.8),
  ];
  const k = OSSUARIST_HEIGHT / 2.05;
  return {
    name: 'ossuarist',
    geometry: scaled(bake(p.build(), 2.05, 0.3, 0.2), joints, k),
    joints,
    look: {
      glow: mul(GLOW.ash, 0.5),
      edge: GLOW.ash,
      height: OSSUARIST_HEIGHT,
      roughness: 0.9,
      // No polished plate: leather, wool, wood and blackened iron.
      metallic: 0,
      rim: 0.24,
      cap: 0.9,
      cloth: [0.02 * k, 0.12 * k, 0.02 * k, 0.04 * k],
      hero: true,
      ground: 0.12,
      fill: 0.18,
    },
    height: OSSUARIST_HEIGHT,
    stride: 4 * hipY * Math.sin(legSwing) * k,
  };
}
