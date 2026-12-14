/**
 * The two warnings that do not come from an elite (rules/hazards.ts): a Brute's thrown headstone
 * and the grasping earth. Both speak the warning language every other blow speaks (an exact
 * area on soot, ash-white, filling as it comes), so a player who has dodged a Knight's cleave
 * already knows how to read them. What differs is what lands in it:
 *
 * - **stone**: a grey slab tumbling on a high arc from the Brute's hands into the circle, then
 *   lying cracked in it for a moment.
 * - **earth**: a ragged ring of broken ground; the circle fills, then earth-dark hands of the
 *   buried come up through it and close. Not the Grasping Plot: that one is the Warden's, and
 *   has a Pinned rim and pale hands; this one has the warning's ash rim and the yard's own soil.
 *
 * No state hue appears here. Pooled: nothing allocates per frame.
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
import { SHAPE_BEAM, SHAPE_DISC, SHAPE_SECTOR } from './glow';
import { NEUTRAL } from './palette';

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

/** The headstone's circle, its flight, and the stone lying where it fell. */
export function drawStone(tg: Telegraph, h: HazardDraw): void {
  const { glow, top, dark } = h;
  const d = NEUTRAL.danger;
  const k = clamp01(tg.t);
  const landed = tg.t >= 1 && tg.grow > 0;
  if (!landed) {
    const hot = 0.85 + 0.75 * k * k;
    const beat = 0.5 + 0.5 * Math.sin(h.time * (8 + 22 * k * k));
    const over = (0.3 + 0.5 * k) * (0.6 + 0.4 * beat);
    dark.rgb(NEUTRAL.soot, 1, 0.78, 0).shape(SHAPE_SECTOR, 1, -1, WHOLE);
    dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
    glow.rgb(d, hot, 0.9, 0.9 * hot).shape(SHAPE_SECTOR, k, 0.9, WHOLE);
    glow.ground(tg.x, 0.05, tg.z, tg.r, tg.r, 0);
    top.rgb(d, 1.2, over, 0.8).shape(SHAPE_BEAM, 0.5, 0.9, 1);
    top.ringLine(tg.x, 0.05, tg.z, tg.r * 0.955, 0.1);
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
  // Landed: the stone lies askew in a scorch of broken ground, and sinks.
  const g = clamp01(tg.grow / LIE);
  if (tg.grow < 0.05) h.dust(tg.x, 0.2, tg.z, 14);
  dark.color(0.02, 0.015, 0.012, 0.85 * (1 - g), 0).shape(SHAPE_DISC, 0.35);
  dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
  glow.rgb(d, 1, 0.45 * (1 - g) * (1 - g), 0.3).shape(SHAPE_BEAM, 0.5, 0.2, 1);
  glow.ringLine(tg.x, 0.05, tg.z, tg.r, 0.08);
  const sink = 0.2 + 0.7 * g * g;
  h.stones.color(1, 1, 1, 1, 0).put(tg.x, 0.45 - sink, tg.z, tg.yaw + 0.4, 0.35, -0.25, 1, 1, 1);
}

/** The grasping earth: a cracked ring that fills, then hands of the buried come up and close. */
export function drawEarth(tg: Telegraph, h: HazardDraw): void {
  const { glow, top, dark } = h;
  const d = NEUTRAL.danger;
  const k = clamp01(tg.t);
  const up = tg.t >= 1 && tg.grow > 0;
  const n = 6;
  if (!up) {
    const hot = 0.85 + 0.75 * k * k;
    const beat = 0.5 + 0.5 * Math.sin(h.time * (8 + 22 * k * k));
    const over = (0.3 + 0.5 * k) * (0.6 + 0.4 * beat);
    dark.rgb(NEUTRAL.soot, 1, 0.8, 0).shape(SHAPE_SECTOR, 1, -1, WHOLE);
    dark.ground(tg.x, 0.025, tg.z, tg.r, tg.r, 0);
    glow.rgb(d, hot, 0.85, 0.8 * hot).shape(SHAPE_SECTOR, k, 0.9, WHOLE);
    glow.ground(tg.x, 0.05, tg.z, tg.r, tg.r, 0);
    // A ragged rim: short arcs of ash around the edge, not one clean line, and they beat.
    top.rgb(d, 1.2, over, 0.8).shape(SHAPE_BEAM, 0.5, 0.9, 1);
    top.ringLine(tg.x, 0.05, tg.z, tg.r * 0.955, 0.12);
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
  glow.rgb(d, 1, 0.5 * (1 - g), 0.3).shape(SHAPE_BEAM, 0.5, 0.2, 1);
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
