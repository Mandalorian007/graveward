/**
 * The wave-4 vows' actors: Unmarked Grave's pit and Deathwatch's beetle swarm. Both are drawn in
 * the graveyard's materials (turned earth, soot, old bone; signature.ts): neither is a state, so
 * neither takes a state hue. Both rings are the hero's own, so both are dashed (D-019).
 *
 * Pit ('pit'): t runs 0..1 over its life. Before `RIM` it is a warning: a thin bone rim that
 * tightens and brightens where the ground will give. After, a soot mouth the size of the rules'
 * radius, with ash arcs wheeling inward (the pull) and dust rising.
 *
 * Swarm ('swarm'): a knot of black beetles scuttling round a centre. t is the clock's phase (0 at
 * a bite) and scale how weak the hunted elite is: each bite flashes a bone-white ring, and the
 * ring grows larger and brighter the closer the elite is to death. That pulse is the tick you
 * hear.
 */
import type { SkillActor } from '../rules/types';
import type { GlowBatch, ViewBasis } from './batch';
import { ringDashes, SHAPE_ARC, SHAPE_BEAM, SHAPE_DISC, SHAPE_RING, SHAPE_STAR } from './glow';
import { TINT } from './palette';

const TAU = Math.PI * 2;
/** Share of the pit's life spent as the warning rim (PIT.rim / (PIT.rim + PIT.open)). */
const RIM = 0.8 / 3;
const BEETLES = 9;

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
const hash01 = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface VowFx {
  pit(a: SkillActor, time: number, dt: number): void;
  swarm(a: SkillActor, time: number): void;
}

export function createVowFx(o: {
  glow: GlowBatch;
  dark: GlowBatch;
  basis: ViewBasis;
  /** Dust rising from (x, y, z) at `perSecond` over the frame's `dt`. */
  dust: (x: number, y: number, z: number, perSecond: number, dt: number) => void;
}): VowFx {
  const { glow, dark } = o;
  return {
    pit(a, time, dt) {
      const r = a.scale > 0 ? a.scale : 3;
      const t = clamp01(a.t);
      if (t < RIM) {
        // The warning: the rim draws in from wide to the pit's edge and brightens.
        const k = t / RIM;
        const rr = r * (1.35 - 0.35 * k);
        glow.rgb(TINT.earth, 2.2, 0.3 + 0.5 * k, 0.3).shape(SHAPE_RING, 0.05, 0, ringDashes(rr));
        glow.ground(a.x, 0.05, a.z, rr, rr, 0);
        dark.color(0.01, 0.008, 0.008, 0.45 * k, 0).shape(SHAPE_DISC, 0.6);
        dark.ground(a.x, 0.02, a.z, r * 0.8 * k, r * 0.8 * k, 0);
        return;
      }
      // Open: it gapes fast, holds, then closes in the last fifth of its life.
      const k = (t - RIM) / (1 - RIM);
      const open = clamp01(k * 6) * clamp01((1 - k) * 5);
      const mouth = r * (0.35 + 0.65 * open);
      dark.color(0.006, 0.005, 0.005, 0.95, 0).shape(SHAPE_DISC, 0.35);
      dark.ground(a.x, 0.02, a.z, mouth, mouth, 0);
      glow.rgb(TINT.earth, 2, 0.6 * open, 0.25).shape(SHAPE_RING, 0.04, 0, ringDashes(r));
      glow.ground(a.x, 0.045, a.z, r, r, 0);
      // Ash arcs wheeling inward: the pull.
      for (let k2 = 0; k2 < 3; k2++) {
        const ph = (time * 0.9 + k2 / 3) % 1;
        const rr = r * (1 - ph) + 0.2;
        const half = 0.5 + 0.4 * ph;
        glow.rgb(TINT.earth, 2, 0.6 * open * (1 - ph * 0.6), 0.2).shape(SHAPE_ARC, 0.12, 0, half);
        glow.ground(a.x, 0.05, a.z, rr, rr, -time * 2.4 + k2 * 2.1);
      }
      o.dust(a.x, 0.2, a.z, 24 * open, dt);
    },
    swarm(a, time) {
      const weak = clamp01(a.scale);
      const ph = clamp01(a.t);
      const b = o.basis;
      // The beetles: small black backs scuttling round the knot, with a pale glint each.
      const spread = 0.55 + 0.25 * Math.sin(time * 3 + a.id);
      for (let k = 0; k < BEETLES; k++) {
        const h = hash01(a.id * 31 + k);
        const ang = h * TAU + time * (1.6 + h * 2) * (k % 2 ? 1 : -1);
        const rr = spread * (0.35 + 0.65 * hash01(k * 7 + 3));
        const x = a.x + Math.sin(ang) * rr;
        const z = a.z + Math.cos(ang) * rr;
        dark.color(0.02, 0.015, 0.012, 0.95, 0).shape(SHAPE_DISC, 0.35);
        dark.ground(x, 0.08, z, 0.26, 0.36, ang + Math.PI / 2);
        glow.rgb(TINT.bone, 1.6, 0.6, 0.3).shape(SHAPE_STAR, 0, 0);
        glow.bill(b, x, 0.16, z, 0.16, 0.16);
      }
      // w14b: the swarm sits on a watch face, so it is found and named at a glance. A dark dial
      // under the knot, twelve bone hour marks round it, and one hand sweeping a full turn
      // between bites: the death-watch beetle's tick, made a clock.
      dark.color(0, 0, 0, 0.55, 0).shape(SHAPE_DISC, 0.7);
      dark.ground(a.x, 0.03, a.z, 1.55, 1.55, 0);
      glow.rgb(TINT.bone, 1.6, 0.6, 0.25).shape(SHAPE_RING, 0.12, 0, 12);
      glow.ground(a.x, 0.05, a.z, 1.35, 1.35, 0);
      const hand = ph * TAU;
      glow.rgb(TINT.bone, 1.8, 0.75, 0.3).shape(SHAPE_BEAM, 0, 0);
      glow.strip(a.x, a.z, a.x + Math.sin(hand) * 1.2, a.z + Math.cos(hand) * 1.2, 0.06, 0.05);
      // The tick: a ring of old bone at each bite, larger and hotter as the elite weakens.
      const flash = (1 - ph) ** 3;
      const rr = 0.6 + 0.5 * ph + 0.9 * weak;
      glow
        .rgb(TINT.bone, 1.4 + 1.6 * weak, (0.25 + 0.6 * weak) * flash, 0.6 + 1.2 * weak)
        .shape(SHAPE_RING, 0.08, 0, ringDashes(rr));
      glow.ground(a.x, 0.07, a.z, rr, rr, 0);
      glow.rgb(TINT.bone, 1.8 + 2 * weak, 0.8 * flash, 1 + weak).shape(SHAPE_STAR, 0, 0.2);
      glow.bill(b, a.x, 0.5, a.z, 0.4 + 0.5 * weak, 0.4 + 0.5 * weak, time);
    },
  };
}
