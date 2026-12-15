/**
 * The two warnings that do not come from an elite (rules/hazards.ts): a Brute's thrown headstone
 * and the hands from the earth. Both speak the warning language every other blow speaks (an exact
 * area on soot, in the warning colour with a solid rim, filling from the rim in as it comes), so
 * a player who has dodged a Knight's cleave already knows how to read them. What differs is what
 * lands in it:
 *
 * - **stone**: a grey slab tumbling on a high arc from the Brute's hands into the circle, then
 *   lying cracked in it for a moment.
 * - **earth**: a ragged ring of broken ground; the circle fills, then earth-dark hands of the
 *   buried come up through it and close. Not the Grasping Plot: that one is the Warden's, and
 *   has a Pinned rim and pale hands; this one has the warning's violet rim and the yard's soil.
 *
 * No state hue and no hero pale appear here, and nothing sparkles: a warning is never a pickup.
 * Pooled: nothing allocates per frame.
 */
import {
  box,
  cylinder,
  type Geometry,
  mergeGeometry,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import type { Telegraph } from '../rules/types';
import type { GlowBatch, SolidBatch } from './batch';
import { SHAPE_BEAM, SHAPE_DISC, SHAPE_RING, SHAPE_SECTOR } from './glow';
import { NEUTRAL, WARN } from './palette';

const SLAB: [number, number, number, number] = [0.36, 0.35, 0.33, 1];
const MOSS: [number, number, number, number] = [0.14, 0.15, 0.11, 1];

/** A small headstone, upright, about 0.9 m tall and centred on its middle. */
export function thrownStoneGeometry(): Geometry {
  // A 3×4 row-major matrix: a turn about x by `rx`, then a lift by `y`.
  const at = (y: number, rx = 0): number[] => {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    return [1, 0, 0, 0, 0, c, -s, y, 0, s, c, 0];
  };
  const slab = transformGeometry(box({ size: [0.62, 0.62, 0.16], color: SLAB }), at(-0.1));
  // The rounded top: a disc stood on edge, facing +z like the slab.
  const top = transformGeometry(
    cylinder({ radius: 0.31, height: 0.16, segments: [12, 1], color: SLAB }),
    at(0.21, Math.PI / 2),
  );
  const base = transformGeometry(box({ size: [0.7, 0.1, 0.2], color: MOSS }), at(-0.42));
  return mergeGeometry(slab, top, base);
}

const WHOLE = Math.PI;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const hash01 = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** What the hazard drawers need from the fx frame. */
export interface HazardDraw {
  glow: GlowBatch;
  top: GlowBatch;
  dark: GlowBatch;
  stones: SolidBatch;
  hands: SolidBatch;
  time: number;
  /** A dust puff at (x, y, z), `n` particles. */
  dust: (x: number, y: number, z: number, n: number) => void;
}

/** The share of a stone warning before it leaves the Brute's hand (rules STONE.release). */
const RELEASE = 0.3;
const LIE = 1.4;
const HOLD_UP = 0.9;
/** Seconds the headstone's circle stays whole after it lands (`drawStone`). */
export const HIT_HOLD = 0.5;

/** How far a warning's lines are mixed toward white: barely, so the hue holds (fx/index.ts). */
const CORE = 0.12;

/**
 * A ground warning that reads in a crowd at a glance: a black band just outside the rim (it
 * cuts the circle out of the white bones around it), a thick solid rim in the warning colour,
 * and a hatched fill in the same colour that closes in from the rim, with a line on its front.
 * When the fill meets in the middle, it lands. Nothing about it is dashed or sparkles.
 */
function groundWarning(tg: Telegraph, h: HazardDraw, k: number, soot: number): void {
  const { glow, top, dark } = h;
  const d = WARN;
  const beat = 0.5 + 0.5 * Math.sin(h.time * (8 + 22 * k * k));
  dark.color(0, 0, 0, 0.8, 0).shape(SHAPE_RING, 0.16);
  dark.ground(tg.x, 0.02, tg.z, tg.r * 1.2, tg.r * 1.2, 0);
  dark.rgb(NEUTRAL.soot, 1, soot, 0).shape(SHAPE_SECTOR, 1, -1, WHOLE);
  dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
  // The fill: hatched, closing in from the rim, brighter as it comes.
  glow.rgb(d, 0.85 + 0.75 * k * k, 0.9, 0.9).shape(SHAPE_SECTOR, k, CORE, WHOLE);
  glow.ground(tg.x, 0.05, tg.z, tg.r, tg.r, 0);
  // The thick rim is on the ground, so the Warden standing on it is never washed out; a thin
  // line over everything keeps the circle whole through a crowd.
  const a = (0.65 + 0.3 * k) * (0.75 + 0.25 * beat);
  glow.rgb(d, 1.3, a, 0.9).shape(SHAPE_BEAM, 0.5, CORE, 1);
  glow.ringLine(tg.x, 0.05, tg.z, tg.r * 0.97, 0.2);
  top.rgb(d, 1, 0.5 * a, 0.6).shape(SHAPE_BEAM, 0.5, CORE, 1);
  top.ringLine(tg.x, 0.05, tg.z, tg.r * 0.97, 0.05);
}

/** The headstone's circle, its flight, and the stone lying where it fell. */
export function drawStone(tg: Telegraph, h: HazardDraw): void {
  const { glow, dark } = h;
  const d = WARN;
  const k = clamp01(tg.t);
  const landed = tg.t >= 1 && tg.grow > 0;
  if (!landed) {
    groundWarning(tg, h, k, 0.7);
    // The stone: held overhead while the Brute heaves, then a high arc into the circle.
    const hx = tg.x - Math.sin(tg.yaw) * tg.len;
    const hz = tg.z - Math.cos(tg.yaw) * tg.len;
    const f = clamp01((k - RELEASE) / (1 - RELEASE));
    const x = hx + (tg.x - hx) * f;
    const z = hz + (tg.z - hz) * f;
    const apex = 2.2 + 0.25 * tg.len;
    const y = 2.4 * (1 - f) + 0.45 * f + apex * 4 * f * (1 - f);
    const spin = f * 7;
    h.stones.color(1, 1, 1, 1, 0.02).put(x, y, z, tg.yaw, spin, 0.2, 1, 1, 1);
    // Its shadow on the ground, so the eye can follow where it comes down.
    if (f > 0) {
      dark.color(0, 0, 0, 0.35 + 0.4 * f, 0).shape(SHAPE_DISC, 0.5);
      dark.ground(x, 0.03, z, 0.55, 0.55, 0);
    }
    return;
  }
  // Landed: the circle it hit holds, whole and over the crowd, for `HIT_HOLD` s, so the frame
  // of the blow (and a death to it) shows the circle that dealt it; then it fades.
  const hold = 1 - clamp01(tg.grow / HIT_HOLD);
  if (hold > 0) {
    h.top.rgb(d, 1.3, 0.75 * hold, 0.8 * hold).shape(SHAPE_BEAM, 0.5, CORE, 1);
    h.top.ringLine(tg.x, 0.05, tg.z, tg.r * 0.97, 0.12);
    glow.rgb(d, 1.3, 0.8 * hold, 0.9 * hold).shape(SHAPE_BEAM, 0.5, CORE, 1);
    glow.ringLine(tg.x, 0.05, tg.z, tg.r * 0.97, 0.2);
  }
  // The stone lies askew in a scorch of broken ground, and sinks.
  const g = clamp01(tg.grow / LIE);
  if (tg.grow < 0.05) h.dust(tg.x, 0.2, tg.z, 14);
  dark.color(0.02, 0.015, 0.012, 0.85 * (1 - g), 0).shape(SHAPE_DISC, 0.35);
  dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
  glow.rgb(d, 1, 0.45 * (1 - g) * (1 - g), 0.3).shape(SHAPE_BEAM, 0.5, CORE, 1);
  glow.ringLine(tg.x, 0.05, tg.z, tg.r, 0.08);
  const sink = 0.2 + 0.7 * g * g;
  h.stones.color(1, 1, 1, 1, 0).put(tg.x, 0.45 - sink, tg.z, tg.yaw + 0.4, 0.35, -0.25, 1, 1, 1);
}

const TEETH = 8;
const RIM_SEGS = 24;
/** Within `NEAR` metres of the Warden the earth's top-layer mark is gone; full from `FAR`. */
const NEAR = 0.8;
const FAR = 2;

/**
 * The earth's own mark, over everything (the top layer, so neither a Knight's lane nor the crowd
 * hides it): a second rim just outside the first, and a row of claws pointing in from it that
 * lengthen as the ring fills, like a trap's jaws closing. No other warning has claws, so the
 * eye finds it in a lit crowd and the headstone circle is never mistaken for it. Being on top,
 * every piece fades out near the Warden (the hero guard's `away`), so it never draws over him.
 * In the warning's own colour; nothing allocates.
 */
function earthTeeth(tg: Telegraph, h: HazardDraw, k: number): void {
  const { top, dark } = h;
  const g = top.guard;
  const d = WARN;
  const beat = 0.5 + 0.5 * Math.sin(h.time * (8 + 22 * k * k));
  const a = (0.75 + 0.25 * k) * (0.7 + 0.3 * beat);
  // The second rim, segment by segment, so the part near him can fade alone.
  const step = (Math.PI * 2) / RIM_SEGS;
  const rr = (tg.r * 1.12) / Math.cos(step * 0.5);
  let px = tg.x + rr;
  let pz = tg.z;
  for (let i = 1; i <= RIM_SEGS; i++) {
    const qx = tg.x + Math.cos(i * step) * rr;
    const qz = tg.z + Math.sin(i * step) * rr;
    const f = g === null ? 1 : g.away((px + qx) * 0.5, (pz + qz) * 0.5, NEAR, FAR);
    if (f > 0.01) {
      top.rgb(d, 1.3, 0.6 * a * f, 0.9 * f).shape(SHAPE_BEAM, 0.5, CORE, 1);
      top.strip(px, pz, qx, qz, 0.06, 0.07);
    }
    px = qx;
    pz = qz;
  }
  const outer = tg.r * 1.1;
  const inner = tg.r * (0.88 - 0.33 * k);
  for (let i = 0; i < TEETH; i++) {
    const t = (i / TEETH) * Math.PI * 2 + tg.id * 0.9;
    const s = Math.sin(t);
    const c = Math.cos(t);
    const ox = tg.x + s * outer;
    const oz = tg.z + c * outer;
    const ix = tg.x + s * inner;
    const iz = tg.z + c * inner;
    // Soot under the claw, so it cuts out of a lit floor (on the ground: never over him).
    dark.color(0, 0, 0, 0.75, 0).shape(SHAPE_BEAM, 0, 0, 0);
    dark.strip(ox, oz, ix, iz, 0.03, 0.3);
    // The claw fades by its nearer end: no part of it lies over him.
    const f = g === null ? 1 : Math.min(g.away(ox, oz, NEAR, FAR), g.away(ix, iz, NEAR, FAR));
    if (f > 0.01) {
      top.rgb(d, 1.5, a * f, 1.1 * f).shape(SHAPE_BEAM, 0.6, CORE, 0);
      top.strip(ox, oz, ix, iz, 0.06, 0.15);
    }
  }
}

/** Hands from the earth: a ring the dark closes over, then hands of the buried come up and close. */
export function drawEarth(tg: Telegraph, h: HazardDraw): void {
  const { glow, dark } = h;
  const d = WARN;
  const k = clamp01(tg.t);
  const up = tg.t >= 1 && tg.grow > 0;
  const n = 6;
  if (!up) {
    groundWarning(tg, h, k, 0.75);
    earthTeeth(tg, h, k);
    // Fingertips scratch at the surface as it fills.
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + tg.id * 0.9;
      const rr = tg.r * (0.25 + 0.5 * hash01(tg.id * 7 + i));
      const y = -0.85 + 0.25 * k + 0.05 * Math.sin(h.time * 9 + i);
      h.hands
        .color(0.3, 0.24, 0.19, 1, 0)
        .put(tg.x + Math.sin(a) * rr, y, tg.z + Math.cos(a) * rr, a, 0, 0, 1, 1, 1);
    }
    if (k > 0.6) h.dust(tg.x, 0.1, tg.z, 1);
    return;
  }
  // Up: the hands burst out and close on whoever stands there, then sink.
  const g = clamp01(tg.grow / HOLD_UP);
  if (tg.grow < 0.05) h.dust(tg.x, 0.2, tg.z, 18);
  dark.color(0.03, 0.022, 0.016, 0.9 * (1 - g * g), 0).shape(SHAPE_DISC, 0.3);
  dark.ground(tg.x, 0.025, tg.z, tg.r * 1.05, tg.r * 1.05, 0);
  glow.rgb(d, 1, 0.5 * (1 - g), 0.3).shape(SHAPE_BEAM, 0.5, CORE, 1);
  glow.ringLine(tg.x, 0.05, tg.z, tg.r, 0.08);
  const rise = g < 0.25 ? g / 0.25 : 1 - (g - 0.25) / 0.75;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + tg.id * 0.9;
    const rr = tg.r * (0.25 + 0.5 * hash01(tg.id * 7 + i));
    const y = -0.85 + 1.05 * rise;
    // Leaning in, toward the middle, as they close.
    const lean = -0.5 * rise;
    h.hands
      .color(0.34, 0.27, 0.21, 1, 0)
      .put(tg.x + Math.sin(a) * rr, y, tg.z + Math.cos(a) * rr, a, lean, 0, 1.25, 1.25, 1.25);
  }
}
