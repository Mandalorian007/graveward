/**
 * The rig material: one shader for every body in the night (the Warden and the five dead).
 *
 * A body is one merged mesh. Each vertex names its joint in `uv.x` and its glow in `uv.y`.
 * Joints are a small table in the material's uniform block (pivot, parent, swing amounts),
 * so the vertex shader poses the body from four numbers per instance:
 *
 * - `params.x` walk phase (radians), `params.y` gait 0..1 (idle to full stride),
 * - `params.z` dissolve 0..1 (death), `params.w` reach 0..1 (rising, attacking),
 * - `uv.x` (the instance uvRect) a per-instance seed, `uv.y` a per-instance charge 0..1 (the
 *   Warden's ward, the Bell-Eater's rage), `emissive` the hit flash.
 *
 * A vertex's `uv.y` has three readings: above 0 it glows by that much; 10 and over it glows only
 * with the instance's charge (cracks that open); below 0 it is cloth, and its size is how far the
 * vertex is from where the cloth is pinned (a cloak's hem, a banner's tail), so it trails and
 * ripples with the walk.
 *
 * So the whole crowd of one kind is one `InstanceList` and one draw, posed on the GPU, with no
 * per-frame allocation and no skinning palette. The fragment does the dissolve (with an ash
 * edge), the glow (eyes, blades, the bell), a rim light and the hit flash, then shades through
 * the engine's PBR and fog like the standard material. Only the glow reaches the bloom target.
 */
import { type Material, type Renderer, WGSL_PBR } from '@thunderclap-engine/engine/render';
import { GLOW, HERO, type Rgb } from './palette';

/** Most joints one body may have. */
export const MAX_JOINTS = 12;
/** vec4 rows before the joint table in the uniform block. */
const HEADER_ROWS = 6;
/** vec4 rows per joint. */
const JOINT_ROWS = 3;
const UNIFORM_FLOATS = (HEADER_ROWS + MAX_JOINTS * JOINT_ROWS) * 4;

/** One joint. Angles in radians; a positive `pitch` tips +y toward +z (forward). */
export interface Joint {
  /** Pivot in model space (metres, feet at y 0, facing +z). */
  pivot: readonly [number, number, number];
  /** Index of the parent joint, or -1. Parents must come before children. */
  parent?: number;
  /** Rest pitch. */
  base?: number;
  /** Walk swing amplitude (pitch), scaled by gait. */
  swing?: number;
  /** Phase offset of the swing (left leg 0, right leg pi). */
  phase?: number;
  /** Pitch added at full reach. */
  reach?: number;
  /** Idle sway amplitude (pitch), scaled by 1 - gait. */
  idle?: number;
  /** Walk roll amplitude (about z). */
  roll?: number;
  /** Rest roll. */
  rollBase?: number;
  /** Swing frequency multiplier (2: twice per stride, a bob). Default 1. */
  freq?: number;
}

export interface RigLook {
  /** Glow colour (linear, before strength): eyes, blades. Vertex `uv.y` scales it. */
  glow: Rgb;
  /** Dissolve edge colour (linear) and width in noise units. */
  edge: Rgb;
  edgeWidth?: number;
  roughness?: number;
  metallic?: number;
  /** Body height, for the dissolve's top-down bias. */
  height: number;
  /** Rim light strength (wraiths, the Warden), in the glow colour. Lit colour, never bloom. */
  rim?: number;
  /** Ceiling on the lit colour, 0..1 (default 0.6). Only the Warden goes higher. */
  cap?: number;
  /** Cloth flutter amplitude in metres (wraith robes). */
  flutter?: number;
  /** Tattered hem: vertices below this height are cut by noise (wraiths). 0: none. */
  hem?: number;
  /**
   * Cloth (vertices with a negative `uv.y`): metres the free end hangs back at rest, metres more
   * it trails at a full walk, ripple amplitude, and metres it lifts at a full walk.
   */
  cloth?: readonly [number, number, number, number];
  /** The Warden: a hurt flash that brightens his edge and keeps his colour, and the pale ward. */
  hero?: boolean;
  /**
   * How dark a body is at the ground, 0..1 (default 0.5): bodies fade to shadow toward their
   * feet, so in a press each head and pair of shoulders stands off the legs of the one behind.
   */
  ground?: number;
  /** How much the instance's charge multiplies the glow (the Bell-Eater's rage). */
  chargeGlow?: number;
  /** Alpha of the see-through outline (`createGhostMaterial`); 0 for every body but the Warden. */
  ghost?: number;
  /**
   * Light a body gives off for itself, as a share of its own colour (default 0). It is a floor,
   * not a lamp: the side turned from every light still shows its form and its colour, so a body
   * walking away from the moon is never a black shape. The Warden's is the highest.
   */
  fill?: number;
}

/** The see-through outline's colour: pale, with a breath of the hero's own cloth in it. */
const ghostDecl = (cloth: Rgb): string =>
  `const RIG_GHOST = vec3f(${cloth.map((c, i) => (c * 0.45 + GLOW.sword[i] * 0.5).toFixed(4)).join(', ')});`;
const GHOST_DECL = ghostDecl(HERO.cloak);

const RIG_WGSL = /* wgsl */ `
${WGSL_PBR}

struct RigJoint {
  a: vec4f, // pivot xyz, parent
  b: vec4f, // swing, phase, reach, base
  c: vec4f, // roll, rollBase, idle, freq
};
struct Rig {
  glow: vec4f,  // rgb, self-fill (a floor under the lit colour, as a share of the base colour)
  edge: vec4f,  // rgb, width
  surf: vec4f,  // roughness, metallic, rim, flutter
  shape: vec4f, // height, hem, joint count, lit colour ceiling
  cloth: vec4f, // hang back at rest, trail at a walk, ripple, lift at a walk
  mode: vec4f,  // hero, darkness at the ground, charge glow, see-through outline alpha
  joints: array<RigJoint, ${MAX_JOINTS}>,
};
@group(1) @binding(0) var<uniform> rig: Rig;
const RIG_FLASH = vec3f(${GLOW.flash.map((c) => c.toFixed(4)).join(', ')});
const RIG_WARD = vec3f(${GLOW.sword.map((c) => c.toFixed(4)).join(', ')});
${GHOST_DECL}
/** The ghost's soot wash inside the outline, per layer (rig.mode.w scales it). */
const GHOST_SOOT = 0.5;

fn rig_rotate(q: vec3f, ax: f32, az: f32) -> vec3f {
  let cx = cos(ax);
  let sx = sin(ax);
  let q1 = vec3f(q.x, q.y * cx - q.z * sx, q.y * sx + q.z * cx);
  let cz = cos(az);
  let sz = sin(az);
  return vec3f(q1.x * cz - q1.y * sz, q1.x * sz + q1.y * cz, q1.z);
}

@vertex fn vs_rig(v: VertexIn) -> VSOut {
  var w = v;
  let walk = v.params.x;
  let gait = v.params.y;
  let reach = v.params.w;
  let seed = v.uvRect.x;
  // Dev and tests can hold him still: the instance's fourth uv value is 0 and time stops.
  let t = globals.time * step(0.5, v.uvRect.w);
  var p = v.pos;
  var n = v.normal;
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
  for (var k = 0; k < 4; k++) {
    if (j < 0 || j >= ${MAX_JOINTS}) { break; }
    let J = rig.joints[j];
    var s = sin(walk * J.c.w + J.b.y);
    // The legs sweep at an even rate, so a planted foot keeps pace with the ground under it
    // through the whole step (a sine runs half again too fast at mid-step and slides).
    if (j == 5 || j == 6) { s = mix(s, asin(clamp(s, -1.0, 1.0)) * 0.6366, 0.8); }
    let ax = J.b.w + J.b.x * s * gait + J.c.z * sin(t * 1.7 + J.b.y + seed * 6.28) * (1.0 - gait)
      + J.b.z * reach;
    let az = J.c.y + J.c.x * s * gait;
    p = rig_rotate(p - J.a.xyz, ax, az) + J.a.xyz;
    n = rig_rotate(n, ax, az);
    j = i32(J.a.w);
  }
  // The see-through outline is drawn a little inside his surface, so that in plain view no
  // coloured fringe shows round the lit body's edge.
  // Cloth is one thin sheet: moved along its normal it would slide out sideways, so it stays.
  w.pos = p - n * (0.022 * step(0.001, rig.mode.w) * step(0.0, v.uv.y));
  w.normal = n;
  var o = engine_vertex(w);
  // The rest position drives the dissolve noise, so the pattern sticks to the body.
  o.tangent = vec4f(v.pos, v.uvRect.y);
  return o;
}

fn rig_noise(lp: vec3f) -> f32 {
  let a = engine_fbm(vec2f(lp.x * 5.0 + lp.y * 2.1, lp.z * 5.0 - lp.y * 3.3), 3);
  let b = engine_noise(vec2f(lp.y * 7.0 + 13.0, lp.x * 3.0 + lp.z * 3.0));
  return a * 0.75 + b * 0.25;
}

// 0..1 per fragment: dissolve burns from the top down with a ragged front.
fn rig_dissolve_value(lp: vec3f) -> f32 {
  let top = saturate(lp.y / max(rig.shape.x, 0.01));
  return rig_noise(lp) * 0.6 + (1.0 - top) * 0.4;
}

fn rig_cut(in: VSOut) -> bool {
  let lp = in.tangent.xyz;
  let da = in.params.z;
  if (da > 0.0 && rig_dissolve_value(lp) < da * 1.05) { return true; }
  let hem = rig.shape.y;
  if (hem > 0.0 && lp.y < hem) {
    let tear = engine_fbm(vec2f(atan2(lp.x, lp.z) * 2.2, lp.y * 1.5 + 3.0), 2);
    if (lp.y < hem * (0.35 + tear * 1.1)) { return true; }
  }
  return false;
}

@fragment fn fs_rig_shadow(in: VSOut) {
  if (rig_cut(in)) { discard; }
}

// The Warden's outline, a thin pale line with a breath of his red in it, with no depth test. It is drawn after the world and
// before his lit body (warden.ts orders the two), so the body paints over it wherever he is
// in plain view and it shows only where something stands in front of him: a headstone, a tree,
// a press of the dead. It never tints the lit body. Both faces of every part draw (cloth has
// one face only), so the alpha is per layer and a solid part shows as two.
@fragment fn fs_rig_ghost(in: VSOut, @builtin(front_facing) front: bool) -> FragOut {
  var n = normalize(in.normal);
  if (!front) { n = -n; }
  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  // An outline, not a fill: the shape is drawn where its surface turns away from the eye, so
  // what hides him still shows through the middle of it. Cloth is one thin sheet with no edge
  // of its own to turn, so it keeps a faint wash.
  let fres = 1.0 - saturate(dot(n, v));
  let edge = smoothstep(0.62, 0.9, fres);
  let hi = max(in.color.r, max(in.color.g, in.color.b));
  let lo = min(in.color.r, min(in.color.g, in.color.b));
  let cloth = smoothstep(0.3, 0.5, (hi - lo) / max(hi, 1e-4));
  // Inside the outline, a soot wash: behind a press of pale bone he is a dark figure cut out of
  // it, with a pale edge, and nothing else on the field is drawn that way.
  let lit = saturate(max(edge * 1.5, cloth * 0.14));
  let a = rig.mode.w * max(lit, GHOST_SOOT);
  var o: FragOut;
  o.color = vec4f(mix(vec3f(0.01, 0.008, 0.008), RIG_GHOST, saturate(lit * 2.0)), saturate(a));
  o.emissive = vec4f(0.0);
  return o;
}

@fragment fn fs_rig(in: VSOut, @builtin(front_facing) front: bool) -> FragOut {
  if (rig_cut(in)) { discard; }
  var n = normalize(in.normal);
  if (!front) { n = -n; }
  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  let base = in.color.rgb;
  var metal = rig.surf.y;
  var rough = rig.surf.x;
  var plate = 0.0;
  var grain = 1.0;
  if (rig.mode.x > 0.5) {
    // The Warden: his steel is grey and his cloth is not, so the colour itself says which is
    // plate. Plate is polished; cloth and leather are matt.
    let hi = max(base.r, max(base.g, base.b));
    let lo = min(base.r, min(base.g, base.b));
    plate = 1.0 - smoothstep(0.14, 0.3, (hi - lo) / max(hi, 1e-4));
    metal *= plate;
    rough = mix(0.9, rough, plate);
    // Surface, from the rest position so it sticks to him. Each grain fades out before it gets
    // finer than a pixel, so at the night's distance it never shimmers.
    let lp = in.tangent.xyz;
    let px = max(length(fwidth(lp)), 1e-5);
    // Worn steel: broad dull patches where the polish has gone, and darker tarnish in them.
    let wear = engine_fbm(vec2f(lp.x * 7.0 + lp.z * 4.0, lp.y * 7.0 - lp.z * 3.0), 3);
    let dull = smoothstep(0.45, 0.75, wear);
    // Brushed: fine streaks drawn down the plate.
    let brush = engine_noise(vec2f((lp.x + lp.z * 0.7) * 260.0, lp.y * 9.0));
    let brushK = saturate(1.0 - px * 260.0 * 0.6);
    // Nicks: small bright scratches where the edge of something has caught him.
    let nick = engine_noise(vec2f(lp.x * 38.0 + lp.y * 61.0, lp.z * 38.0 - lp.y * 17.0));
    let nickK = smoothstep(0.8, 0.9, nick) * saturate(1.0 - px * 60.0);
    let steelK = (1.2 - 0.22 * dull) * (1.0 + (brush - 0.5) * 0.5 * brushK) + nickK * 0.5;
    rough = mix(rough, min(1.0, rough + 0.3 * dull + (brush - 0.5) * 0.2 * brushK), plate);
    // Cloth and leather: a woven grain, warp over weft, and a fade toward the worn hem.
    let weave = sin(lp.x * 190.0 + lp.z * 120.0) * sin(lp.y * 190.0);
    let weaveK = saturate(1.0 - px * 190.0 * 0.5);
    let slub = engine_fbm(vec2f(lp.x * 9.0 + lp.z * 6.0, lp.y * 3.0), 2);
    let hemK = 1.0 - 0.3 * (1.0 - smoothstep(0.3, 0.75, lp.y)) * step(lp.z, -0.05);
    let clothK = (1.0 + weave * 0.34 * weaveK) * (0.62 + 0.5 * slub) * hemK;
    grain = mix(clothK, steelK, plate);
  }
  var lit = engine_pbr_layers(
    base * grain, metal, rough, n, v, in.worldPos, 1.0, vec3f(0.0),
    engine_instance_layers(in.flags),
  );
  if (plate > 0.0) {
    // Polished plate mirrors the night: a facet turned to the sky shows the moonlit sky, one
    // turned to the ground shows the dark earth. Each plane of his armour takes its own value,
    // so the edges between them are hard lines. A colour, not light: it never blooms.
    let r = reflect(-v, n);
    let sky = smoothstep(-0.25, 0.75, r.y);
    let mirror = mix(vec3f(0.012, 0.013, 0.018), vec3f(0.5, 0.56, 0.7), sky * sky);
    let fres = pow(1.0 - saturate(dot(n, v)), 4.0);
    let env = mirror * mix(base * 2.2, vec3f(1.0), fres * 0.6) * rig.surf.y * plate * grain;
    lit += engine_fog(env, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos);
  }
  if (rig.mode.x > 0.5 && plate < 1.0) {
    // His red is his alone and it is how he is found, so it holds its hue in any light: a fire's
    // amber brightens his cloak and does not turn it orange, and the cold moon does not grey it
    // to brown. Held hard, so a dark red stays red at night.
    let luma = vec3f(0.2126, 0.7152, 0.0722);
    let held = base * (dot(lit, luma) / max(dot(base, luma), 1e-4));
    // (The grain is already in the lit value, so the held hue keeps it.)
    lit = mix(lit, held, 0.85 * (1.0 - plate));
  }
  // Darker toward the ground: a body's legs sit in the shadow of the crowd, its head in the moon.
  let floorK = rig.mode.y;
  lit *= mix(1.0 - floorK, 1.0, smoothstep(0.0, rig.shape.x * 0.55, in.worldPos.y));
  // The floor under the lit colour: its own colour, faintly, on the side no light reaches.
  lit += engine_fog(base * rig.glow.w, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos);
  // Rim light, in the lit colour and not the bloom target: an edge, never a halo.
  let rim = pow(1.0 - saturate(dot(n, v)), 2.5) * rig.surf.z;
  lit += engine_fog(rig.glow.rgb * rim, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos);
  // A ceiling on the lit colour (hue kept): no specular glitter, and nothing but true glow
  // (eyes, blades, the bell) ever crosses the bloom threshold.
  // It is a shoulder and not a clip: above half the ceiling the colour is eased toward it, so a
  // pale plate under a strong light keeps its shading and does not go to one flat white.
  let cap = rig.shape.w;
  let peak = max(lit.r, max(lit.g, lit.b));
  if (rig.mode.x > 0.5) {
    // The Warden stands in his own strong light: the whole range is rolled off, so his pale
    // plates run from grey to near white across their form.
    lit *= cap * (1.0 - exp(-peak / cap)) / max(peak, 1e-4);
  } else {
    let knee = cap * 0.5;
    if (peak > knee) {
      let span = cap - knee;
      lit *= (knee + span * (1.0 - exp(-(peak - knee) / span))) / peak;
    }
  }
  // Hit flash: the body turns pale ash for a moment. It is a colour, not light, so a crowd
  // struck at once shows as pale bodies and never stacks into a white bloom.
  let charge = in.tangent.w;
  let hit = saturate(in.emissive);
  var glow = vec3f(0.0);
  if (rig.mode.x > 0.5) {
    // The Warden. Hurt: his edge flares pale and he brightens, but his colour holds.
    let fres = pow(1.0 - saturate(dot(n, v)), 1.5);
    lit = lit * (1.0 + 0.3 * hit) + RIG_WARD * fres * hit * 0.55;
    // The ward (untouchable): a pale shell over him, brightest at the edge, slowly breathing.
    let breath = 0.85 + 0.15 * sin(globals.time * 9.0);
    lit = mix(lit, RIG_WARD * 0.8, charge * (0.3 + 0.6 * fres) * breath);
    glow = RIG_WARD * charge * fres * 0.5 * breath;
  } else {
    lit = mix(lit, RIG_FLASH, hit * 0.7);
  }
  let gv = in.local.y;
  var gk = max(gv, 0.0) * (1.0 + rig.mode.z * charge);
  if (gv >= 9.5) { gk = (gv - 10.0) * charge; }
  glow += rig.glow.rgb * gk;
  let da = in.params.z;
  if (da > 0.0) {
    let dv = rig_dissolve_value(in.tangent.xyz);
    let e = 1.0 - smoothstep(da * 1.05, da * 1.05 + rig.edge.w, dv);
    lit = mix(lit, rig.edge.rgb * 0.8, e);
    glow += rig.edge.rgb * e * 0.25;
  }
  let fogged = engine_fog(glow, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos);
  var o: FragOut;
  o.color = vec4f(lit, 1.0);
  o.emissive = vec4f(fogged, 1.0);
  engine_write_aux(&o, vec2f(rig.surf.x, rig.surf.y), engine_velocity(in));
  return o;
}
`;

/** Pack a look and a joint table into the rig uniform block. */
export function packRig(look: RigLook, joints: readonly Joint[]): Float32Array<ArrayBuffer> {
  if (joints.length > MAX_JOINTS) throw new Error(`rig: ${joints.length} joints > ${MAX_JOINTS}`);
  const u = new Float32Array(UNIFORM_FLOATS);
  u.set(look.glow, 0);
  u[3] = look.fill ?? 0;
  u.set(look.edge, 4);
  u[7] = look.edgeWidth ?? 0.08;
  u[8] = look.roughness ?? 0.85;
  u[9] = look.metallic ?? 0;
  u[10] = look.rim ?? 0;
  u[11] = look.flutter ?? 0;
  u[12] = look.height;
  u[13] = look.hem ?? 0;
  u[14] = joints.length;
  u[15] = look.cap ?? 0.6;
  if (look.cloth) u.set(look.cloth, 16);
  u[20] = look.hero ? 1 : 0;
  u[21] = look.ground ?? 0.5;
  u[22] = look.chargeGlow ?? 0;
  u[23] = look.ghost ?? 0;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const o = (HEADER_ROWS + i * JOINT_ROWS) * 4;
    if ((j.parent ?? -1) >= i) throw new Error(`rig: joint ${i} has parent ${j.parent}`);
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
  }
  return u;
}

/** A rig material for one body. */
export function createRigMaterial(
  renderer: Renderer,
  label: string,
  look: RigLook,
  joints: readonly Joint[],
): Material {
  const m = renderer.createMaterial({
    label,
    wgsl: RIG_WGSL,
    vertexEntry: 'vs_rig',
    fragmentEntry: 'fs_rig',
    shadowFragmentEntry: 'fs_rig_shadow',
    uniformBytes: UNIFORM_FLOATS * 4,
    // Opaque: the engine's default is alpha, which writes no depth, so a body would be painted
    // over by whatever is drawn after it (the ground, the body behind it).
    blend: 'opaque',
    aux: true,
  });
  m.setUniforms(packRig(look, joints));
  return m;
}

/**
 * The same body, posed the same way, as a flat pale shape with no depth test: the Warden's
 * second list, so a headstone, a tree or a press of the dead never hides where he is. Blended,
 * no shadow, no bloom. Whoever draws it must draw it before the lit body (a lower `order`), or
 * it washes over him.
 */
export function createGhostMaterial(
  renderer: Renderer,
  label: string,
  look: RigLook,
  joints: readonly Joint[],
  /** The cloth colour the outline leans to (default: the Warden's red). */
  cloth?: Rgb,
): Material {
  const m = renderer.createMaterial({
    label,
    wgsl: cloth ? RIG_WGSL.replace(GHOST_DECL, ghostDecl(cloth)) : RIG_WGSL,
    vertexEntry: 'vs_rig',
    fragmentEntry: 'fs_rig_ghost',
    uniformBytes: UNIFORM_FLOATS * 4,
    blend: 'alpha',
    depthTest: false,
  });
  m.setUniforms(packRig(look, joints));
  return m;
}

/**
 * His outline thickens in a deep press (wave 13): at full press its alpha is `1 + GHOST_PRESS`
 * times its own (at most 1), so behind a wall of 380 dead he is a dark, pale-edged figure and not a ring.
 */
export const GHOST_PRESS = 1.2;
let ghostPress = 0;
/** How deep the press round the hero is, 0..1 (art/index.ts, from the crowd). */
export function setGhostPress(k: number): void {
  ghostPress = Math.min(1, Math.max(0, k));
}

/**
 * Keeps a ghost material's alpha in step with the press: call `update` each frame; it sends one
 * row, and only when the alpha has moved.
 */
export function ghostPresser(look: RigLook, mat: Material): { update(): void } {
  const base = look.ghost ?? 0;
  const row = new Float32Array([look.hero ? 1 : 0, look.ground ?? 0.5, look.chargeGlow ?? 0, base]);
  let sent = base;
  return {
    update() {
      const a = Math.min(1, base * (1 + GHOST_PRESS * ghostPress));
      if (Math.abs(a - sent) < 0.004) return;
      sent = a;
      row[3] = a;
      mat.setUniforms(row, 20 * 4);
    },
  };
}
