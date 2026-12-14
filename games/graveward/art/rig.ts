/**
 * The rig material: one shader for every body in the night (the Warden and the five dead).
 *
 * A body is one merged mesh. Each vertex names its joint in `uv.x` and its glow in `uv.y`.
 * Joints are a small table in the material's uniform block (pivot, parent, swing amounts),
 * so the vertex shader poses the body from four numbers per instance:
 *
 * - `params.x` walk phase (radians), `params.y` gait 0..1 (idle to full stride),
 * - `params.z` dissolve 0..1 (death), `params.w` reach 0..1 (rising, attacking),
 * - `uv.x` (the instance uvRect) a per-instance seed, `emissive` the hit flash.
 *
 * So the whole crowd of one kind is one `InstanceList` and one draw, posed on the GPU, with no
 * per-frame allocation and no skinning palette. The fragment does the dissolve (with an ash
 * edge), the glow (eyes, blades, the bell), a rim light and the hit flash, then shades through
 * the engine's PBR and fog like the standard material. Only the glow reaches the bloom target.
 */
import { type Material, type Renderer, WGSL_PBR } from '@thunderclap-engine/engine/render';
import { GLOW, type Rgb } from './palette';

/** Most joints one body may have. */
export const MAX_JOINTS = 12;
/** vec4 rows before the joint table in the uniform block. */
const HEADER_ROWS = 4;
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
}

const RIG_WGSL = /* wgsl */ `
${WGSL_PBR}

struct RigJoint {
  a: vec4f, // pivot xyz, parent
  b: vec4f, // swing, phase, reach, base
  c: vec4f, // roll, rollBase, idle, freq
};
struct Rig {
  glow: vec4f,  // rgb, unused
  edge: vec4f,  // rgb, width
  surf: vec4f,  // roughness, metallic, rim, flutter
  shape: vec4f, // height, hem, joint count, lit colour ceiling
  joints: array<RigJoint, ${MAX_JOINTS}>,
};
@group(1) @binding(0) var<uniform> rig: Rig;
const RIG_FLASH = vec3f(${GLOW.flash.map((c) => c.toFixed(4)).join(', ')});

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
  let t = globals.time;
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
  var j = i32(v.uv.x + 0.5);
  for (var k = 0; k < 4; k++) {
    if (j < 0 || j >= ${MAX_JOINTS}) { break; }
    let J = rig.joints[j];
    let s = sin(walk * J.c.w + J.b.y);
    let ax = J.b.w + J.b.x * s * gait + J.c.z * sin(t * 1.7 + J.b.y + seed * 6.28) * (1.0 - gait)
      + J.b.z * reach;
    let az = J.c.y + J.c.x * s * gait;
    p = rig_rotate(p - J.a.xyz, ax, az) + J.a.xyz;
    n = rig_rotate(n, ax, az);
    j = i32(J.a.w);
  }
  w.pos = p;
  w.normal = n;
  var o = engine_vertex(w);
  // The rest position drives the dissolve noise, so the pattern sticks to the body.
  o.tangent = vec4f(v.pos, 0.0);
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

@fragment fn fs_rig(in: VSOut, @builtin(front_facing) front: bool) -> FragOut {
  if (rig_cut(in)) { discard; }
  var n = normalize(in.normal);
  if (!front) { n = -n; }
  let v = normalize(camera.camera_pos.xyz - in.worldPos);
  let base = in.color.rgb;
  var lit = engine_pbr_layers(
    base, rig.surf.y, rig.surf.x, n, v, in.worldPos, 1.0, vec3f(0.0),
    engine_instance_layers(in.flags),
  );
  // Rim light, in the lit colour and not the bloom target: an edge, never a halo.
  let rim = pow(1.0 - saturate(dot(n, v)), 2.5) * rig.surf.z;
  lit += engine_fog(rig.glow.rgb * rim, in.worldPos) - engine_fog(vec3f(0.0), in.worldPos);
  // A ceiling on the lit colour (hue kept): no specular glitter, and nothing but true glow
  // (eyes, blades, the bell) ever crosses the bloom threshold.
  let cap = rig.shape.w;
  let peak = max(lit.r, max(lit.g, lit.b));
  if (peak > cap) { lit *= cap / peak; }
  // Hit flash: the body turns pale ash for a moment. It is a colour, not light, so a crowd
  // struck at once shows as pale bodies and never stacks into a white bloom.
  lit = mix(lit, RIG_FLASH, saturate(in.emissive) * 0.7);
  var glow = rig.glow.rgb * in.local.y;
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
