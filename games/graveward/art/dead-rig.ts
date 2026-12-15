/**
 * The crowd material: the shader every one of the dead is drawn with (the Warden keeps `rig.ts`).
 *
 * It poses a body the way `rig.ts` does, from a small joint table in the uniform block and four
 * numbers an instance, and adds what a crowd needs:
 *
 * - No two alike. Each joint has a `vary` and a `varyRoll`: how far the instance's seed bends it
 *   from the rest pose, so one hunches lower, one carries its head to the side, one drags an arm.
 * - A shamble. `skew` warps a joint's swing so it lurches forward and drags back.
 * - A flinch. The instance's `uv.w` snaps the joints that have a `flinch` (spine, head, arms).
 * - Parts that are only sometimes there. A vertex's colour alpha is a tag: 1 is the body, 2 to 5
 *   are the four state marks (drawn only while the instance has that state), 6 to 9 are variants
 *   picked by the seed (a cowl or a bare skull, a jaw or none). A hidden part collapses to a
 *   point in the vertex shader, so it costs no fill.
 * - The four states, on the body, each in its own place and its own colour (`STATE_COLOR`, used
 *   for nothing else): Pinned freezes the legs blue under a nail through the body, a fresh grave
 *   burns green in the chest, Named turns the head and eyes crimson, Candlelight is a flame above
 *   the head that lights the shoulders. The instance's `uv.z` carries the state bits.
 *
 * Per instance: `params` = walk phase, gait, dissolve, reach; `uv` = seed, charge, state bits,
 * flinch; `tint` = wear; `emissive` = hit flash, or below 0 a silhouette (`Crowd.silhouette`).
 * One `InstanceList` and one draw per kind.
 */
import {
  loadTexture,
  type Material,
  type Renderer,
  type Texture,
  WGSL_PBR,
} from '@thunderclap-engine/engine/render';
import { STATE_COLOR } from '../rules/types';
import { GLOW, lin, type Rgb } from './palette';
import type { Joint, RigLook } from './rig';

export const DEAD_MAX_JOINTS = 12;
const HEADER_ROWS = 7;
const JOINT_ROWS = 4;
/** The row after the joints: where the hero stands and how thin the dead round him are drawn. */
const POCKET_ROW = HEADER_ROWS + DEAD_MAX_JOINTS * JOINT_ROWS;
const UNIFORM_FLOATS = (POCKET_ROW + 2) * 4;
/**
 * Byte offset of the pocket rows in the crowd uniform block: hero x, hero z, strength, dev key;
 * then how deep the press is (0..1, `POCKET_DEEP_*`) and three spare floats.
 */
export const POCKET_OFFSET = POCKET_ROW * 16;
/** Floats in the pocket rows (`POCKET_OFFSET`). */
export const POCKET_FLOATS = 8;

/**
 * The pocket round the hero (problem 1 of the wave-11 critic pass: from about 7:00 he was lost
 * under a carpet of the dead). The dead that stand between him and the camera, or beside him,
 * are drawn as a stipple where they cover him or his mark, so his body and his mark sit in a clear
 * pocket of the press. They are all still there, still drawn and still hitting him: a body in
 * the pocket keeps `1 - POCKET_MAX` of its pixels, so its shape, its state mark and its
 * flash all read, only thinner. Their shadows are whole.
 *
 * Measured on the screen at the hero's depth (metres across and up the view from his feet): a
 * fragment thins when it lies within `POCKET_R` of the line from his feet to `POCKET_TALL` up
 * (his body, and the mark round his feet, which the camera sees as about 1 m by 0.8), fading out
 * by `POCKET_R_EDGE`; and when it stands no more than `POCKET_BEHIND` behind him (the ones behind
 * him are hidden by him, not the other way round), and within `POCKET_REACH` of him on the ground
 * (fading by `POCKET_REACH_EDGE`), so a far giant never thins.
 */
export const POCKET_R = 1.15;
export const POCKET_R_EDGE = 1.55;
export const POCKET_TALL = 2.1;
export const POCKET_BEHIND = 0.5;
export const POCKET_REACH = 2.4;
export const POCKET_REACH_EDGE = 3.2;
/** The share of a body's pixels let through at the heart of the pocket. */
export const POCKET_MAX = 0.72;
/**
 * A deep press (wave 13: at 8:30 and on, 300 to 380 of the dead, the hero was a ring and the
 * Lamplighter fell to something no one could see). As the press round him deepens (`deep`, 0..1,
 * from dead.ts) the pocket widens by `POCKET_DEEP_R` of its radius, reaches `POCKET_DEEP_REACH`
 * further out on the ground and lets through up to `POCKET_DEEP_MAX` at its heart.
 */
export const POCKET_DEEP_R = 0.4;
export const POCKET_DEEP_REACH = 0.35;
export const POCKET_DEEP_MAX = 0.9;
/**
 * The ones striking him (in touch reach, or a Brute winding up near him; flagged per instance by
 * a charge below zero) thin by no more than this: whatever is hurting him is always drawn near
 * whole, so a death is never to something unseen. His outline is drawn over them.
 */
export const POCKET_STRIKER_MAX = 0.25;

/** Vertex tags (colour alpha). Marks are in `STATE_BIT` order. */
export const TAG_BODY = 1;
export const TAG_GRAVE = 2;
export const TAG_PINNED = 3;
export const TAG_CANDLE = 4;
export const TAG_NAMED = 5;
/** Variants: A and its opposite, B and its opposite. */
export const TAG_A = 6;
export const TAG_NOT_A = 7;
export const TAG_B = 8;
export const TAG_NOT_B = 9;
/** A ribcage: the gaps between the ribs are cut out, so the chest is a hollow cage. */
export const TAG_RIBS = 10;
/**
 * What a part is made of, carried in the vertex tag as `tag + 16 * surface`. The shader paints
 * each its own way in the body's rest space, so the detail sticks to the body and costs no
 * vertices: 0 plain, then bone, cloth, hide, plate, bronze, stone.
 */
export const SURF_BONE = 1;
export const SURF_CLOTH = 2;
export const SURF_HIDE = 3;
export const SURF_PLATE = 4;
export const SURF_BRONZE = 5;
export const SURF_STONE = 6;
/** The surface paint's noise sheet: its size in texels, and lattice cells across it. */
const NOISE_SIZE = 512;
const FBM_CELLS = 16;
const NOISE_CELLS = 32;

export interface DeadJoint extends Joint {
  /** Radians of pitch the instance's seed adds or takes (plus or minus half of it). */
  vary?: number;
  /** The same for roll. */
  varyRoll?: number;
  /** 0..1: how lopsided the swing is (a lurch forward, a slow drag back). */
  skew?: number;
  /** Pitch added at a full flinch. */
  flinch?: number;
}

export interface DeadLook extends RigLook {
  /**
   * Rest heights (metres) that place the states on this body: the top of the legs (Pinned frost
   * ends here), the bottom and top of the chest (the fresh grave's glow), and the bottom of the
   * head (Named).
   */
  bands: readonly [number, number, number, number];
  /** 0..1: how dark the body's edge is drawn, so one body stands off the next. Default 0.35. */
  ink?: number;
  /** Ribs per metre of height on `TAG_RIBS` parts. Default 24. */
  ribs?: number;
  /** 0..1: the share of these that have lost the left arm. Default 0. */
  armless?: number;
}

const v3 = (c: Rgb): string => `vec3f(${c.map((x) => x.toFixed(4)).join(', ')})`;

const DEAD_WGSL = /* wgsl */ `
${WGSL_PBR}

struct DeadJoint {
  a: vec4f, // pivot xyz, parent
  b: vec4f, // swing, phase, reach, base
  c: vec4f, // roll, rollBase, idle, freq
  d: vec4f, // vary pitch, vary roll, skew, flinch
};
struct Dead {
  glow: vec4f,  // rgb, charge glow
  edge: vec4f,  // rgb, width
  surf: vec4f,  // roughness, metallic, rim, flutter
  shape: vec4f, // height, hem, darkness at the ground, lit colour ceiling
  cloth: vec4f, // hang back at rest, trail at a walk, ripple, lift at a walk
  bands: vec4f, // legs top, chest bottom, chest top, head bottom
  misc: vec4f,  // ink, ribs per metre, share with no left arm
  joints: array<DeadJoint, ${DEAD_MAX_JOINTS}>,
  pocket: vec4f, // hero x, hero z, strength (0 = none), dev key (1 = flat magenta, to measure)
  pocket2: vec4f, // deep press 0..1, spare
};
@group(1) @binding(0) var<uniform> rig: Dead;
@group(1) @binding(1) var deadSamp: sampler;
@group(1) @binding(2) var deadSheet: texture_2d<f32>;
const D_FLASH = ${v3(GLOW.flash)};
const S_GRAVE = ${v3(lin(STATE_COLOR.grave))};
const S_PINNED = ${v3(lin(STATE_COLOR.pinned))};
const S_CANDLE = ${v3(lin(STATE_COLOR.candlelight))};
const S_NAMED = ${v3(lin(STATE_COLOR.named))};

fn dead_rotate(q: vec3f, ax: f32, az: f32) -> vec3f {
  let cx = cos(ax);
  let sx = sin(ax);
  let q1 = vec3f(q.x, q.y * cx - q.z * sx, q.y * sx + q.z * cx);
  let cz = cos(az);
  let sz = sin(az);
  return vec3f(q1.x * cz - q1.y * sz, q1.x * sz + q1.y * cz, q1.z);
}

@vertex fn vs_dead(v: VertexIn) -> VSOut {
  var w = v;
  let walk = v.params.x;
  let gait = v.params.y;
  let reach = v.params.w;
  let seed = v.uvRect.x;
  let bits = u32(v.uvRect.z + 0.5);
  let flinch = v.uvRect.w;
  let ta = i32(v.color.a + 0.5);
  let tag = ta & 15;
  let t = globals.time;
  var p = v.pos;
  var n = v.normal;
  var show = true;
  if (tag >= 6 && tag <= 9) {
    let pick = fract(seed * select(11.0, 5.0, tag < 8)) < 0.5;
    show = pick == ((tag & 1) == 0);
  } else if (tag >= 2 && tag <= 5) {
    show = (bits & (1u << u32(tag - 2))) != 0u;
  }
  if (tag == ${TAG_CANDLE}) {
    // The flame: its tip (glow above 1) leans and stretches, never the same twice.
    let tip = max(0.0, v.uv.y - 1.0);
    let f = sin(t * 13.0 + seed * 50.0) * 0.6 + sin(t * 7.3 + seed * 20.0) * 0.4;
    p.x += f * 0.12 * tip;
    p.z += cos(t * 9.1 + seed * 31.0) * 0.08 * tip;
    p.y += (0.5 + 0.5 * f) * 0.14 * tip;
  }
  // Cloth: a travelling ripple that grows toward the hem.
  let flutter = rig.surf.w;
  if (flutter > 0.0) {
    let low = 1.0 - saturate(p.y / max(rig.shape.x, 0.01));
    let wave = sin(t * 3.1 + p.y * 3.7 + seed * 6.28 + p.x * 2.0);
    p.x += wave * flutter * low;
    p.z += cos(t * 2.3 + p.y * 2.9 + seed * 4.1) * flutter * low * 0.8;
  }
  // Cloth: pinned where the weight is 0, trailing behind (-z) and rippling toward the free end.
  let cw = max(0.0, -v.uv.y);
  if (cw > 0.0) {
    let c2 = cw * cw;
    let ripple = rig.cloth.z * cw;
    p.z -= c2 * (rig.cloth.x + rig.cloth.y * gait);
    p.y += c2 * rig.cloth.w * gait;
    let live = 0.45 + 0.55 * gait;
    p.x += sin(walk + p.y * 2.3 + p.z * 3.0) * ripple * 1.4 * gait
      + sin(t * 2.1 + p.y * 3.1 + p.z * 4.0 + seed * 6.28) * ripple * live;
    p.z += sin(t * 2.7 + p.x * 5.0 + p.y * 2.0 + seed * 3.1) * ripple * live;
  }
  var j = i32(v.uv.x + 0.5);
  // Some have lost an arm on the way up.
  if ((j == 3 || j == 8) && fract(seed * 23.7) < rig.misc.z) { show = false; }
  for (var k = 0; k < 4; k++) {
    if (j < 0 || j >= ${DEAD_MAX_JOINTS}) { break; }
    let J = rig.joints[j];
    let jv = fract(seed * (13.0 + f32(j) * 7.31)) - 0.5;
    let th = walk * J.c.w + J.b.y;
    let s = sin(th + J.d.z * cos(th));
    let ax = J.b.w + J.b.x * s * gait
      + J.c.z * sin(t * 1.7 + J.b.y + seed * 6.28) * (1.0 - gait)
      + J.b.z * reach + J.d.x * jv + J.d.w * flinch;
    let az = J.c.y + J.c.x * s * gait + J.d.y * jv;
    p = dead_rotate(p - J.a.xyz, ax, az) + J.a.xyz;
    n = dead_rotate(n, ax, az);
    j = i32(J.a.w);
  }
  if (!show) { p = vec3f(0.0); }
  w.pos = p;
  w.normal = n;
  var o = engine_vertex(w);
  // The rest position drives the dissolve noise and the state bands, so both stick to the body.
  o.tangent = vec4f(v.pos, v.uvRect.y);
  o.uv = vec2f(f32(bits) + seed * 0.9, f32(ta));
  return o;
}

fn dead_noise(lp: vec3f) -> f32 {
  let a = engine_fbm(vec2f(lp.x * 5.0 + lp.y * 2.1, lp.z * 5.0 - lp.y * 3.3), 3);
  let b = engine_noise(vec2f(lp.y * 7.0 + 13.0, lp.x * 3.0 + lp.z * 3.0));
  return a * 0.75 + b * 0.25;
}

// The surface paint reads its noise from a small tiling sheet (paintDeadNoise) and does not
// work it out: every fragment of every body pays for the paint, and a lookup costs a fraction
// of four hashes. These stand in for engine_noise, engine_fbm(p, 3) and dead_noise, with the
// same lattice sizes, so the marks keep their size. Level 0 always: the paint fades its own
// fine marks by pixel size, and a lookup with no derivative can sit inside a branch.
fn dead_n(p: vec2f) -> f32 {
  return textureSampleLevel(deadSheet, deadSamp, p * ${(1 / NOISE_CELLS).toFixed(6)}, 0.0).g;
}
fn dead_paint_noise(lp: vec3f) -> f32 {
  let a = textureSampleLevel(
    deadSheet, deadSamp,
    vec2f(lp.x * 5.0 + lp.y * 2.1, lp.z * 5.0 - lp.y * 3.3) * ${(1 / FBM_CELLS).toFixed(6)}, 0.0,
  ).r;
  let b = dead_n(vec2f(lp.y * 7.0 + 13.0, lp.x * 3.0 + lp.z * 3.0));
  return a * 0.75 + b * 0.25;
}

// 0..1 per fragment: the dissolve burns from the top down with a ragged front.
fn dead_dissolve_value(lp: vec3f) -> f32 {
  let top = saturate(lp.y / max(rig.shape.x, 0.01));
  return dead_noise(lp) * 0.6 + (1.0 - top) * 0.4;
}

// Ribs: x is 0 in a gap and 1 on bone; y is how well the stripes resolve at this distance
// (1 near, 0 far, where the cage is drawn solid and shaded by the average instead).
fn dead_ribs(lp: vec3f) -> vec2f {
  let f = (lp.y - abs(lp.x) * 0.35 + lp.z * 0.3) * rig.misc.y;
  let fw = fwidth(f);
  let bar = smoothstep(-0.25, 0.1, sin(f * 6.2832));
  // The breastbone and the spine are whole.
  let mid = 1.0 - smoothstep(0.012, 0.024, abs(lp.x));
  return vec2f(max(bar, mid), 1.0 - smoothstep(0.25, 0.5, fw));
}

fn dead_cut(in: VSOut, r: vec2f) -> bool {
  let lp = in.tangent.xyz;
  let da = in.params.z;
  if (da > 0.0 && dead_dissolve_value(lp) < da * 1.05) { return true; }
  let tag = i32(in.uv.y + 0.5) & 15;
  if (tag == 10 && r.y > 0.5 && r.x < 0.5) { return true; }
  let hem = rig.shape.y;
  if (hem > 0.0 && lp.y < hem && tag == 1) {
    let tear = engine_fbm(vec2f(atan2(lp.x, lp.z) * 2.2, lp.y * 1.5 + 3.0), 2);
    if (lp.y < hem * (0.35 + tear * 1.1)) { return true; }
  }
  return false;
}

@fragment fn fs_dead_shadow(in: VSOut) {
  let ribs = dead_ribs(in.tangent.xyz);
  if (dead_cut(in, ribs)) { discard; }
}

fn dead_fogged(c: vec3f, wp: vec3f) -> vec3f {
  return engine_fog(c, wp) - engine_fog(vec3f(0.0), wp);
}

fn dead_ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

// 0..POCKET_MAX: how much of this fragment is let through so the hero shows (see POCKET_R).
fn dead_pocket(P: vec3f) -> f32 {
  let deep = rig.pocket2.x;
  let pr = 1.0 + ${POCKET_DEEP_R.toFixed(2)} * deep;
  let reach = 1.0 + ${POCKET_DEEP_REACH.toFixed(2)} * deep;
  let H = vec3f(rig.pocket.x, 0.0, rig.pocket.y);
  let dir = normalize(camera.camera_pos.xyz - H);
  let rel = P - H;
  let q = rel - dir * dot(rel, dir);
  let axis = vec3f(0.0, 1.0, 0.0) - dir * dir.y;
  let s = clamp(dot(q, axis) / max(dot(axis, axis), 1e-4), 0.0, ${POCKET_TALL.toFixed(2)});
  let d = length(q - axis * s);
  let toward = dot(rel.xz, normalize(dir.xz));
  let core = 1.0 - smoothstep(${POCKET_R.toFixed(2)} * pr, ${POCKET_R_EDGE.toFixed(2)} * pr, d);
  let front = smoothstep(-${POCKET_BEHIND.toFixed(2)}, 0.0, toward);
  let near = 1.0 - smoothstep(${POCKET_REACH.toFixed(2)} * reach, ${POCKET_REACH_EDGE.toFixed(2)} * reach, length(rel.xz));
  return core * front * near * mix(${POCKET_MAX.toFixed(2)}, ${POCKET_DEEP_MAX.toFixed(2)}, deep);
}

@fragment fn fs_dead(in: VSOut, @builtin(front_facing) front: bool) -> FragOut {
  let ribs = dead_ribs(in.tangent.xyz);
  if (dead_cut(in, ribs)) { discard; }
  if (rig.pocket.z > 0.0) {
    // The pocket round the hero: a stipple, in screen pixels, so it holds still as they walk.
    let dpr = max(globals.targetSize.x / max(globals.logicalSize.x, 1.0), 1.0);
    var thin = dead_pocket(in.worldPos) * rig.pocket.z;
    // One striking him keeps its body (a charge below zero flags it).
    if (in.tangent.w < -0.5) { thin = min(thin, ${POCKET_STRIKER_MAX.toFixed(2)}); }
    if (thin > dead_ign(floor(in.clip.xy / dpr))) { discard; }
  }
  var n = normalize(in.normal);
  if (!front) { n = -n; }
  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  let bits = u32(in.uv.x + 0.01);
  let seed = fract(in.uv.x) / 0.9;
  let ta = i32(in.uv.y + 0.5);
  let tag = ta & 15;
  let surface = ta >> 4;
  let lp = in.tangent.xyz;
  let charge = max(in.tangent.w, 0.0);
  let joint = in.local.x;
  var base = in.color.rgb;
  var rough = rig.surf.x;
  var metal = rig.surf.y;

  // ---- what it is made of ----
  // Painted in the body's rest space, so it sticks to the body and does not swim; shifted by
  // the body's seed, so no two wear the same stains. Three scales: blotches a hand wide that
  // hold at the game camera, marks a finger wide that fade out past a few metres, and grain
  // that is only there up close. Each fades before it is smaller than a pixel, so a crowd in
  // motion does not shimmer.
  let px = length(fwidth(lp));
  let near = 1.0 - smoothstep(0.003, 0.009, px);
  let mid = 1.0 - smoothstep(0.012, 0.035, px);
  let sp = lp + vec3f(seed * 7.3, seed * 3.1, seed * 5.7);
  let up = lp.y / max(rig.shape.x, 0.01);
  var relief = 0.0;
  if (surface > 0 && (tag == 1 || tag >= 6)) {
    let m1 = dead_paint_noise(sp * 0.9);
    let m2 = dead_n(vec2f(sp.x * 23.0 + sp.z * 17.0, sp.y * 23.0 - sp.z * 11.0));
    if (surface == ${SURF_BONE}) {
      // Old bone: brown stains, grain along its length, hairline cracks, earth on the feet.
      let stain = smoothstep(0.34, 0.66, m1);
      base *= mix(vec3f(0.46, 0.4, 0.31), vec3f(1.24, 1.21, 1.14), stain);
      let grain = dead_n(vec2f((sp.x + sp.z) * 90.0, sp.y * 8.0));
      base *= 1.0 - 0.3 * near * grain;
      let crack = (1.0 - smoothstep(0.0, 0.04, abs(m2 - 0.5))) * mid;
      base *= 1.0 - 0.6 * crack;
      base *= mix(0.5, 1.0, smoothstep(0.0, 0.22, up + (m1 - 0.5) * 0.2));
      relief = stain * 0.3 - crack * 0.7 + grain * 0.15 * near;
    } else if (surface == ${SURF_CLOTH}) {
      // Rotten cloth: earth climbing from the hem, long folds, threadbare patches, a weave.
      let dirt = 1.0 - smoothstep(0.0, 0.5, up + (m1 - 0.5) * 0.5);
      base = mix(base, vec3f(0.05, 0.042, 0.032), dirt * 0.75);
      let folds = dead_n(vec2f(atan2(sp.x, sp.z) * 5.0, sp.y * 1.3));
      base *= 0.74 + 0.62 * folds;
      let bare = smoothstep(0.68, 0.9, m2) * mid;
      base *= 1.0 + 0.55 * bare;
      let weave = sin((lp.x + lp.z) * 300.0) * sin(lp.y * 300.0);
      base *= 1.0 + 0.3 * near * weave;
      relief = folds * 0.7 + weave * 0.12 * near;
    } else if (surface == ${SURF_HIDE}) {
      // Dead hide: mottled livid and pale, pocked, crossed by long scars sewn shut.
      let mott = smoothstep(0.3, 0.7, m1);
      base *= mix(vec3f(0.5, 0.47, 0.45), vec3f(1.28, 1.22, 1.1), mott);
      base *= 1.0 - 0.3 * mid * smoothstep(0.62, 0.9, m2);
      let sn = abs(dead_n(vec2f(sp.x * 3.0 + sp.y * 1.5, sp.z * 3.0 - sp.y * 2.0)) - 0.5);
      let scar = (1.0 - smoothstep(0.0, 0.022, sn)) * mid;
      let sewn = (1.0 - smoothstep(0.02, 0.06, sn)) * mid
        * step(0.6, fract(dot(sp, vec3f(31.0, 37.0, 29.0))));
      base = mix(base, base * 1.8 + vec3f(0.02), scar * 0.8);
      base *= 1.0 - 0.7 * sewn * (1.0 - scar);
      relief = mott * 0.4 + scar * 0.9;
    } else if (surface == ${SURF_PLATE}) {
      // Old plate: rust creeping up from the ground, pits, bright scratches on what is left.
      let rust = smoothstep(0.5, 0.72, m1 + (m2 - 0.5) * 0.25 + (1.0 - up) * 0.14);
      base = mix(base, vec3f(0.085, 0.055, 0.038), rust * 0.85);
      rough = mix(rough, 0.96, rust);
      metal *= 1.0 - rust;
      let pit = smoothstep(0.78, 0.92, m2) * mid;
      base *= 1.0 - 0.6 * pit;
      let scratch = dead_n(vec2f((sp.x + sp.z * 0.6) * 140.0, sp.y * 6.0));
      base += vec3f(0.07) * near * smoothstep(0.75, 0.95, scratch) * (1.0 - rust);
      relief = m1 * 0.9 - pit * 0.6 - rust * 0.2;
    } else if (surface == ${SURF_BRONZE}) {
      // Cast bronze gone to verdigris: pale chalky runs down from the crown, and cast seams.
      let run = dead_n(vec2f(atan2(sp.x, sp.z) * 7.0, sp.y * 0.9));
      let verd = smoothstep(0.45, 0.72, run * 0.7 + m1 * 0.5);
      base = mix(base, vec3f(0.17, 0.19, 0.15), verd * 0.8);
      rough = mix(rough, 0.95, verd);
      metal *= 1.0 - verd * 0.9;
      let seam = (1.0 - smoothstep(0.0, 0.035, abs(fract(lp.y * 2.5 + 0.25) - 0.5))) * mid;
      base *= 1.0 - 0.55 * seam;
      relief = m1 * 0.4 - seam;
    } else {
      // Grave stone: weathered, with pale lichen.
      base *= 0.66 + 0.68 * m1;
      base = mix(base, vec3f(0.2, 0.2, 0.17), smoothstep(0.72, 0.86, m2) * mid * 0.6);
      relief = m1;
    }
  }
  // The relief catches the moon: dents, folds and scars are shaded, not only painted.
  {
    let dpx = dpdx(in.worldPos);
    let dpy = dpdy(in.worldPos);
    let r1 = cross(dpy, n);
    let r2 = cross(n, dpx);
    let det = dot(dpx, r1);
    let grad = sign(det) * (dpdx(relief) * r1 + dpdy(relief) * r2);
    // Capped: a hairline is a shallow groove, never a mirror turned to the moon.
    let g = grad * (0.012 * mid / max(abs(det), 1e-12));
    n = normalize(n - g * min(1.0, 0.55 / max(length(g), 1e-5)));
  }
  let ndv = saturate(dot(n, v));
  let fres = 1.0 - ndv;
  if (tag == 10) {
    // Inside the cage it is dark; far away the gaps are a shade and not holes.
    let r = ribs;
    base *= mix(0.45 + 0.55 * r.x, 1.0, r.y);
    if (!front) { base *= 0.22; }
  }
  let hgt = smoothstep(0.0, rig.shape.x * 0.6, in.worldPos.y);
  var lit = engine_pbr_layers(
    base, metal, rough, n, v, in.worldPos, 1.0, vec3f(0.0),
    engine_instance_layers(in.flags),
  );
  // Darker toward the ground and lifted where a surface faces the sky: in a press every head and
  // pair of shoulders is a pale shape over the dark legs of the one behind it.
  lit *= mix(1.0 - rig.shape.z, 1.0, hgt);
  lit += dead_fogged(base * saturate(n.y) * saturate(n.y) * 0.16 * hgt, in.worldPos);
  // A dark edge: one body stands off the next even where they are the same grey.
  lit *= mix(1.0 - rig.misc.x, 1.0, smoothstep(0.0, 0.5, ndv));
  // Rim light, in the lit colour and not the bloom target: an edge, never a halo.
  let rim = pow(fres, 2.5) * rig.surf.z;
  lit += dead_fogged(rig.glow.rgb * rim, in.worldPos);
  let cap = rig.shape.w;
  let peak = max(lit.r, max(lit.g, lit.b));
  if (peak > cap) { lit *= cap / peak; }
  var glow = vec3f(0.0);
  let gv = in.local.y;
  var gk = max(gv, 0.0) * (1.0 + rig.glow.w * charge);
  if (gv >= 9.5) { gk = (gv - 10.0) * charge; }
  var glowC = rig.glow.rgb;

  // ---- the four states, each in its own place on the body ----
  if (tag >= 2 && tag <= 5) {
    // A mark: all state colour.
    var c = S_GRAVE;
    var k = 0.85 + 0.15 * sin(globals.time * 3.0 + lp.y * 9.0);
    if (tag == ${TAG_PINNED}) { c = S_PINNED; k = 1.0; }
    if (tag == ${TAG_CANDLE}) {
      c = S_CANDLE;
      k = 0.8 + 0.2 * sin(globals.time * 17.0 + in.worldPos.x * 3.0);
    }
    if (tag == ${TAG_NAMED}) { c = S_NAMED; k = 0.85 + 0.15 * sin(globals.time * 5.0); }
    lit = c * (0.45 + 0.3 * ndv);
    glowC = c * k * 0.45;
  } else {
    if ((bits & 2u) != 0u) {
      // Pinned: cold iron blue climbs the legs like frost and holds them.
      let top = rig.bands.x;
      let ragged = dead_noise(lp * 1.7) * 0.35 * top;
      let k = 1.0 - smoothstep(top * 0.75, top * 1.1, lp.y + ragged);
      lit = mix(lit, S_PINNED * (0.13 + 0.4 * fres), k * 0.72);
      glow += S_PINNED * k * (0.02 + 0.12 * fres * fres);
    }
    if ((bits & 1u) != 0u) {
      // A fresh grave: soul green burns inside the chest and shows wherever the body is dark.
      let lo = rig.bands.y;
      let hi = rig.bands.z;
      let band = smoothstep(lo - 0.12 * (hi - lo), lo + 0.2 * (hi - lo), lp.y)
        * (1.0 - smoothstep(hi - 0.15 * (hi - lo), hi + 0.1 * (hi - lo), lp.y));
      let torso = 1.0 - smoothstep(1.4, 1.6, joint);
      let dark = 1.0 - smoothstep(0.03, 0.22, max(base.r, max(base.g, base.b)));
      let beat = 0.8 + 0.2 * sin(globals.time * 2.6 + in.worldPos.x + in.worldPos.z);
      // Veins, not a fill: thin bright lines that branch over the chest, and a faint light
      // under the skin between them.
      let vn = dead_noise(lp * 1.4);
      let line = pow(1.0 - saturate(abs(vn - 0.5) * 7.0), 2.0);
      let k = band * torso * beat;
      let under = k * (0.03 + 0.06 * dark) * ndv;
      lit = mix(lit, S_GRAVE * 0.5, saturate(k * line * 0.9 + under));
      glow += S_GRAVE * k * (line * 0.3 + under * 0.25);
      // Through the gaps of the ribs it is all light.
      if (tag == 10 && !front) { glow += S_GRAVE * beat * 0.9; }
    }
    if ((bits & 8u) != 0u) {
      // Named: the head is marked crimson, and it looks back with crimson eyes.
      let k = smoothstep(1.5, 1.9, joint) * (1.0 - smoothstep(2.1, 2.5, joint));
      // A stain and a rim, not a fill: the skull keeps its shading, so sockets and jaw stay.
      let lum = dot(lit, vec3f(0.3, 0.55, 0.15));
      // Planes: up-facing bone is brightest, the under-jaw and the turned-away sides go dark.
      let plane = (0.25 + 0.75 * saturate(n.y * 0.6 + 0.5)) * (0.3 + 0.7 * ndv);
      let stain = S_NAMED * (min(lum * lum * 2.4, 0.5) + 0.03) * plane * 1.4
        + S_NAMED * 0.3 * pow(fres, 4.0);
      lit = mix(lit, stain, k * 0.92);
      glow += S_NAMED * k * 0.07 * pow(fres, 3.0);
      if (gv > 0.0 && gv < 9.5) { glowC = mix(glowC, S_NAMED * 1.6, k); }
    }
    if ((bits & 4u) != 0u) {
      // Candlelight: the flame it carries lights its head and shoulders from above.
      let k = smoothstep(mix(rig.bands.y, rig.bands.z, 0.6), rig.bands.w, lp.y) * saturate(n.y * 0.9 + 0.12);
      lit += dead_fogged(S_CANDLE * (base + 0.03) * k * 0.95, in.worldPos);
      glow += S_CANDLE * k * fres * 0.06;
    }
    // Hit flash: the body turns pale ash for a moment. A colour, not light, so a crowd struck
    // at once shows as pale bodies and never stacks into a white bloom.
    lit = mix(lit, D_FLASH, saturate(in.emissive) * 0.7);
  }
  glow += glowC * gk;
  let da = in.params.z;
  if (da > 0.0) {
    let dv = dead_dissolve_value(lp);
    let e = 1.0 - smoothstep(da * 1.05, da * 1.05 + rig.edge.w, dv);
    lit = mix(lit, rig.edge.rgb * 0.8, e);
    glow += rig.edge.rgb * e * 0.25;
  }
  // A silhouette (the codex's unmet dead, a negative emissive): a black shape, no eyes, no bell.
  let shown = 1.0 - saturate(-in.emissive);
  lit *= shown;
  glow *= shown;
  var o: FragOut;
  o.color = vec4f(lit, 1.0);
  o.emissive = vec4f(dead_fogged(glow, in.worldPos), 1.0);
  if (rig.pocket.w > 0.5) {
    // Dev only: a flat key colour, so a script can count the hero's pixels the dead cover.
    o.color = vec4f(1.0, 0.0, 1.0, 1.0);
    o.emissive = vec4f(0.0, 0.0, 0.0, 1.0);
  }
  engine_write_aux(&o, vec2f(rig.surf.x, rig.surf.y), engine_velocity(in));
  return o;
}
`;

/**
 * `dead_pocket` on the CPU, for the tests: how much of a body's surface at `p` (world) is let
 * through, for a hero at (hx, 0, hz) and a camera at `eye`.
 */
export function pocketThin(
  p: readonly [number, number, number],
  hx: number,
  hz: number,
  eye: readonly [number, number, number],
  deep = 0,
  striker = false,
): number {
  const ss = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  let dx = eye[0] - hx;
  let dy = eye[1];
  let dz = eye[2] - hz;
  const dl = Math.hypot(dx, dy, dz);
  dx /= dl;
  dy /= dl;
  dz /= dl;
  const rx = p[0] - hx;
  const ry = p[1];
  const rz = p[2] - hz;
  const rd = rx * dx + ry * dy + rz * dz;
  const qx = rx - dx * rd;
  const qy = ry - dy * rd;
  const qz = rz - dz * rd;
  const ax = -dx * dy;
  const ay = 1 - dy * dy;
  const az = -dz * dy;
  const aa = Math.max(ax * ax + ay * ay + az * az, 1e-4);
  const s = Math.min(POCKET_TALL, Math.max(0, (qx * ax + qy * ay + qz * az) / aa));
  const d = Math.hypot(qx - ax * s, qy - ay * s, qz - az * s);
  const hl = Math.hypot(dx, dz);
  const toward = (rx * dx + rz * dz) / hl;
  const pr = 1 + POCKET_DEEP_R * deep;
  const reach = 1 + POCKET_DEEP_REACH * deep;
  const core = 1 - ss(POCKET_R * pr, POCKET_R_EDGE * pr, d);
  const front = ss(-POCKET_BEHIND, 0, toward);
  const near = 1 - ss(POCKET_REACH * reach, POCKET_REACH_EDGE * reach, Math.hypot(rx, rz));
  const thin = core * front * near * (POCKET_MAX + (POCKET_DEEP_MAX - POCKET_MAX) * deep);
  return striker ? Math.min(thin, POCKET_STRIKER_MAX) : thin;
}

/** Pack a look and a joint table into the crowd uniform block. */
export function packDead(look: DeadLook, joints: readonly DeadJoint[]): Float32Array<ArrayBuffer> {
  if (joints.length > DEAD_MAX_JOINTS) throw new Error(`dead rig: ${joints.length} joints`);
  const u = new Float32Array(UNIFORM_FLOATS);
  u.set(look.glow, 0);
  u[3] = look.chargeGlow ?? 0;
  u.set(look.edge, 4);
  u[7] = look.edgeWidth ?? 0.08;
  u[8] = look.roughness ?? 0.9;
  u[9] = look.metallic ?? 0;
  u[10] = look.rim ?? 0;
  u[11] = look.flutter ?? 0;
  u[12] = look.height;
  u[13] = look.hem ?? 0;
  u[14] = look.ground ?? 0.45;
  u[15] = look.cap ?? 0.6;
  if (look.cloth) u.set(look.cloth, 16);
  u.set(look.bands, 20);
  u[24] = look.ink ?? 0.35;
  u[25] = look.ribs ?? 24;
  u[26] = look.armless ?? 0;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const o = (HEADER_ROWS + i * JOINT_ROWS) * 4;
    if ((j.parent ?? -1) >= i) throw new Error(`dead rig: joint ${i} has parent ${j.parent}`);
    u[o] = j.pivot[0];
    u[o + 1] = j.pivot[1];
    u[o + 2] = j.pivot[2];
    u[o + 3] = j.parent ?? -1;
    u[o + 4] = j.swing ?? 0;
    u[o + 5] = j.phase ?? 0;
    u[o + 6] = j.reach ?? 0;
    u[o + 7] = j.base ?? 0;
    u[o + 8] = j.roll ?? 0;
    u[o + 9] = j.rollBase ?? 0;
    u[o + 10] = j.idle ?? 0;
    u[o + 11] = j.freq ?? 1;
    u[o + 12] = j.vary ?? 0;
    u[o + 13] = j.varyRoll ?? 0;
    u[o + 14] = j.skew ?? 0;
    u[o + 15] = j.flinch ?? 0;
  }
  return u;
}

/**
 * The sheet the surface paint reads, tiling in both directions. Red: three octaves of value
 * noise, halving (0..0.875), `FBM_CELLS` cells of the first across the sheet. Green: one octave,
 * `NOISE_CELLS` cells across. Both are the engine's `engine_noise` (lattice values, smoothstep
 * between), wrapped. Alpha is 255.
 */
export function paintDeadNoise(): Uint8Array<ArrayBuffer> {
  const n = NOISE_SIZE;
  const out = new Uint8Array(n * n * 4);
  // A lattice value for cell (x, y) of layer `l`, wrapped at `cells`.
  const at = (x: number, y: number, cells: number, l: number): number => {
    let h =
      (((x % cells) + cells) % cells) * 374761393 + (((y % cells) + cells) % cells) * 668265263;
    h = Math.imul(h ^ (l * 1274126177), 1103515245);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (u: number, v: number, cells: number, l: number): number => {
    const x = u * cells;
    const y = v * cells;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy, cells, l);
    const b = at(ix + 1, iy, cells, l);
    const c = at(ix, iy + 1, cells, l);
    const d = at(ix + 1, iy + 1, cells, l);
    return a + (b - a) * sx + (c - a + (a - b + d - c) * sx) * sy;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      const fbm =
        0.5 * noise(u, v, FBM_CELLS, 1) +
        0.25 * noise(u, v, FBM_CELLS * 2, 2) +
        0.125 * noise(u, v, FBM_CELLS * 4, 3);
      const i = (y * n + x) * 4;
      out[i] = Math.round(fbm * 255);
      out[i + 1] = Math.round(noise(u, v, NOISE_CELLS, 4) * 255);
      out[i + 2] = 0;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** One sheet per renderer, shared by every kind's material; it lives as long as the renderer. */
const SHEETS = new WeakMap<Renderer, Texture>();
function deadNoise(renderer: Renderer): Texture {
  let t = SHEETS.get(renderer);
  if (!t) {
    t = loadTexture(
      renderer.device,
      { width: NOISE_SIZE, height: NOISE_SIZE, data: paintDeadNoise() },
      { format: 'rgba8unorm', mips: false, label: 'gw-dead-noise' },
    );
    SHEETS.set(renderer, t);
  }
  return t;
}

/** The crowd material for one kind of the dead. */
export function createDeadMaterial(
  renderer: Renderer,
  label: string,
  look: DeadLook,
  joints: readonly DeadJoint[],
): Material {
  const m = renderer.createMaterial({
    label,
    wgsl: DEAD_WGSL,
    vertexEntry: 'vs_dead',
    fragmentEntry: 'fs_dead',
    shadowFragmentEntry: 'fs_dead_shadow',
    uniformBytes: UNIFORM_FLOATS * 4,
    blend: 'opaque',
    aux: true,
    textures: 1,
    sampler: 'linear-repeat',
  });
  m.setTexture(0, deadNoise(renderer));
  m.setUniforms(packDead(look, joints));
  return m;
}
