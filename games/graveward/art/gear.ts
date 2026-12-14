/**
 * Gear you can see: what each of the twenty items adds to the Warden's body, or takes the place
 * of on it. `bodies.ts` builds him and calls in here; `warden.ts` rebuilds his mesh when what he
 * wears changes.
 *
 * The rules every piece keeps:
 *
 * - It reads from the night's camera, 22 m off and 52 degrees up. So a piece is one big shape,
 *   and it differs from its three rivals in the slot by silhouette or by value (pale, mid or
 *   black), never by a detail.
 * - Nothing glows (`uv.y` stays 0): a candle on him is a wax stub, a lantern is shut.
 * - No violet and no state colour. Gear is steel, iron, wood, leather, wax, bone and linen: the
 *   world's greys. His violet stays on his cloth alone, and every kit leaves the cape, the
 *   tabard and the pennon in view (`hero.test.ts` counts both for every item).
 *
 * Where each slot shows:
 *
 * - weapon: in the sword hand, in place of the sword.
 * - helm: in place of the sallet (the plume stays, except under the Crown of Tapers).
 * - armor: on the chest and in place of the pauldrons.
 * - boots: over the greaves and the feet.
 * - relic: hung from a yard on his back-standard, above his shield shoulder, or driven through
 *   the shield (the Warding Nail).
 */
import {
  box,
  cylinder,
  extrude,
  flatShade,
  type Geometry,
  icosphere,
  lathe,
  torus,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import type { GearId, GearSlot } from '../rules/types';
import { limb, type Parts, trs } from './geo';
import { lin, mul, type Rgb, SURFACE } from './palette';

/** What he wears, by slot. `HeroView.gear` is one of these. */
export type WardenKit = Readonly<Partial<Record<GearSlot, GearId>>>;

type V3 = readonly [number, number, number];

/** The joints gear hangs on (the humanoid layout in `bodies.ts`). */
const J_SPINE = 1;
const J_HEAD = 2;
const J_ARM_L = 3;
const J_ARM_R = 4;
const J_FORE_L = 8;
const J_FORE_R = 9;
const J_SHIN_L = 10;
const J_SHIN_R = 11;

const PI = Math.PI;

/** Which parts of the plain Warden a kit takes the place of. */
export interface KitSkips {
  sword: boolean;
  helm: boolean;
  plume: boolean;
  pauldrons: boolean;
}

const WEAPONS = ['long-spade', 'nailers-hammer', 'sextons-flail', 'headsmans-axe'];
const HELMS = ['veiled-helm', 'epitaph-mask', 'deathwatch-helm', 'crown-of-tapers'];
const ARMORS = ['mourning-plate', 'grave-shroud', 'coffin-lid-plate', 'tallow-mail'];
/** Every item that has a shape here, for tests: it must be all of them. */
export const KIT_ITEMS: readonly string[] = [
  ...WEAPONS,
  ...HELMS,
  ...ARMORS,
  'pallbearers-tread',
  'restless-boots',
  'lamplighters-boots',
  'sextons-boots',
  'bell-ringers-rope',
  'rosary-of-teeth',
  'warding-nail',
  'sextons-ledger',
];

export function kitSkips(kit: WardenKit | undefined): KitSkips {
  return {
    sword: !!kit?.weapon && WEAPONS.includes(kit.weapon),
    helm: !!kit?.helm && HELMS.includes(kit.helm),
    plume: kit?.helm === 'crown-of-tapers',
    pauldrons: !!kit?.armor && ARMORS.includes(kit.armor),
  };
}

/** One string per kit: two kits with the same key build the same body. */
export function kitKey(kit: WardenKit | undefined): string {
  if (!kit) return '';
  return `${kit.weapon ?? ''}|${kit.helm ?? ''}|${kit.armor ?? ''}|${kit.boots ?? ''}|${kit.relic ?? ''}`;
}

/** Where the body's own measures are, handed over by `wardenBody` (build space, 1.9 m tall). */
export interface KitFrame {
  p: Parts;
  /** Round normals (the see-through outline's mesh) instead of flat facets. */
  smooth: boolean;
  /** A point `d` metres along the weapon from the sword hand. */
  on(d: number): V3;
  /** The weapon's pitch at rest (radians about x). */
  lie: number;
  /** The shield's face, `out` metres off it: x up the shield, y forward, z out of the face. */
  face(out: number): Float32Array;
  /** Helm centre height, shoulder height and half-width, hip half-width, knee height. */
  hy: number;
  shY: number;
  shX: number;
  hipX: number;
  kneeY: number;
}

export function addKit(f: KitFrame, kit: WardenKit | undefined): void {
  if (!kit) return;
  const { p } = f;
  const F = (g: Geometry): Geometry => (f.smooth ? g : flatShade(g));
  const cyl = (rTop: number, rBot: number, sides = 6): Geometry =>
    cylinder({ radius: [rTop, rBot], height: 1, segments: [sides, 1] });
  const ball = (r: number, sub = 0): Geometry => icosphere({ radius: r, subdivisions: sub });
  const plate = (profile: number[], sides = 8, turn = 0): Geometry => {
    const g = F(lathe(profile, { segments: sides }));
    return turn ? transformGeometry(g, trs(0, 0, 0, 0, turn, 0)) : g;
  };
  const cut = (outline: number[], depth: number, bevel = 0): Geometry =>
    F(extrude(outline, { depth, bevel }));
  const bar = (c: Rgb, a: V3, b: V3, ra: number, rb: number, joint: number, sides = 6): void => {
    p.add(F(cyl(rb, ra, sides)), c, limb(a[0], a[1], a[2], b[0], b[1], b[2]), joint);
  };
  const slab = (c: Rgb, size: V3, m: Float32Array, joint: number): void => {
    p.add(F(box({ size: [size[0], size[1], size[2]] })), c, m, joint);
  };
  /** Place `g` by `local` inside the frame `m` (a part of a tool, of the shield). */
  const within = (g: Geometry, c: Rgb, local: Float32Array, m: Float32Array, j: number): void => {
    transformGeometry(g, local);
    p.add(g, c, m, j);
  };

  // The same three steels as his plate, and the matt things gear is made of. The rig reads a
  // grey as polished plate and anything with a little warmth as matt, so wood, wax, bone and
  // linen are all a touch warm.
  const T = mul(lin(SURFACE.steel), 0.62);
  const S = mul(lin(SURFACE.steel), 0.27);
  const Sd = mul(lin(SURFACE.steelDark), 0.34);
  const iron = mul(lin(SURFACE.steelDark), 0.12);
  const black = lin(SURFACE.pitch);
  const leather = lin(SURFACE.leather);
  const wood = mul(lin(SURFACE.wood), 1.15);
  const wax = mul(lin(SURFACE.bone), 1.1);
  const bone = lin(SURFACE.bone);
  const linen = mul(lin(SURFACE.boneOld), 1.05);
  const linenD = mul(lin(SURFACE.boneDark), 0.7);
  const mud = lin(SURFACE.mound);
  const pale = mul(lin(SURFACE.boneDark), 1.0);
  const paleD = mul(lin(SURFACE.boneDark), 0.55);

  const { hy, shX, shY, hipX } = f;

  // ---------------------------------------------------------------- weapon --
  // Built in the tool's own frame: y runs along it from the hand, x across it (minus x is out
  // to his right, away from his body), and its flat lies to the sky as the sword's did.
  const o = f.on(0);
  const W = trs(o[0], o[1], o[2], f.lie);
  const haft = (from: number, to: number, r = 0.024): void => {
    const a = f.on(from);
    const b = f.on(to);
    bar(wood, a, b, r, r, J_FORE_R, 6);
  };
  switch (kit.weapon) {
    case 'long-spade': {
      // A gravedigger's spade, longer than the sword: a T grip, a long haft, a broad pointed
      // blade with square shoulders.
      haft(-0.34, 0.98);
      within(F(box({ size: [0.17, 0.04, 0.04] })), wood, trs(0, -0.35, 0), W, J_FORE_R);
      within(F(cyl(0.03, 0.04, 6)), Sd, trs(0, 0.93, 0, 0, 0, 0, 1, 0.16, 1), W, J_FORE_R);
      within(
        cut([-0.15, 0.98, 0.15, 0.98, 0.14, 1.26, 0, 1.46, -0.14, 1.26], 0.016),
        T,
        trs(0, 0, 0),
        W,
        J_FORE_R,
      );
      within(
        cut([-0.1, 0.99, 0.1, 0.99, 0.09, 1.22, 0, 1.36, -0.09, 1.22], 0.026),
        S,
        trs(0, 0, 0),
        W,
        J_FORE_R,
      );
      // The step on each shoulder, where the boot drives it in.
      within(F(box({ size: [0.34, 0.035, 0.035] })), T, trs(0, 0.985, 0), W, J_FORE_R);
      break;
    }
    case 'nailers-hammer': {
      // A long-hafted maul: a square block of a head across the haft, a bright face at one
      // end of it and a spike at the other.
      haft(-0.24, 1.0, 0.026);
      within(F(box({ size: [0.4, 0.2, 0.19] })), S, trs(-0.02, 1.02, 0), W, J_FORE_R);
      within(F(box({ size: [0.05, 0.23, 0.22] })), T, trs(0.19, 1.02, 0), W, J_FORE_R);
      within(F(box({ size: [0.03, 0.22, 0.21] })), T, trs(-0.1, 1.02, 0), W, J_FORE_R);
      within(F(cyl(0.006, 0.07, 4)), T, trs(-0.31, 1.02, 0, 0, 0, PI / 2, 1, 0.2, 1), W, J_FORE_R);
      within(F(cyl(0.034, 0.034, 6)), Sd, trs(0, 0.86, 0, 0, 0, 0, 1, 0.1, 1), W, J_FORE_R);
      within(F(ball(0.04)), Sd, trs(0, -0.25, 0), W, J_FORE_R);
      break;
    }
    case 'sextons-flail': {
      // A short haft, a chain off its end, and a spiked iron ball as big as his fist hanging
      // from it, low and forward.
      haft(-0.2, 0.72, 0.027);
      const tip = f.on(0.74);
      p.add(F(ball(0.045)), T, trs(tip[0], tip[1], tip[2]), J_FORE_R);
      const bx = tip[0] - 0.05;
      const by = tip[1] - 0.36;
      const bz = tip[2] + 0.2;
      bar(Sd, tip, [bx, by, bz], 0.014, 0.014, J_FORE_R, 4);
      for (let i = 1; i <= 3; i++) {
        const t = i / 4;
        p.add(
          F(ball(0.03)),
          S,
          trs(tip[0] + (bx - tip[0]) * t, tip[1] + (by - tip[1]) * t, tip[2] + (bz - tip[2]) * t),
          J_FORE_R,
        );
      }
      p.add(F(ball(0.125, 1)), S, trs(bx, by, bz), J_FORE_R);
      const d = Math.SQRT1_2;
      for (const [sx, sy, sz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
        [d, d, 0],
        [-d, d, 0],
        [d, 0, d],
        [-d, 0, d],
        [d, 0, -d],
        [-d, 0, -d],
        [0, d, d],
        [0, d, -d],
      ] as const) {
        bar(
          T,
          [bx + sx * 0.1, by + sy * 0.1, bz + sz * 0.1],
          [bx + sx * 0.25, by + sy * 0.25, bz + sz * 0.25],
          0.04,
          0.004,
          J_FORE_R,
          4,
        );
      }
      break;
    }
    case 'headsmans-axe': {
      // A long haft and one great crescent of a blade out to his right, with a bright edge.
      haft(-0.28, 1.12, 0.026);
      within(
        cut([-0.02, 0.78, -0.02, 1.06, -0.3, 1.26, -0.42, 0.92, -0.3, 0.58], 0.016),
        T,
        trs(0, 0, 0),
        W,
        J_FORE_R,
      );
      within(
        cut([-0.02, 0.8, -0.02, 1.04, -0.24, 1.16, -0.32, 0.92, -0.24, 0.68], 0.03),
        Sd,
        trs(0, 0, 0),
        W,
        J_FORE_R,
      );
      within(F(cyl(0.004, 0.05, 4)), T, trs(0.1, 0.92, 0, 0, 0, -PI / 2, 1, 0.18, 1), W, J_FORE_R);
      within(F(cyl(0.004, 0.035, 4)), T, trs(0, 1.2, 0, 0, 0, 0, 1, 0.16, 1), W, J_FORE_R);
      within(F(ball(0.04)), Sd, trs(0, -0.29, 0), W, J_FORE_R);
      break;
    }
    default:
      break;
  }

  // ------------------------------------------------------------------ helm --
  const helmM = trs(0, hy, -0.01, 0, 0, 0, 1, 1, 1.16);
  /** The plain skull of the sallet with its brim band, for helms that keep it. */
  const skull = (): void => {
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
    p.add(F(ball(0.15, 1)), S, trs(0, hy - 0.085, -0.13, -0.45, 0, 0, 0.92, 0.3, 1.05), J_HEAD);
  };
  /** The dark beaked visor and its sight. */
  const beak = (): void => {
    bar(Sd, [0, hy - 0.03, 0.07], [0, hy - 0.08, 0.29], 0.132, 0.016, J_HEAD, 4);
    slab(black, [0.25, 0.03, 0.09], trs(0, hy + 0.035, 0.14), J_HEAD);
  };
  switch (kit.helm) {
    case 'veiled-helm': {
      // No beak and no face: a pale veil hangs from the brow all the way round, down to the
      // shoulders.
      skull();
      p.add(plate([0.235, -0.31, 0.21, -0.2, 0.184, -0.03, 0.176, 0.02], 8), linen, helmM, J_HEAD);
      p.add(plate([0.245, -0.35, 0.237, -0.3], 8), linenD, helmM, J_HEAD);
      p.add(plate([0.18, 0.0, 0.184, 0.045, 0.17, 0.055], 8), T, helmM, J_HEAD);
      slab(T, [0.03, 0.07, 0.34], trs(0, hy + 0.185, -0.03, -0.1), J_HEAD);
      break;
    }
    case 'epitaph-mask': {
      // A headstone for a face: a round-topped slab taller than his head, with lines cut in it.
      skull();
      const stone = mul(lin(SURFACE.stoneWarm), 0.95);
      p.add(
        cut(
          [
            -0.17, -0.24, 0.17, -0.24, 0.17, 0.16, 0.13, 0.26, 0.06, 0.315, 0, 0.33, -0.06, 0.315,
            -0.13, 0.26, -0.17, 0.16,
          ],
          0.06,
          0.012,
        ),
        stone,
        trs(0, hy, 0.2, -0.08),
        J_HEAD,
      );
      for (let i = 0; i < 3; i++) {
        slab(
          black,
          [0.2 - i * 0.03, 0.022, 0.02],
          trs(0, hy - 0.04 - i * 0.065, 0.236 + i * 0.005, -0.08),
          J_HEAD,
        );
      }
      // Two sights, so it is a face and not a sign.
      slab(black, [0.07, 0.035, 0.02], trs(-0.065, hy + 0.1, 0.225, -0.08), J_HEAD);
      slab(black, [0.07, 0.035, 0.02], trs(0.065, hy + 0.1, 0.225, -0.08), J_HEAD);
      slab(T, [0.03, 0.07, 0.3], trs(0, hy + 0.185, -0.06, -0.1), J_HEAD);
      break;
    }
    case 'deathwatch-helm': {
      // The watchman's kettle hat: a wide round brim with a bright edge, a tall pointed crown,
      // and under it a dark face with one long sight.
      p.add(plate([0.11, -0.19, 0.15, -0.13, 0.16, -0.03], 8), Sd, helmM, J_HEAD);
      slab(black, [0.24, 0.035, 0.06], trs(0, hy - 0.075, 0.165), J_HEAD);
      const brimM = trs(0, hy, -0.01, -0.06, 0, 0, 1, 1, 1.1);
      p.add(
        plate([0.36, -0.075, 0.2, -0.015, 0.165, 0.03, 0.15, 0.13, 0.09, 0.23, 0, 0.3], 10),
        S,
        brimM,
        J_HEAD,
      );
      p.add(plate([0.375, -0.095, 0.38, -0.07, 0.34, -0.055], 10), T, brimM, J_HEAD);
      p.add(plate([0.17, 0.02, 0.172, 0.05, 0.158, 0.06], 10), T, brimM, J_HEAD);
      // The underside of the brim, so it is not a hole from below.
      p.add(plate([0.15, -0.04, 0.37, -0.09], 10), Sd, brimM, J_HEAD);
      break;
    }
    case 'crown-of-tapers': {
      // His own helm, with a ring of tall wax tapers standing round the crown in place of the
      // plume. They are stubs of wax, unlit: gear does not glow.
      skull();
      beak();
      p.add(plate([0.176, 0.0, 0.19, 0.03, 0.186, 0.075, 0.165, 0.085], 8), T, helmM, J_HEAD);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * PI * 2;
        const h = 0.22 + ((i * 5) % 3) * 0.05;
        const x = Math.sin(a) * 0.15;
        const z = -0.01 + Math.cos(a) * 0.15 * 1.16;
        bar(wax, [x, hy + 0.06, z], [x, hy + 0.06 + h, z], 0.04, 0.034, J_HEAD, 6);
        slab(black, [0.012, 0.03, 0.012], trs(x, hy + 0.07 + h, z), J_HEAD);
        // A run of wax down the helm under each.
        bar(
          wax,
          [x * 1.1, hy + 0.07, z * 1.1],
          [x * 1.16, hy - 0.03, z * 1.16],
          0.02,
          0.008,
          J_HEAD,
          4,
        );
      }
      break;
    }
    default:
      break;
  }

  // ----------------------------------------------------------------- armor --
  const chestZ = 0.78;
  /** A band wound round the trunk at height `y`, tipped by `roll`. */
  const wrap = (c: Rgb, y: number, r: number, h: number, roll: number): void => {
    p.add(
      plate([r, -h / 2, r * 1.01, 0, r, h / 2], 8),
      c,
      trs(0, y, 0.005, 0, 0, roll, 1, 1, chestZ),
      J_SPINE,
    );
  };
  switch (kit.armor) {
    case 'mourning-plate': {
      // Blacked plate: two great round pauldrons, black, each with one bright rim, and a wide
      // black sash across the breast.
      for (const side of [1, -1]) {
        const arm = side > 0 ? J_ARM_L : J_ARM_R;
        const m = trs(side * (shX + 0.07), shY + 0.0, 0, 0, 0, side * -0.4, 1.15, 0.85, 1.3);
        p.add(F(ball(0.2, 1)), iron, m, J_SPINE);
        p.add(plate([0.2, -0.07, 0.222, -0.03, 0.2, 0.02], 8), T, m, J_SPINE);
        within(F(box({ size: [0.05, 0.05, 0.36] })), T, trs(0, 0.185, 0), m, J_SPINE);
        p.add(
          plate([0.15, 0, 0.13, 0.05, 0.07, 0.09, 0, 0.1], 6, PI / 6),
          iron,
          trs(side * (shX + 0.15), shY - 0.17, 0, 0, 0, side * -1.1, 1, 1, 1.2),
          arm,
        );
      }
      for (let i = 0; i < 4; i++) {
        const a0 = 0.95 - i * 0.5;
        const a1 = a0 - 0.5;
        const y0 = 1.47 - i * 0.095;
        const r0 = 0.275;
        slab(
          black,
          [0.1, 1, 0.02],
          limb(
            Math.sin(a0) * r0,
            y0,
            0.005 + Math.cos(a0) * r0 * 0.8,
            Math.sin(a1) * r0,
            y0 - 0.095,
            0.005 + Math.cos(a1) * r0 * 0.8,
          ),
          J_SPINE,
        );
      }
      break;
    }
    case 'grave-shroud': {
      // Winding cloth over the plate: pale bands round the trunk, each at its own tilt, a
      // knot at the breast and a tail of it down his right side.
      wrap(linen, 1.42, 0.292, 0.085, 0.16);
      wrap(linenD, 1.33, 0.298, 0.07, -0.1);
      wrap(linen, 1.235, 0.29, 0.09, 0.12);
      wrap(linen, 1.14, 0.262, 0.07, -0.14);
      p.add(F(ball(0.06)), linen, trs(-0.1, 1.34, 0.235, 0, 0, 0, 1.2, 1, 0.7), J_SPINE);
      slab(linen, [0.1, 0.36, 0.02], trs(-0.2, 1.0, 0.19, 0.1, -0.5, 0.08), J_SPINE);
      slab(linenD, [0.1, 0.05, 0.022], trs(-0.215, 0.8, 0.175, 0.1, -0.5, 0.08), J_SPINE);
      // And a mantle of it over both shoulders in place of the pauldrons, darker at its hem.
      const mantle = trs(0, 0, -0.01, 0, 0, 0, 1.2, 1, 0.9);
      p.add(plate([0.43, 1.34, 0.4, 1.44, 0.3, 1.53, 0.17, 1.585], 8), linen, mantle, J_SPINE);
      p.add(plate([0.445, 1.3, 0.435, 1.35], 8), linenD, mantle, J_SPINE);
      break;
    }
    case 'coffin-lid-plate': {
      // A coffin lid strapped to his breast: six-sided, wide at the shoulder, iron-banded, a
      // bright cross on it; and a plank for each pauldron.
      const lidM = trs(0, 0, 0.245, -0.06);
      p.add(
        cut([-0.15, 1.0, 0.15, 1.0, 0.29, 1.42, 0.17, 1.6, -0.17, 1.6, -0.29, 1.42], 0.07, 0.012),
        wood,
        lidM,
        J_SPINE,
      );
      within(F(box({ size: [0.52, 0.045, 0.02] })), iron, trs(0, 1.44, 0.04), lidM, J_SPINE);
      within(F(box({ size: [0.36, 0.045, 0.02] })), iron, trs(0, 1.1, 0.04), lidM, J_SPINE);
      within(F(box({ size: [0.045, 0.3, 0.022] })), T, trs(0, 1.3, 0.042), lidM, J_SPINE);
      within(F(box({ size: [0.17, 0.045, 0.022] })), T, trs(0, 1.36, 0.042), lidM, J_SPINE);
      for (const side of [1, -1]) {
        const m = trs(side * (shX + 0.09), shY + 0.05, 0, 0, 0, side * -0.42);
        slab(wood, [0.3, 0.07, 0.36], m, J_SPINE);
        within(F(box({ size: [0.05, 0.08, 0.37] })), iron, trs(side * 0.06, 0, 0), m, J_SPINE);
        within(F(box({ size: [0.31, 0.025, 0.03] })), T, trs(0, 0.04, 0.13), m, J_SPINE);
        within(F(box({ size: [0.31, 0.025, 0.03] })), T, trs(0, 0.04, -0.13), m, J_SPINE);
      }
      break;
    }
    case 'tallow-mail': {
      // Mail in place of plate at the shoulder, and candle wax run down over it: a pale lump
      // on each shoulder with long drips off it, and runs of it down the breast.
      p.add(
        plate([0.39, 1.33, 0.33, 1.46, 0.2, 1.555], 8),
        mul(lin(SURFACE.mail), 0.55),
        trs(0, 0, 0, 0, 0, 0, 1.12, 1, 0.82),
        J_SPINE,
      );
      for (const side of [1, -1]) {
        const cx = side * (shX + 0.05);
        p.add(F(ball(0.17, 1)), wax, trs(cx, shY + 0.02, 0, 0, 0, 0, 1.2, 0.6, 1.3), J_SPINE);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2 + 0.4;
          const x = cx + Math.sin(a) * 0.17;
          const z = Math.cos(a) * 0.19;
          const len = 0.12 + ((i * 7) % 4) * 0.045;
          bar(wax, [x, shY + 0.01, z], [x, shY - len, z], 0.04, 0.014, J_SPINE, 5);
        }
      }
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.5;
        const x = Math.sin(a) * 0.27;
        const z = 0.005 + Math.cos(a) * 0.27 * chestZ + 0.01;
        bar(wax, [x, 1.5, z], [x, 1.3 - Math.abs(i) * 0.06, z + 0.02], 0.04, 0.016, J_SPINE, 5);
      }
      break;
    }
    default:
      break;
  }

  // ----------------------------------------------------------------- boots --
  for (const side of [1, -1]) {
    const shin = side > 0 ? J_SHIN_L : J_SHIN_R;
    const x = side * hipX;
    switch (kit.boots) {
      case 'pallbearers-tread': {
        // Black, heavy and square: a thick shaft, a slab of a sole, a bright toe cap.
        p.add(plate([0.125, 0.07, 0.14, 0.3, 0.13, 0.5], 6, PI / 6), iron, trs(x, 0, 0), shin);
        slab(iron, [0.23, 0.1, 0.46], trs(x, 0.05, 0.1), shin);
        slab(T, [0.24, 0.11, 0.1], trs(x, 0.055, 0.3), shin);
        p.add(plate([0.143, 0.27, 0.146, 0.32, 0.136, 0.33], 6, PI / 6), T, trs(x, 0, 0), shin);
        break;
      }
      case 'restless-boots': {
        // Pale riding boots to over the knee, with a wide turned-down cuff and a long spur
        // with a big rowel.
        p.add(plate([0.1, 0.05, 0.118, 0.3, 0.13, 0.52], 6, PI / 6), pale, trs(x, 0, 0), shin);
        p.add(plate([0.25, 0.42, 0.18, 0.57, 0.13, 0.62], 6, PI / 6), pale, trs(x, 0, 0), shin);
        p.add(plate([0.258, 0.39, 0.26, 0.43, 0.24, 0.44], 6, PI / 6), paleD, trs(x, 0, 0), shin);
        p.add(F(ball(0.1)), pale, trs(x, 0.065, 0.08, 0, 0, 0, 1.05, 0.72, 1.8), shin);
        bar(T, [x, 0.1, -0.07], [x, 0.17, -0.34], 0.03, 0.016, shin, 4);
        p.add(F(cyl(0.11, 0.11, 6)), T, trs(x, 0.19, -0.4, 0, 0, PI / 2, 1, 0.03, 1), shin);
        break;
      }
      case 'lamplighters-boots': {
        // Dark leather, and a shut lantern hung at the outside of each knee: a pale box in a
        // black frame under a pointed cap.
        p.add(plate([0.095, 0.05, 0.108, 0.3, 0.118, 0.5], 6, PI / 6), leather, trs(x, 0, 0), shin);
        p.add(F(ball(0.09)), leather, trs(x, 0.06, 0.07, 0, 0, 0, 1, 0.7, 1.7), shin);
        const lx = x + side * 0.27;
        const ly = 0.4;
        slab(wax, [0.19, 0.24, 0.19], trs(lx, ly, 0), shin);
        for (const [cx, cz] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ] as const) {
          slab(black, [0.04, 0.27, 0.04], trs(lx + cx * 0.098, ly, cz * 0.098), shin);
        }
        slab(black, [0.25, 0.04, 0.25], trs(lx, ly - 0.14, 0), shin);
        p.add(F(cyl(0.012, 0.19, 4)), black, trs(lx, ly + 0.2, 0, 0, PI / 4, 0, 1, 0.16, 1), shin);
        bar(black, [lx, ly + 0.27, 0], [x + side * 0.1, 0.52, 0], 0.016, 0.016, shin, 4);
        break;
      }
      case 'sextons-boots': {
        // Mud to the knee, and a spade's blade for a toe: a broad bright point out in front
        // of each foot, as wide as the leg is thick twice over.
        p.add(plate([0.1, 0.05, 0.116, 0.3, 0.124, 0.5], 6, PI / 6), mud, trs(x, 0, 0), shin);
        for (let i = 0; i < 3; i++) {
          p.add(
            plate([0.126, 0, 0.132, 0.03, 0.126, 0.06], 6, PI / 6),
            leather,
            trs(x, 0.13 + i * 0.13, 0),
            shin,
          );
        }
        p.add(F(ball(0.09)), mud, trs(x, 0.06, 0.07, 0, 0, 0, 1.1, 0.75, 1.7), shin);
        p.add(
          cut([-0.17, 0, 0.17, 0, 0.16, 0.24, 0, 0.42, -0.16, 0.24], 0.026),
          T,
          trs(x + side * 0.03, 0.06, 0.14, PI / 2 - 0.12, side * 0.12),
          shin,
        );
        slab(Sd, [0.36, 0.045, 0.05], trs(x + side * 0.03, 0.065, 0.14), shin);
        break;
      }
      default:
        break;
    }
  }

  // ----------------------------------------------------------------- relic --
  // A relic hangs from his standard: a short yard off the pole to his left, above the shield
  // shoulder and clear of the plume, where the camera always finds it. (At the belt it was a
  // dozen pixels and hidden by an arm from half the facings.) The Warding Nail is the one that
  // does not hang: it is driven through his shield.
  const poleX = 0.13;
  const poleZ = -0.2;
  const yardY = 2.24;
  const endX = poleX + 0.36;
  const yard = (): void => {
    bar(Sd, [poleX - 0.05, yardY, poleZ], [endX + 0.04, yardY, poleZ], 0.02, 0.02, J_SPINE, 4);
    p.add(F(ball(0.035)), T, trs(endX + 0.04, yardY, poleZ), J_SPINE);
  };
  switch (kit.relic) {
    case 'bell-ringers-rope': {
      // A coil of thick pale rope hung on the yard, and its knotted end below it.
      yard();
      for (let i = 0; i < 3; i++) {
        const g = F(torus({ radius: 0.15, tube: 0.04, segments: [5, 10] }));
        transformGeometry(g, trs(0, 0, 0, PI / 2, i * 0.5 - 0.5));
        p.add(g, i === 1 ? linenD : linen, trs(endX - 0.07, yardY - 0.17, poleZ), J_SPINE);
      }
      bar(
        linen,
        [endX - 0.07, yardY - 0.3, poleZ],
        [endX - 0.05, yardY - 0.62, poleZ],
        0.034,
        0.034,
        J_SPINE,
        5,
      );
      p.add(F(ball(0.065)), linen, trs(endX - 0.05, yardY - 0.64, poleZ), J_SPINE);
      break;
    }
    case 'rosary-of-teeth': {
      // A string of pale teeth swagged along the yard, and one great fang hung from its end.
      yard();
      const n = 9;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const sag = Math.sin(t * PI);
        p.add(
          F(ball(0.042)),
          bone,
          trs(poleX + (endX - poleX) * t, yardY - 0.05 - sag * 0.16, poleZ, 0, 0, 0, 1, 1.4, 1),
          J_SPINE,
        );
      }
      bar(
        bone,
        [endX, yardY - 0.04, poleZ],
        [endX + 0.02, yardY - 0.5, poleZ],
        0.075,
        0.006,
        J_SPINE,
        5,
      );
      break;
    }
    case 'warding-nail': {
      // One great coffin nail driven through the middle of his shield: a square head and a
      // long iron shank standing out of its face.
      const m = f.face(0.06);
      within(F(cyl(0.065, 0.04, 4)), Sd, trs(0, 0.02, 0.2, PI / 2, 0, 0, 1, 0.4, 1), m, J_FORE_L);
      within(F(box({ size: [0.24, 0.24, 0.06] })), T, trs(0, 0.02, 0.42), m, J_FORE_L);
      within(F(box({ size: [0.24, 0.24, 0.02] })), Sd, trs(0, 0.02, 0.01), m, J_FORE_L);
      break;
    }
    case 'sextons-ledger': {
      // A thick book hung from the yard on a chain: dark boards, a pale block of pages,
      // bright clasps.
      yard();
      const m = trs(endX - 0.06, yardY - 0.33, poleZ, 0.1, 0.25);
      within(F(box({ size: [0.28, 0.36, 0.1] })), bone, trs(0, 0, 0), m, J_SPINE);
      within(F(box({ size: [0.31, 0.39, 0.03] })), leather, trs(0.008, 0, 0.06), m, J_SPINE);
      within(F(box({ size: [0.31, 0.39, 0.03] })), leather, trs(0.008, 0, -0.06), m, J_SPINE);
      within(F(box({ size: [0.04, 0.39, 0.15] })), leather, trs(0.15, 0, 0), m, J_SPINE);
      within(F(box({ size: [0.06, 0.06, 0.16] })), T, trs(-0.13, 0.09, 0), m, J_SPINE);
      within(F(box({ size: [0.06, 0.06, 0.16] })), T, trs(-0.13, -0.09, 0), m, J_SPINE);
      within(F(box({ size: [0.12, 0.12, 0.014] })), T, trs(0, 0, 0.078), m, J_SPINE);
      bar(
        Sd,
        [endX - 0.06, yardY, poleZ],
        [endX - 0.06, yardY - 0.14, poleZ],
        0.014,
        0.014,
        J_SPINE,
        4,
      );
      break;
    }
    default:
      break;
  }
}
