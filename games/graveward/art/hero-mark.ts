/**
 * The hero's own marks on the ground: the one shape that means "you", and the dashed line that
 * means "your reach". Every class draws both, the same way.
 *
 * The shape language (D-010 keeps hues for the states; problem 5 of the wave-8 critic pass):
 *
 * - **Yours** is broken and steady. The hero mark is four bracket arcs round the feet with a
 *   pointer at the facing, a pale moon-silver line on a soot band, drawn over the crowd (no
 *   depth test) so a press of the dead never hides where you stand. A class's reach ring (the
 *   lantern's, the Gravekeeper's) is a faint dashed line. Neither ever fills, and neither beats.
 * - **Danger** is whole and filling: a warning is an area on soot, hatched, with a hot rim that
 *   beats faster as it comes (fx/glow.ts, shapes 8 and 9).
 *
 * The mark is drawn at the hero's ghost order, after the world and the crowd and before the lit
 * body (warden.ts), so the body stands on it and its own feet are never covered.
 *
 * `markAlpha` and `dashAlpha` are the shaders' shapes on the CPU, for the tests.
 */
import { plane } from '@thunderclap-engine/engine/geom';
import type { Frame, Renderer } from '@thunderclap-engine/engine/render';
import { trs } from './geo';
import { GLOW } from './palette';

/** Metres across the mark's quad; its line sits at `MARK_LINE` of the half width (about 1 m). */
export const MARK_SIZE = 2.7;
export const MARK_LINE = 0.74;
const MARK_Y = 0.06;
/** Half the angle each bracket arc spans (rad); the gaps sit front, back and to the sides. */
const ARC_HALF = 0.56;
/** Alpha of the soot band under the line, and of the line itself. */
export const MARK_SOOT = 0.55;
export const MARK_LIT = 0.95;

const TAU = Math.PI * 2;

/**
 * The mark: four bracket arcs (centred on the diagonals) and a pointer at the front (+v), pale
 * on a dark band. `params.x` is its strength (0 = gone). Alpha-blended: it adds no light to the
 * ground round the feet, it only draws a line there.
 */
export const HERO_MARK_WGSL = /* wgsl */ `
@fragment fn fs_main(in: VSOut) -> FragOut {
  let p = in.local * 2.0 - 1.0;
  let r = length(p);
  let ang = atan2(p.x, p.y);
  // Distance (rad) from the middle of the nearest diagonal.
  let q = abs(fract((ang - 0.7853982) / 1.5707963 + 0.5) - 0.5) * 1.5707963;
  let arc = 1.0 - smoothstep(${ARC_HALF.toFixed(3)} - 0.04, ${ARC_HALF.toFixed(3)}, q);
  let line = (1.0 - smoothstep(0.03, 0.05, abs(r - ${MARK_LINE.toFixed(3)}))) * arc;
  // The pointer: a small solid triangle just outside the ring, apex out, at the facing.
  let ty = (p.y - 0.8) / 0.17;
  let tri = (1.0 - smoothstep(-0.02, 0.02, abs(p.x) - 0.16 * (1.0 - ty))) * step(0.0, ty) * step(ty, 1.0);
  let lit = max(line, tri);
  let band = (1.0 - smoothstep(0.085, 0.125, abs(r - ${MARK_LINE.toFixed(3)}))) * arc;
  let soot = max(band, (1.0 - smoothstep(-0.05, 0.03, abs(p.x) - 0.24 * (1.0 - (p.y - 0.74) / 0.26))) * step(0.74, p.y));
  let a = max(lit * ${MARK_LIT.toFixed(3)}, soot * ${MARK_SOOT.toFixed(3)}) * in.params.x;
  var o: FragOut;
  o.color = vec4f(mix(vec3f(0.004, 0.003, 0.003), in.color.rgb, lit), a);
  o.emissive = vec4f(0.0);
  return o;
}
`;

function ss(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The mark's lit line at uv (0..1), as the shader draws it (before strength). */
export function markAlpha(u: number, v: number): { lit: number; soot: number } {
  const px = u * 2 - 1;
  const py = v * 2 - 1;
  const r = Math.hypot(px, py);
  const ang = Math.atan2(px, py);
  const f = (ang - Math.PI / 4) / (Math.PI / 2) + 0.5;
  const q = Math.abs(f - Math.floor(f) - 0.5) * (Math.PI / 2);
  const arc = 1 - ss(ARC_HALF - 0.04, ARC_HALF, q);
  const line = (1 - ss(0.03, 0.05, Math.abs(r - MARK_LINE))) * arc;
  const ty = (py - 0.8) / 0.17;
  const tri =
    (1 - ss(-0.02, 0.02, Math.abs(px) - 0.16 * (1 - ty))) * (ty >= 0 ? 1 : 0) * (ty <= 1 ? 1 : 0);
  const lit = Math.max(line, tri);
  const band = (1 - ss(0.085, 0.125, Math.abs(r - MARK_LINE))) * arc;
  const head =
    (1 - ss(-0.05, 0.03, Math.abs(px) - 0.24 * (1 - (py - 0.74) / 0.26))) * (py >= 0.74 ? 1 : 0);
  return { lit, soot: Math.max(band, head) };
}

/**
 * A faint dashed ring on the ground: a class's reach. `params.x` is the line's half width (in
 * the quad's unit), `.y` its strength, `.z` the number of dashes round it (0 = whole). The line
 * sits at 0.86 of the quad's half width.
 */
export const REACH_RING_WGSL = /* wgsl */ `
@fragment fn fs_main(in: VSOut) -> FragOut {
  let p = in.local * 2.0 - 1.0;
  let r = length(p);
  let ring = (1.0 - smoothstep(0.0, in.params.x, abs(r - 0.86))) * in.params.y;
  let f = abs(fract(atan2(p.x, p.y) / ${TAU.toFixed(7)} * in.params.z) - 0.5) * 2.0;
  let dash = select(1.0, smoothstep(0.38, 0.5, f), in.params.z > 0.5);
  let a = ring * dash * (1.0 - smoothstep(0.92, 1.0, r));
  var o: FragOut;
  o.color = vec4f(in.color.rgb, a);
  o.emissive = vec4f(0.0);
  return o;
}
`;

/** The dash at angle `ang` (rad) of a ring of `n` dashes: 1 on a dash, 0 in a gap. */
export function dashAlpha(ang: number, n: number): number {
  if (n <= 0.5) return 1;
  const t = (ang / TAU) * n;
  const f = Math.abs(t - Math.floor(t) - 0.5) * 2;
  return ss(0.38, 0.5, f);
}

/** How many dashes a reach ring of radius `r` (m) has: one about every 0.7 m, an even count. */
export function reachDashes(r: number): number {
  return Math.max(8, 2 * Math.round((TAU * r) / 1.4));
}

export interface HeroMark {
  /** Draw the mark under a hero at (x, z) facing `yaw`, at `strength` (0..1). */
  draw(frame: Frame, x: number, z: number, yaw: number, strength: number): void;
  dispose(): void;
}

export function createHeroMark(renderer: Renderer, label: string, order: number): HeroMark {
  const mesh = renderer.createMesh({ ...plane({ size: 1 }), label: `${label}-mark` });
  const mat = renderer.createMaterial({
    label: `${label}-mark`,
    wgsl: HERO_MARK_WGSL,
    blend: 'alpha',
    depthTest: false,
  });
  const list = renderer.createInstanceList(mesh, mat, 1);
  list.castShadow = false;
  list.order = order;
  const m = new Float32Array(12);
  const params = new Float32Array([1, 0, 0, 0]);
  const inst = {
    tint: new Float32Array([...GLOW.sword, 1]) as ArrayLike<number>,
    params: params as ArrayLike<number>,
  };
  return {
    draw(frame, x, z, yaw, strength) {
      if (strength <= 0.01) return;
      params[0] = strength;
      trs(x, MARK_Y, z, 0, yaw, 0, MARK_SIZE, 1, MARK_SIZE, m);
      list.set(0, m, inst);
      frame.list(list);
    },
    dispose() {
      list.destroy();
      mesh.destroy();
      mat.destroy();
    },
  };
}
