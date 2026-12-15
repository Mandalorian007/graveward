/**
 * One shader for every soft shape fx draws on a unit quad: ground pools, rings, beams, the
 * epitaph sigil, flames and wisps, sparkles. The shape is per instance (`params.x`), so each
 * blend mode is one instance list and one draw however many shapes it carries.
 *
 * params: x = shape (SHAPE_*), y = shape knob (edge softness, ring thickness, ...), z = white-hot
 * core amount (0..1), w = a second knob (arc half-angle, wisp phase, 1 = a beam with hard ends,
 * a ring's dash count).
 * The quad's uv (`in.local`) spans the shape; colour is `tint`.
 *
 * The state marks are four different silhouettes, the same four the HUD draws (ui/glyphs.ts
 * `stateMark`): a wisp (Fresh grave), a nail through a ring (Pinned; the nail is a mesh), a flame
 * (Candlelight) and a lozenge with a carved cross (Named). Skill effects use none of them in a
 * state colour.
 */
import type { Material, Renderer } from '@thunderclap-engine/engine/render';

export const SHAPE_DISC = 0;
export const SHAPE_RING = 1;
export const SHAPE_BEAM = 2;
export const SHAPE_SIGIL = 3;
export const SHAPE_FLAME = 4;
export const SHAPE_STAR = 5;
export const SHAPE_ARC = 6;
export const SHAPE_WISP = 7;
/**
 * Enemy warnings (rules `Telegraph`): a filled sector or circle, and a filled lane. No skill of
 * the hero's fills the ground, so a filled shape with a hard rim always means "this will hurt".
 * The fill (knob `k`, 0..1) closes in from the rim to the middle (a lane: from both long edges
 * to its centre line): it lands when the fill meets in the middle. Drawn in the one warning
 * colour (`WARN` in palette.ts), never white-hot, so it is never the hero's pale.
 */
export const SHAPE_SECTOR = 8;
export const SHAPE_LANE = 9;
/**
 * A ground cut closing inward (a ground warning's countdown): a hard-edged band from the rim in
 * to `1 - k`, so at k = 1 the whole circle is cut. Drawn dark (alpha), it reads under a crowd.
 */
export const SHAPE_CUT = 10;
/**
 * The yard sigil (w14): the mark of a shrine and of its gift, and of nothing else. Two whole
 * rings, the outer at r = 0.93 and the inner at 0.62, joined by `w` short spokes (6 if w < 1),
 * like the iron cover of a well. `k` thickens the lines. Never filled, never dashed: it is a
 * place, not a reach (dashed, the hero's) or a blow (filled and hatched, a warning).
 */
export const SHAPE_RUNE = 11;
/**
 * A warning sector (`SHAPE_SECTOR`) on a quad that holds only the sector's own box (wave 14
 * overdraw): from just behind the apex to the rim along +v, and the sector's half width across
 * (`SECTOR_BOX_SIDE`). A 120° cleave on a whole 2r quad shaded 2.3 times the fragments it lit.
 * Same look, same knobs; only for a half-angle under 90° (wider sectors keep `SHAPE_SECTOR`).
 * Place it with `GlowBatch.sector`.
 */
export const SHAPE_SECTOR_BOX = 12;
/**
 * A warning's outline drawn as strips (`ringLine`, `sectorLine` and a charge lane's edges): the
 * same hard-ended beam as `SHAPE_BEAM` (knob `w` must be 1), but marked as the dead's, so what
 * reads the frame for our own clutter (fx/hero.ts) leaves it out, as it does every warning shape.
 */
export const SHAPE_WARN_LINE = 13;
/** The box's margin past the sector (in units of r), so the rim's soft edge is not clipped. */
export const SECTOR_BOX_PAD = 0.05;
/** The box's half width across, in units of r, for a sector of half-angle `half` (< 90°). */
export function sectorBoxSide(half: number): number {
  return Math.min(1, Math.sin(Math.min(half, Math.PI / 2)) + SECTOR_BOX_PAD);
}
/** Strength of a warning's hatching where it has filled; and the bars across its half width. */
export const WARN_HATCH = 0.16;
/** The flat wash of a warning where it has filled, under the hatching: "about to hit" reads. */
export const WARN_FILL = 0.16;
export const HATCH_BARS = 3.0;
/**
 * The hatching is drawn stronger where its bars are small on screen: on a phone, and further yet
 * at the Bell-Eater, where the camera stands back, a warning's bars come 15 CSS px apart against
 * 40 or more on a laptop, and at the laptop's strength they melted into a faint grey. Full
 * strength at `HATCH_WIDE` px between bars and wider; `HATCH_SMALL_BOOST` times it at
 * `HATCH_NARROW` px and closer.
 */
export const HATCH_WIDE = 30;
export const HATCH_NARROW = 14;
export const HATCH_SMALL_BOOST = 1.9;

/** How much stronger a warning's hatching is drawn when its bars are `period` CSS px apart. */
export function hatchBoost(period: number): number {
  const t = Math.min(1, Math.max(0, (period - HATCH_NARROW) / (HATCH_WIDE - HATCH_NARROW)));
  const s = t * t * (3 - 2 * t);
  return HATCH_SMALL_BOOST + (1 - HATCH_SMALL_BOOST) * s;
}
/**
 * The hero's own rings are dashed (SHAPE_RING with `w` dashes); danger never is. A ring of
 * radius `r` metres gets one dash about every 0.6 m of line, an even count, at least 8.
 */
export function ringDashes(r: number): number {
  return Math.max(8, 2 * Math.round((Math.PI * r) / 1.2));
}

/**
 * Whose a ring on the ground is. `mine`: the hero's own (his skills, his graves, a shrine he can
 * take), a broken line. `warn`: the dead's, a whole line, the warning language. Every ring
 * names one; there is no default, so a new ring cannot borrow the hero's dashes by forgetting.
 */
export type RingStyle = 'mine' | 'warn';

/** The dash count a ring of radius `r` m draws with in this style: 0 (whole) for a warning. */
export function ringStyleDashes(style: RingStyle, r: number): number {
  return style === 'mine' ? ringDashes(r) : 0;
}

export const GLOW_WGSL = /* wgsl */ `
// Signed distance to a lozenge, half-width a and half-height b.
fn gw_lozenge(p: vec2f, a: f32, b: f32) -> f32 {
  return (abs(p.x) / a + abs(p.y) / b - 1.0) * (a * b / sqrt(a * a + b * b));
}

/** How strong a warning's hatching is where it has filled (shapes 8 and 9). */
const WARN_HATCH = ${WARN_HATCH.toFixed(3)};

/** Diagonal bars across a warning: 1 on a bar, 0 between. */
fn gw_hatch(p: vec2f) -> f32 {
  return 1.0 - smoothstep(0.16, 0.26, abs(fract((p.x + p.y) * ${HATCH_BARS.toFixed(1)}) - 0.5));
}

@fragment fn fs_main(in: VSOut) -> FragOut {
  let shape0 = u32(in.params.x + 0.5);
  // SHAPE_SECTOR_BOX: the quad holds only the sector's box; map it back to the whole sector's p.
  let box = shape0 == 12u;
  let side = min(1.0, sin(min(in.params.w, 1.5707963)) + ${SECTOR_BOX_PAD.toFixed(3)});
  let p0 = in.local * 2.0 - 1.0;
  let pb = vec2f(p0.x * side, (p0.y + 1.0) * 0.5 * (1.0 + ${SECTOR_BOX_PAD.toFixed(3)}) - ${SECTOR_BOX_PAD.toFixed(3)});
  let p = select(p0, pb, box);
  // CSS px between hatch bars here (measured before any branch: derivatives need uniform flow).
  // The bars run along p.x + p.y; one period is 1 / HATCH_BARS of it.
  let dpr = max(globals.targetSize.x / max(globals.logicalSize.x, 1.0), 0.25);
  let diag = p.x + p.y;
  let perPx = length(vec2f(dpdx(diag), dpdy(diag))) * ${HATCH_BARS.toFixed(1)};
  let period = 1.0 / max(perPx, 1e-5) / dpr;
  let hb = mix(${HATCH_SMALL_BOOST.toFixed(2)}, 1.0, smoothstep(${HATCH_NARROW.toFixed(1)}, ${HATCH_WIDE.toFixed(1)}, period));
  let shape = select(select(shape0, 8u, box), 2u, shape0 == 13u);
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
      // Ring of thickness k, its outer edge at r = 1. No fill: a ring never veils what is in it.
      // params.w > 0: that many dashes round it. A dashed ring is the hero's own (a reach, a
      // flash of his skill); danger is never dashed (D-010, the hero mark in art/hero-mark.ts).
      let d = abs(r - (1.0 - k));
      g = 1.0 - smoothstep(0.0, k, d);
      g = g * g;
      if (in.params.w > 0.5) {
        let f = abs(fract(atan2(p.x, p.y) / 6.2831853 * in.params.w) - 0.5) * 2.0;
        g = g * smoothstep(0.38, 0.5, f);
      }
    }
    case 2u: {
      // Beam along v, soft across u; k sharpens the core. Soft ends, or hard ends (w = 1) so
      // segments laid end to end make one unbroken line.
      let a = abs(p.x);
      let ends = max(1.0 - smoothstep(0.8, 1.0, abs(p.y)), step(0.5, in.params.w));
      g = exp(-a * a * 5.0) * ends * (1.0 - smoothstep(0.85, 1.0, a));
      core = exp(-a * a * (30.0 + 60.0 * k)) * ends;
    }
    case 3u: {
      // Epitaph sigil: a lozenge with a carved cross (the HUD's Named mark), outline, faint
      // fill and a tight halo.
      let d = gw_lozenge(p, 0.7, 0.92);
      let edge = 1.0 - smoothstep(0.05, 0.1, abs(d + 0.1));
      let inside = 1.0 - smoothstep(-0.02, 0.02, d);
      let upright = (1.0 - smoothstep(0.05, 0.09, abs(p.x))) * (1.0 - smoothstep(0.4, 0.46, abs(p.y)));
      let bar = (1.0 - smoothstep(0.05, 0.09, abs(p.y - 0.1)))
        * (1.0 - smoothstep(0.26, 0.32, abs(p.x)));
      let cross = max(upright, bar);
      let halo = exp(-max(d, 0.0) * 14.0) * 0.3;
      g = max(max(edge, cross), halo) + inside * 0.3;
      core = max(edge, cross) * 0.5;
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
    case 7u: {
      // Wisp: a thin thread of spirit winding up from a round bead (v = 0 is the bottom);
      // params.w is its phase, so it wriggles as it rises.
      let t = clamp(p.y * 0.5 + 0.5, 0.0, 1.0);
      let cx = sin(t * 5.5 + in.params.w) * 0.3 * t;
      let w = mix(0.2, 0.07, t);
      let thread = (1.0 - smoothstep(w * 0.4, w, abs(p.x - cx)))
        * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.55, 1.0, t));
      let bead = 1.0 - smoothstep(0.1, 0.26, length(p - vec2f(0.0, -0.7)));
      g = max(thread * 0.85, bead);
      core = bead;
    }
    case 8u: {
      // Warning sector: half-angle params.w about +v (4 or more: a whole circle), true to the
      // edge (the rim is the reach). k = how far the fill has closed in from the rim (0..1).
      let half = in.params.w;
      let whole = step(3.5, half);
      let da = half - abs(atan2(p.x, p.y));
      let inA = max(whole, smoothstep(0.0, 0.02, da));
      let inR = 1.0 - smoothstep(0.985, 1.0, r);
      let rim = 1.0 - smoothstep(0.0, 0.045, abs(r - 0.955));
      let side = (1.0 - smoothstep(0.0, 0.04, r * sin(clamp(da, 0.0, 1.57)))) * (1.0 - whole);
      let front = (1.0 - smoothstep(0.0, 0.05, abs(r - (1.0 - k)))) * step(0.02, k) * (1.0 - smoothstep(0.85, 0.97, k));
      let fill = smoothstep(1.0 - k - 0.02, 1.0 - k, r) * step(0.02, k);
      let line = max(max(rim, side), front * 0.8);
      // Danger fills and is hatched: what has filled is struck through with bars, so it never
      // reads as the hero's own clean, dashed rings.
      let hatch = gw_hatch(p) * step(0.02, k);
      // core below zero: the flat underlay (the whole area, no lines).
      let under = step(in.params.z, -0.5);
      g = inA * inR * mix(max(line, 0.008 + ${WARN_FILL.toFixed(3)} * fill + hatch * hb * (0.04 + WARN_HATCH * fill)), 1.0, under);
      core = inA * inR * line;
    }
    case 9u: {
      // Warning lane: v runs from the attacker to the far end, params.w = width / length so the
      // rim is as wide on every side. k = how far the fill has closed in from both long edges
      // to the centre line. Chevrons point the way the charge will go.
      let v = in.local.y;
      let ax = abs(p.x);
      let e = 0.14;
      let ev = e * in.params.w * 0.5;
      let rim = max(smoothstep(1.0 - e, 1.0 - e * 0.5, ax),
        max(smoothstep(1.0 - ev, 1.0 - ev * 0.5, v), smoothstep(ev, ev * 0.5, v)));
      let front = (1.0 - smoothstep(0.0, e, abs(ax - (1.0 - k)))) * step(0.02, k) * (1.0 - smoothstep(0.85, 0.97, k));
      let fill = smoothstep(1.0 - k - e * 0.5, 1.0 - k, ax) * step(0.02, k);
      let ch = abs(fract(v / max(in.params.w, 0.01) * 0.5 + ax * 0.5) - 0.5);
      let chevron = (1.0 - smoothstep(0.06, 0.1, ch)) * step(0.02, k);
      let line = max(rim, front * 0.8);
      let under = step(in.params.z, -0.5);
      g = mix(max(line, 0.008 + ${WARN_FILL.toFixed(3)} * fill + chevron * hb * (0.04 + WARN_HATCH * fill)), 1.0, under);
      core = line;
    }
    case 10u: {
      // Ground cut: solid from the rim (r = 1) in to 1 - k, hard edges both sides.
      let inner = smoothstep(1.0 - k - 0.03, 1.0 - k, r);
      g = inner * (1.0 - smoothstep(0.985, 1.0, r));
    }
    case 11u: {
      // Yard sigil: two whole rings and the spokes between them (SHAPE_RUNE).
      let lw = 0.035 + 0.04 * k;
      let outer = 1.0 - smoothstep(0.0, lw, abs(r - 0.93));
      let inner = 1.0 - smoothstep(0.0, lw * 0.8, abs(r - 0.62));
      let n = select(6.0, in.params.w, in.params.w >= 1.0);
      let f = abs(fract(atan2(p.x, p.y) / 6.2831853 * n) - 0.5) * 2.0;
      let spoke = smoothstep(0.86, 0.94, f) * smoothstep(0.6, 0.64, r) * (1.0 - smoothstep(0.91, 0.95, r));
      g = max(max(outer, inner * 0.8), spoke * 0.9);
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
  o.emissive = vec4f(rgb * in.emissive * 0.2, a);
  return o;
}
`;

export interface GlowMaterials {
  /** Additive, depth-tested: pools, rings, flames, beams, sparks. */
  add: Material;
  /** Additive, drawn over everything: the Named sigil and the chain arc, seen through the crowd. */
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
