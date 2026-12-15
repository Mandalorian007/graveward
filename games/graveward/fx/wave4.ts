/**
 * The three later skills, drawn: Fence Line (a row of iron pickets with two rails), Censer (a
 * thurible on a chain, and the smoke it leaves) and Restless Hound (a hound of bare bone).
 *
 * All three are neutral, like every other skill: iron, ash and bone. The states they leave or
 * use are drawn by the state marks, not here, with one exception that is itself a state being
 * spent: smoke lying in candlelight burns, and its flames are Candlelight's colour.
 *
 * Cost: two meshes of its own (thurible, hound), so two draws at most, and only while those
 * skills are on screen. Pickets, rails and the hound's legs are the shared nail mesh; smoke is
 * the shared alpha batch. Nothing is allocated in `draw`.
 */
import {
  box,
  cylinder,
  type Geometry,
  lathe,
  mergeGeometry,
  sphere,
  torus,
  transformGeometry,
} from '@thunderclap-engine/engine/geom';
import type { Material, Renderer } from '@thunderclap-engine/engine/render';
import type { SkillActor } from '../rules/types';
import { type GlowBatch, SolidBatch, type ViewBasis } from './batch';
import { SHAPE_BEAM, SHAPE_DISC, SHAPE_FLAME, SHAPE_STAR, SHAPE_WISP } from './glow';
import { NEUTRAL, STATE_RGB, TINT } from './palette';
import type { ActorDraw } from './parts';

type Rgba = [number, number, number, number];
type V3 = [number, number, number];

const HALF_PI = Math.PI / 2;
const BONE: Rgba = [0.86, 0.82, 0.72, 1];
const OLD_BONE: Rgba = [0.62, 0.57, 0.47, 1];
const SOCKET: Rgba = [0.05, 0.05, 0.06, 1];
const BRASS: Rgba = [0.5, 0.5, 0.52, 1];
const DARK_IRON: Rgba = [0.18, 0.19, 0.22, 1];

/** A 3×4 row-major matrix: rotate (Ry · Rx · Rz), scale, then translate. */
function trs(t: V3, r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]): number[] {
  const cx = Math.cos(r[0]);
  const sx = Math.sin(r[0]);
  const cy = Math.cos(r[1]);
  const sy = Math.sin(r[1]);
  const cz = Math.cos(r[2]);
  const sz = Math.sin(r[2]);
  const a = [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
  return [
    (a[0]! * cz + a[1]! * sz) * s[0],
    (-a[0]! * sz + a[1]! * cz) * s[1],
    a[2]! * s[2],
    t[0],
    (a[3]! * cz + a[4]! * sz) * s[0],
    (-a[3]! * sz + a[4]! * cz) * s[1],
    a[5]! * s[2],
    t[1],
    (a[6]! * cz + a[7]! * sz) * s[0],
    (-a[6]! * sz + a[7]! * cz) * s[1],
    a[8]! * s[2],
    t[2],
  ];
}

/**
 * A thurible, about 0.7 m tall, hung from the origin (the chain's end): a round bowl on a foot,
 * a pierced lid rising to a point, and the ring the chain holds.
 */
export function thuribleGeometry(): Geometry {
  const bowl = transformGeometry(
    lathe([0.1, 0, 0.12, 0.03, 0.07, 0.07, 0.2, 0.16, 0.27, 0.28, 0.25, 0.38, 0.27, 0.4], {
      segments: 14,
      color: BRASS,
    }),
    trs([0, -0.72, 0]),
  );
  const band = transformGeometry(
    torus({ radius: 0.265, tube: 0.03, segments: [6, 14], color: DARK_IRON }),
    trs([0, -0.32, 0]),
  );
  const lid = transformGeometry(
    lathe([0.24, 0, 0.2, 0.1, 0.11, 0.2, 0.05, 0.27, 0, 0.3], { segments: 14, color: BRASS }),
    trs([0, -0.3, 0]),
  );
  const ring = transformGeometry(
    torus({ radius: 0.06, tube: 0.02, segments: [5, 10], color: DARK_IRON }),
    trs([0, 0.02, 0], [HALF_PI, 0, 0]),
  );
  return mergeGeometry(bowl, band, lid, ring);
}

/**
 * A hound of bare bone without its legs (they are separate, so they can run): skull with a long
 * muzzle and open jaw, neck, spine, a cage of ribs, hips and a raised tail. It faces +z, stands
 * on y = 0 with its back at 0.58, and is about 1.5 m from nose to tail.
 */
export function houndGeometry(): Geometry {
  const along = (r: number | [number, number], len: number, at: V3, tilt = 0, c = BONE) =>
    transformGeometry(
      cylinder({ radius: r, height: len, segments: [6, 1], color: c }),
      trs(at, [HALF_PI + tilt, 0, 0]),
    );
  const parts: Geometry[] = [];
  // Spine and the knuckles along it.
  parts.push(along(0.045, 0.82, [0, 0.58, -0.03]));
  for (let i = 0; i < 6; i++) {
    parts.push(
      transformGeometry(
        box({ size: [0.05, 0.07, 0.06], color: OLD_BONE }),
        trs([0, 0.63, -0.38 + i * 0.14]),
      ),
    );
  }
  // Ribs: hoops hung under the spine, deepest at the chest.
  const ribs: [number, number][] = [
    [0.3, 0.17],
    [0.18, 0.18],
    [0.06, 0.16],
    [-0.06, 0.13],
  ];
  for (const [z, r] of ribs) {
    parts.push(
      transformGeometry(
        torus({ radius: r, tube: 0.024, segments: [5, 12], color: BONE }),
        trs([0, 0.6 - r, z], [HALF_PI, 0, 0], [0.82, 1, 1]),
      ),
    );
  }
  // Shoulders and hips, where the legs hang.
  parts.push(transformGeometry(box({ size: [0.3, 0.1, 0.13], color: BONE }), trs([0, 0.57, 0.36])));
  parts.push(
    transformGeometry(box({ size: [0.26, 0.1, 0.16], color: BONE }), trs([0, 0.57, -0.4])),
  );
  // Neck, up and forward to the skull.
  parts.push(along(0.045, 0.3, [0, 0.69, 0.5], -0.75));
  // Skull: a round case, a long muzzle, an open jaw, two dark sockets and two ear points.
  parts.push(
    transformGeometry(
      sphere({ radius: 0.14, segments: [10, 8], color: BONE }),
      trs([0, 0.82, 0.64], [0, 0, 0], [1, 0.9, 1.15]),
    ),
  );
  parts.push(
    transformGeometry(
      box({ size: [0.13, 0.1, 0.3], color: BONE }),
      trs([0, 0.79, 0.88], [0.12, 0, 0]),
    ),
  );
  parts.push(
    transformGeometry(
      box({ size: [0.1, 0.035, 0.3], color: OLD_BONE }),
      trs([0, 0.67, 0.83], [0.42, 0, 0]),
    ),
  );
  for (const side of [-1, 1]) {
    parts.push(
      transformGeometry(
        sphere({ radius: 0.042, segments: [6, 5], color: SOCKET }),
        trs([side * 0.085, 0.85, 0.74]),
      ),
    );
    parts.push(
      transformGeometry(
        cylinder({ radius: [0, 0.05], height: 0.15, segments: [4, 1], color: BONE }),
        trs([side * 0.09, 0.97, 0.58], [-0.25, 0, side * -0.25]),
      ),
    );
    // Fangs.
    parts.push(
      transformGeometry(
        cylinder({ radius: [0.018, 0], height: 0.08, segments: [4, 1], color: BONE }),
        trs([side * 0.045, 0.71, 0.99]),
      ),
    );
  }
  // Tail: two lengths, curling up.
  parts.push(along([0.02, 0.035], 0.3, [0, 0.66, -0.6], 0.6));
  parts.push(along([0.008, 0.02], 0.26, [0, 0.85, -0.78], 1.0));
  return mergeGeometry(...parts);
}

/** What `fx/index.ts` lends this file: its shared batches, the frame's basis and its emitters. */
export interface Wave4Kit {
  /** The shared nail batch: pickets, rails and the hound's legs are nails at other sizes. */
  nails: SolidBatch;
  glow: GlowBatch;
  dark: GlowBatch;
  basis: ViewBasis;
  dust(x: number, y: number, z: number, n: number): void;
  bone(x: number, y: number, z: number, n: number): void;
}

export interface Wave4Fx {
  /** This file's own instance lists, for the owner to begin, draw, count and dispose. */
  readonly solids: readonly SolidBatch[];
  /** Draw one actor of kind 'fence', 'censer', 'smoke' or 'hound'. */
  draw(kind: ActorDraw, a: SkillActor, dt: number, time: number): void;
  /** Destroy this file's meshes (its instance lists are the owner's to dispose, with `solids`). */
  dispose(): void;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const hash01 = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The nail mesh runs from its head at z = -0.485 to its tip at z = 0.51. */
const NAIL_LEN = 0.995;
const NAIL_MID = 0.0125;
/** Pickets stand this tall, and the hound's legs are this long (at scale 1). */
const PICKET = 2.1;
const LEG = 0.56;
const HOUND_SIZE = 1.75;
/** Bone and iron as tints of the nail mesh, whose own colour is mid iron. */
/** Black wrought iron (w14b): the pale grey pickets read as a row of white bars. */
const IRON_TINT = [0.3, 0.3, 0.33] as const;
const LEG_TINT = [0.6, 0.59, 0.58] as const;
/** The hound's body: its bone mesh greyed to ash, darker than any of the dead. */
const HOUND_TINT = [0.46, 0.45, 0.44] as const;

export function createWave4(renderer: Renderer, material: Material, kit: Wave4Kit): Wave4Fx {
  const make = (g: Geometry, label: string) => renderer.createMesh({ ...g, label });
  const thuribleMesh = make(thuribleGeometry(), 'fx-thurible');
  const houndMesh = make(houndGeometry(), 'fx-hound');
  const thuribles = new SolidBatch(renderer, thuribleMesh, material, 4);
  const hounds = new SolidBatch(renderer, houndMesh, material, 16);
  const { nails, glow, dark, basis: b } = kit;

  /** Fractional particle counts carried between frames. */
  const acc = new Float32Array(4);
  const rate = (slot: number, perSecond: number, dt: number): number => {
    acc[slot]! += perSecond * dt;
    const n = Math.floor(acc[slot]!);
    acc[slot]! -= n;
    return n;
  };

  /**
   * A nail from (x, y, z) pointing along the unit direction given by `yaw` and `pitch` (pitch
   * positive tips it down), `len` long and `thick` times as thick as a coffin nail.
   */
  const spike = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    len: number,
    thick: number,
  ) => {
    const s = len / NAIL_LEN;
    const mid = (0.485 + NAIL_MID) * s;
    const cp = Math.cos(pitch);
    nails.put(
      x + Math.sin(yaw) * cp * mid,
      y - Math.sin(pitch) * mid,
      z + Math.cos(yaw) * cp * mid,
      yaw,
      pitch,
      0,
      thick,
      thick,
      s,
    );
  };

  const drawFence = (a: SkillActor, dt: number) => {
    const n = Math.max(2, Math.round(a.y));
    // Driven Deep: y's fraction (0..0.4) is how hard the pickets are driving up again right now.
    const drv = clamp01((a.y - Math.round(a.y)) / 0.4);
    const half = a.scale > 0 ? a.scale : 2;
    const sx = Math.sin(a.yaw);
    const cz = Math.cos(a.yaw);
    const t = clamp01(a.t);
    // Up in a tenth of a second, from the middle outward; down again as the row's time ends.
    const sink = clamp01((1 - t) / 0.07);
    const step = (half * 2) / n;
    const mid = (n - 1) / 2;
    let up = 0;
    for (let j = 0; j < n; j++) {
      const off = (j - mid) * step;
      const rise = clamp01(t / 0.035 - Math.abs(j - mid) * 0.22) * sink;
      if (rise <= 0) continue;
      if (j === Math.round(mid)) up = rise;
      const tall = PICKET * (0.92 + 0.16 * ((j & 1) ^ 1));
      const x = a.x + sx * off;
      const z = a.z + cz * off;
      nails.color(IRON_TINT[0], IRON_TINT[1], IRON_TINT[2], 1, 0.02);
      // Head down in the earth, point to the sky.
      const foot = -0.2 - (1 - rise) * tall + drv * 0.4;
      spike(x, foot, z, a.yaw, -HALF_PI, tall, 3.4);
      // Each point glows rust-hot from the forge: a row of spearheads, read against any ground.
      glow.rgb(TINT.rust, 2.2, 0.85 * rise * sink, 0.5).shape(SHAPE_DISC, 0.5);
      glow.upright(b, x, foot + tall - 0.3, z, 0.16, 0.4);
      if (t < 0.05 || drv > 0.5) {
        kit.dust(x, 0.2, z, rate(0, 30, dt));
        kit.bone(x, 0.3, z, rate(1, 14, dt));
      }
    }
    if (up > 0.6) {
      // Two rails make the row a fence: a thing that blocks, not five separate stakes.
      const len = half * 2 + 0.3;
      const x0 = a.x - sx * len * 0.5;
      const z0 = a.z - cz * len * 0.5;
      nails.color(IRON_TINT[0] * 0.8, IRON_TINT[1] * 0.8, IRON_TINT[2] * 0.8, 1, 0.03);
      spike(x0, 0.6 * up, z0, a.yaw, 0, len, 1.5);
      spike(x0, 1.35 * up, z0, a.yaw, 0, len, 1.5);
    }
    // The line it holds, on the ground: a furrow of torn earth with a rust-iron glow along it,
    // brightest as it erupts, then a faint trace. Never a white bar.
    const flash = Math.max(1 - clamp01(t / 0.08), drv * 0.8);
    dark.color(0.03, 0.022, 0.016, (0.25 + 0.3 * flash) * sink, 0).shape(SHAPE_BEAM, 0, 0, 0);
    dark.strip(
      a.x - sx * (half + 0.3),
      a.z - cz * (half + 0.3),
      a.x + sx * (half + 0.3),
      a.z + cz * (half + 0.3),
      0.04,
      0.5 + 0.3 * flash,
    );
    glow.rgb(TINT.rust, 1.3 + 1.6 * flash, (0.3 + 0.5 * flash) * sink, 0.2 + 0.6 * flash);
    glow.shape(SHAPE_BEAM, 0.6, 0, 0);
    glow.strip(
      a.x - sx * (half + 0.3),
      a.z - cz * (half + 0.3),
      a.x + sx * (half + 0.3),
      a.z + cz * (half + 0.3),
      0.05,
      0.16 + 0.3 * flash,
    );
  };

  const drawCenser = (a: SkillActor, dt: number, time: number) => {
    const chain = a.scale > 0 ? a.scale : 2.6;
    // yaw is the way it is travelling; the hero is a chain's length to its left.
    const out = a.yaw - HALF_PI;
    const ox = Math.sin(out);
    const oz = Math.cos(out);
    const hx = a.x - ox * chain;
    const hz = a.z - oz * chain;
    const y = a.y > 0 ? a.y : 1.1;
    const top = y + 0.5;
    // Flung outward: the bowl hangs away from the hand that swings it.
    const tx = a.x - ox * 0.22;
    const tz = a.z - oz * 0.22;
    // Smoked pewter, not polished silver: a white orb on a chain read as a shrine bead (w14).
    thuribles.rgb(TINT.smoke, 2.2, 1, 0.04).put(tx, top, tz, a.yaw, 0, -0.5, 1.5, 1.5, 1.5);
    // The chain, from the hand to the ring.
    // Dark iron links, not a lit line.
    dark.rgb(TINT.smoke, 0.6, 0.85, 0).shape(SHAPE_BEAM, 1, 0, 1);
    dark.beam(b, hx, 1.45, hz, tx, top, tz, 0.06);
    glow.rgb(TINT.smoke, 1.4, 0.35, 0.05).shape(SHAPE_BEAM, 1, 0, 1);
    glow.beam(b, hx, 1.45, hz, tx, top, tz, 0.07);
    // Coals through the pierced lid: pale, as all fire here that is not Candlelight.
    const pulse = 0.8 + 0.2 * Math.sin(time * 9 + a.id);
    // Coals through the pierced lid: a small warm glow, and a curl of smoke above it.
    glow.rgb(TINT.corpse, 1.5 * pulse, 0.8, 0.6).shape(SHAPE_DISC, 0.6);
    glow.bill(b, a.x, y + 0.12, a.z, 0.4, 0.4);
    dark.rgb(TINT.smoke, 1, 0.45, 0).shape(SHAPE_WISP, 0, 0, time * 3 + a.id);
    dark.upright(b, a.x, y + 0.2, a.z, 0.6, 1.4);
    dark.color(0, 0, 0, 0.32, 0).shape(SHAPE_DISC, 0.7);
    dark.ground(a.x, 0.02, a.z, 0.4, 0.4, 0);
    kit.dust(a.x, y, a.z, rate(2, 16, dt));
  };

  const drawSmoke = (a: SkillActor, lit: boolean, time: number) => {
    const t = clamp01(a.t);
    const r = a.scale > 0 ? a.scale : 1;
    const seed = hash01(a.id);
    const fade = clamp01(t * 12) * clamp01((1 - t) * 2.5);
    // A low bank of ash-grey smoke, exactly as wide as the smoke that slows.
    const drift = time * 0.35 + seed * 6.28;
    dark.rgb(NEUTRAL.ash, 1.15, 0.3 * fade, 0).shape(SHAPE_DISC, 0.85);
    dark.ground(a.x, 0.07, a.z, r * 1.02, r * 1.02, drift);
    // A paler knot of it, curling as it thins, so the bank has a grain.
    const kx = a.x + Math.sin(drift * 2.1) * r * 0.3;
    const kz = a.z + Math.cos(drift * 1.7) * r * 0.3;
    dark.rgb(TINT.smoke, 1.6, 0.25 * fade, 0).shape(SHAPE_DISC, 0.95);
    dark.ground(kx, 0.09, kz, r * 0.55, r * 0.42, drift * 1.6);
    if (lit) {
      // Smoke in candlelight burns: small flames in Candlelight's own colour.
      const c = STATE_RGB.candlelight;
      for (let j = 0; j < 2; j++) {
        const ph = seed * 40 + j * 2.4;
        const flick = 0.7 + 0.3 * Math.sin(time * 13 + ph);
        const fx = a.x + Math.sin(ph) * r * 0.45;
        const fz = a.z + Math.cos(ph * 1.3) * r * 0.45;
        glow.rgb(c, 1.7 * flick, 0.85 * fade, 1.3).shape(SHAPE_FLAME, 0, 0.6);
        glow.upright(b, fx, 0.05, fz, 0.34, 0.6 + 0.25 * flick);
      }
    }
  };

  const drawHound = (a: SkillActor, dt: number, time: number) => {
    // t names the gait: 0 heel, 0.2 trot, 0.4 chase, 0.6 drag, 0.8 rising, 1 crumbling.
    const gait = Math.round(clamp01(a.t) * 5);
    const grown = a.scale > 0 ? clamp01(a.scale) : 1;
    const s = HOUND_SIZE * (gait >= 4 ? 0.35 + 0.65 * grown : 1);
    const beat = gait === 1 ? 11 : gait === 2 ? 19 : gait === 3 ? 12 : 0;
    const reach = gait === 1 ? 0.5 : gait === 2 ? 0.95 : gait === 3 ? 0.6 : 0;
    const ph = time * beat + hash01(a.id) * 6.28;
    const bound = gait === 2;
    const sy = Math.sin(a.yaw);
    const cy = Math.cos(a.yaw);
    // Rising: it climbs out of the grave nose first. Crumbling: it sinks and falls apart.
    const under = gait === 4 ? (1 - grown) * 0.7 : gait === 5 ? (1 - grown) * 0.35 : 0;
    const lift = (bound ? Math.abs(Math.sin(ph)) * 0.16 : Math.abs(Math.sin(ph)) * 0.04) - under;
    const pitch =
      gait === 4 ? -0.7 * (1 - grown) : bound ? Math.sin(ph + 0.6) * 0.14 : gait === 3 ? -0.1 : 0;
    // Old, smoke-dark bone, not the pale of the dead: a hound reads as a low dark shape with one
    // silver light, so it is never taken for one of them in a crowd, and never washes over the
    // Warden at heel.
    const lit = gait === 5 ? 0.02 : 0.04;
    hounds
      .color(HOUND_TINT[0], HOUND_TINT[1], HOUND_TINT[2], 1, lit)
      .put(a.x, lift * s, a.z, a.yaw, pitch, 0, s, s, s);
    // Four legs: a bound swings each pair together, a trot swings the diagonals.
    for (let k = 0; k < 4; k++) {
      const front = k < 2;
      const side = k & 1 ? 1 : -1;
      const fz = (front ? 0.36 : -0.4) * s;
      const fx = side * (front ? 0.13 : 0.11) * s;
      const hipY = (0.55 + lift) * s - fz * Math.sin(pitch);
      const swing = bound
        ? Math.sin(ph + (front ? 0 : 2.4)) * reach
        : Math.sin(ph + (front === side > 0 ? 0 : Math.PI)) * reach;
      nails.color(LEG_TINT[0], LEG_TINT[1], LEG_TINT[2], 1, lit);
      spike(
        a.x + sy * fz + cy * fx,
        hipY,
        a.z + cy * fz - sy * fx,
        a.yaw,
        HALF_PI - swing,
        Math.max(0.1, Math.min(LEG * s, hipY / Math.max(0.3, Math.cos(swing)))),
        1.5 * s,
      );
    }
    dark.color(0, 0, 0, 0.5, 0).shape(SHAPE_DISC, 0.7);
    dark.ground(a.x, 0.02, a.z, 0.42 * s, 0.9 * s, a.yaw);
    // An ash rim round the whole body so the low dark shape has an edge on dark ground (w14b).
    glow.rgb(TINT.ash, 1.5, 0.45, 0.1).shape(SHAPE_DISC, 0.75);
    glow.ground(a.x, 0.04, a.z, 0.5 * s, 0.95 * s, a.yaw);
    dark.color(0, 0, 0, 0.55, 0).shape(SHAPE_DISC, 0.7);
    dark.ground(a.x, 0.05, a.z, 0.4 * s, 0.82 * s, a.yaw);
    // Two cold eyes in the skull: the bright points, so a hound is found at a glance.
    const hx = a.x + sy * 0.7 * s;
    const hz = a.z + cy * 0.7 * s;
    const hy = (0.86 + lift) * s + Math.sin(-pitch) * 0.7 * s;
    glow.rgb(TINT.bone, 2.2, 1, 0.8).shape(SHAPE_STAR, 0, 0);
    glow.bill(b, hx + cy * 0.09 * s, hy, hz - sy * 0.09 * s, 0.2, 0.2);
    glow.bill(b, hx - cy * 0.09 * s, hy, hz + sy * 0.09 * s, 0.2, 0.2);
    if (gait === 2) {
      // On the chase: a wake of thrown earth streaming behind it.
      dark.color(0.03, 0.025, 0.02, 0.45, 0).shape(SHAPE_BEAM, 0, 0, 0);
      dark.strip(a.x, a.z, a.x - sy * 2.2 * s, a.z - cy * 2.2 * s, 0.03, 0.22 * s);
    }
    if (gait === 4) kit.dust(a.x, 0.2, a.z, rate(3, 50, dt));
    else if (gait === 5) kit.bone(a.x, 0.4 * s, a.z, rate(3, 40, dt));
    else if (gait === 2) kit.dust(a.x - sy * 0.5 * s, 0.1, a.z - cy * 0.5 * s, rate(3, 10, dt));
  };

  return {
    solids: [thuribles, hounds],
    draw(kind, a, dt, time) {
      if (kind === 'fence') drawFence(a, dt);
      else if (kind === 'censer') drawCenser(a, dt, time);
      else if (kind === 'smoke') drawSmoke(a, a.part === 'smoke-lit', time);
      else if (kind === 'hound') drawHound(a, dt, time);
    },
    dispose() {
      thuribleMesh.destroy();
      houndMesh.destroy();
    },
  };
}
