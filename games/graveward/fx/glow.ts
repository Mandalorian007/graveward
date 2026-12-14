/**
 * One shader for every soft shape fx draws on a unit quad: ground pools, rings, beams, the
 * epitaph sigil, flames and wisps, sparkles. The shape is per instance (`params.x`), so each
 * blend mode is one instance list and one draw however many shapes it carries.
 *
 * params: x = shape (SHAPE_*), y = shape knob (edge softness, ring thickness, ...), z = white-hot
 * core amount (0..1). The quad's uv (`in.local`) spans the shape; colour is `tint`.
 */
import type { Material, Renderer } from '@thunderclap-engine/engine/render';

export const SHAPE_DISC = 0;
export const SHAPE_RING = 1;
export const SHAPE_BEAM = 2;
export const SHAPE_SIGIL = 3;
export const SHAPE_FLAME = 4;
export const SHAPE_STAR = 5;
export const SHAPE_ARC = 6;

export const GLOW_WGSL = /* wgsl */ `
fn gw_tablet(p: vec2f) -> f32 {
  let box = max(abs(p.x) - 0.6, abs(p.y + 0.33) - 0.6);
  let top = length(p - vec2f(0.0, 0.27)) - 0.6;
  return min(box, top);
}

@fragment fn fs_main(in: VSOut) -> FragOut {
  let p = in.local * 2.0 - 1.0;
  let shape = u32(in.params.x + 0.5);
  let k = in.params.y;
  let r = length(p);
  var g = 0.0;
  var core = 0.0;
  switch shape {
    case 0u: {
      // Soft disc: k is the soft edge width (0..1); brighter toward the middle.
      g = (1.0 - smoothstep(1.0 - max(k, 0.02), 1.0, r)) * (0.6 + 0.4 * (1.0 - r));
    }
    case 1u: {
      // Ring of thickness k, its outer edge at r = 1, a faint fill inside.
      let d = abs(r - (1.0 - k));
      g = 1.0 - smoothstep(0.0, k, d);
      g = g * g + 0.08 * (1.0 - smoothstep(0.9, 1.0, r));
    }
    case 2u: {
      // Beam along v, soft across u, soft ends; k sharpens the core.
      let a = abs(p.x);
      g = exp(-a * a * 5.0) * (1.0 - smoothstep(0.8, 1.0, abs(p.y)));
      core = exp(-a * a * (30.0 + 60.0 * k)) * (1.0 - smoothstep(0.7, 1.0, abs(p.y)));
    }
    case 3u: {
      // Epitaph sigil: an arched tablet outline, carved lines, a faint fill and halo.
      let q = vec2f(p.x, p.y) * 1.08;
      let d = gw_tablet(q);
      let edge = 1.0 - smoothstep(0.035, 0.085, abs(d + 0.06));
      var lines = 0.0;
      for (var i = 0; i < 3; i = i + 1) {
        let ly = 0.18 - f32(i) * 0.28;
        let w = select(0.34, 0.22, i == 2);
        lines = max(lines, (1.0 - smoothstep(0.035, 0.075, abs(q.y - ly)))
          * (1.0 - smoothstep(w - 0.04, w, abs(q.x))));
      }
      let inside = 1.0 - smoothstep(-0.02, 0.02, d);
      let halo = exp(-max(d, 0.0) * 9.0) * 0.45;
      g = max(max(edge, lines * inside), halo) + inside * 0.22;
      core = max(edge, lines * inside) * 0.5;
    }
    case 4u: {
      // Flame or wisp: a teardrop, round at the bottom (v = 0), a tip at the top.
      let c = -0.45;
      var d = 0.0;
      var tt = 0.0;
      if (p.y < c) {
        d = length(vec2f(p.x, (p.y - c) * 1.1)) / 0.55;
      } else {
        tt = (p.y - c) / (1.0 - c);
        let w = 0.55 * (1.0 - tt * tt * 0.2) * (1.0 - tt);
        d = abs(p.x) / max(w, 0.0005);
      }
      g = (1.0 - smoothstep(0.45, 1.0, d)) * (1.0 - smoothstep(0.75, 1.0, tt));
      core = (1.0 - smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(0.2, 0.7, tt));
    }
    case 5u: {
      // Star sparkle: two crossed streaks and a round heart.
      let ax = abs(p.x);
      let ay = abs(p.y);
      g = exp(-ax * 16.0) * exp(-ay * 2.6) + exp(-ay * 16.0) * exp(-ax * 2.6) + exp(-r * r * 10.0);
      g = g * (1.0 - smoothstep(0.75, 1.0, r));
      core = exp(-r * r * 30.0);
    }
    case 6u: {
      // Arc sweep: a ring band (outer r = 1, thickness k) inside the angle range params.w
      // (half-angle about +v), brightest at the leading edge (+u side).
      let d = abs(r - (1.0 - k));
      let band = 1.0 - smoothstep(0.0, k, d);
      let ang = atan2(p.x, p.y);
      let half = in.params.w;
      let inArc = 1.0 - smoothstep(half - 0.12, half, abs(ang));
      let lead = clamp((ang + half) / max(2.0 * half, 0.001), 0.0, 1.0);
      g = band * inArc * (0.25 + 0.75 * lead * lead);
      core = g * lead;
    }
    default: {
      g = exp(-r * r * 3.0) * (1.0 - smoothstep(0.7, 1.0, r));
    }
  }
  let a = clamp(g, 0.0, 1.0) * in.color.a;
  let hot = clamp(core * in.params.z, 0.0, 1.0);
  let rgb = mix(in.color.rgb, vec3f(1.0, 0.97, 0.94) * max(1.0, max(in.color.r, max(in.color.g, in.color.b))), hot);
  var o: FragOut;
  o.color = vec4f(rgb, a);
  // One gain for the whole lane's bloom: the per-instance emissive values are relative.
  o.emissive = vec4f(rgb * in.emissive * 0.3, a);
  return o;
}
`;

export interface GlowMaterials {
  /** Additive, depth-tested: pools, rings, flames, beams, sparks. */
  add: Material;
  /** Additive, drawn over everything: the Named sigil, seen through the crowd. */
  top: Material;
  /** Alpha-blended: dark pits (open graves, trenches) and soot. */
  dark: Material;
}

export function createGlowMaterials(renderer: Renderer): GlowMaterials {
  return {
    add: renderer.createMaterial({ label: 'fx-glow', wgsl: GLOW_WGSL, blend: 'additive' }),
    top: renderer.createMaterial({
      label: 'fx-glow-top',
      wgsl: GLOW_WGSL,
      blend: 'additive',
      depthTest: false,
    }),
    dark: renderer.createMaterial({ label: 'fx-dark', wgsl: GLOW_WGSL, blend: 'alpha' }),
  };
}
