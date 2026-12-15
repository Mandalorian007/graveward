/**
 * Nothing fx draws may hide the Warden. Real bot nights, the game camera, and a probe that casts
 * a grid of rays through a box round him and evaluates every glow quad they cross (hero.ts): the
 * share of the box washed out or blacked out must stay small on every frame, late at night and
 * through the Bell-Eater's rise, on every seed from 1 to 8 (seeds 5-8 in hero-late.test.ts, so
 * the two files run side by side). `FX_LOG=1` prints the numbers.
 */
import { WARDEN_HEIGHT } from '@game/art';
import { describe, expect, it } from 'vitest';
import { createBasis } from './batch';
import { SHAPE_BEAM, SHAPE_DISC, SHAPE_RING, SHAPE_SIGIL, SHAPE_STAR } from './glow';
import { HERO_HALF_H, HeroGuard, HeroProbe, shapeAlpha } from './hero';
import {
  AROUND_MEAN,
  CAM_DIST,
  CAM_PITCH,
  heroNights,
  LIGHT_MAX,
  logSeen,
  night,
  WINDOWS,
} from './hero-night';

const nights = heroNights('seeds 1-4', [1, 2, 3, 4]);

describe('nothing hides the Warden: the test would catch it', () => {
  // With the rule off (no cut, no warning drawn under him) the same nights break each catch below
  // by a stated margin. Two cases share the proof: a crowd closing on him for the light and the
  // ground, and the busiest bot night (seed 1) for the count of covered frames.
  // The worst single frame (0.13 to 0.44 off) moves with the skills in play, so the catch rests on
  // what does not: the light, the ground and the count of bad frames.
  // w13 spawn fronts put fewer of the dead round a kiting bot, so no bot night still has the crowd
  // this catch needs (seed 3, the old pick: light 2.73 against 2.8; no seed reached 0.95 x
  // AROUND_MEAN). So the light and ground catch now builds the crowd: seed 1 with the Warden
  // holding his ground inside both windows (`still`), and the dead closing on him. Rule on and
  // rule off play that same night, so each catch compares like with like. Measured on w14-int
  // (fronts + w14 skill looks), rule off / rule on, seeds 1-6 still: seed 1 is the one that clears
  // every catch in both windows (seed 3's Bell-Eater ground is 0.139 against 1.3 x 0.109).
  it('with the rule off, a crowd round him bleaches him past the bound (seed 1, standing)', () => {
    const off = night(1, WINDOWS, false, 'warden', true, true).seen;
    const on = night(1, WINDOWS, true, 'warden', true, true).seen;
    for (let i = 0; i < WINDOWS.length; i++) {
      logSeen(`seed 1 ${WINDOWS[i]![0]}, standing, rule off`, off[i]!);
      logSeen(`seed 1 ${WINDOWS[i]![0]}, standing, rule on`, on[i]!);
    }
    // (The probe itself is shown to see a covering quad in 'the probe sees a disc over him'.)
    for (let i = 0; i < WINDOWS.length; i++) {
      // Margins measured on w14-int, late / Bell-Eater: light 4.63 / 4.86 against 2.8; mean
      // 0.110 / 0.068 against 0.0040 / 0.0020; worst frame 0.58 / 0.53 against 0.09 / 0.07;
      // ground 0.137 / 0.132 against 0.110 / 0.125 (1.3 x 0.085 / 0.096).
      expect(off[i]!.light).toBeGreaterThan(2 * LIGHT_MAX);
      expect(off[i]!.mean).toBeGreaterThan(2 * on[i]!.mean);
      expect(off[i]!.max).toBeGreaterThan(on[i]!.max);
      // No pool and no hush: the ground round his feet is louder than with the rule on.
      expect(off[i]!.aroundMean).toBeGreaterThan(1.3 * on[i]!.aroundMean);
    }
    // ... and past the bound itself in the busiest window (0.137 against 0.12), where the bot
    // nights' old catch only came within 5% of it.
    expect(Math.max(...off.map((s) => s.aroundMean))).toBeGreaterThan(AROUND_MEAN);
  }, 240_000);

  it('with the rule off, the busiest night covers a tenth of him on dozens of frames (seed 1)', () => {
    const off = night(1, WINDOWS, false).seen;
    const on = nights.get(1) ?? night(1, WINDOWS, true).seen;
    for (let i = 0; i < WINDOWS.length; i++) logSeen(`seed 1 ${WINDOWS[i]![0]}, rule off`, off[i]!);
    for (let i = 0; i < WINDOWS.length; i++) {
      // Measured on w12: 174 / 105 frames against a bound of 26 / 10 (6.7x and 10x).
      expect(off[i]!.over).toBeGreaterThan(4 * on[i]!.over + 10);
      expect(off[i]!.mean).toBeGreaterThan(2 * on[i]!.mean);
      expect(off[i]!.max).toBeGreaterThan(on[i]!.max);
    }
  }, 120_000);
});

describe('the hero guard', () => {
  const basis = createBasis();
  // The game camera looking at the origin.
  const flat = CAM_DIST * Math.cos(CAM_PITCH);
  const cam = {
    rx: Math.SQRT1_2,
    ry: 0,
    rz: Math.SQRT1_2,
    ux: Math.sin(CAM_PITCH) * Math.SQRT1_2,
    uy: Math.cos(CAM_PITCH),
    uz: -Math.sin(CAM_PITCH) * Math.SQRT1_2,
    bx: -Math.cos(CAM_PITCH) * Math.SQRT1_2,
    by: Math.sin(CAM_PITCH),
    bz: Math.cos(CAM_PITCH) * Math.SQRT1_2,
    ex: -flat * Math.SQRT1_2,
    ey: CAM_DIST * Math.sin(CAM_PITCH),
    ez: flat * Math.SQRT1_2,
    px: 1,
    py: 1,
  };
  Object.assign(basis, cam);
  const guard = new HeroGuard(basis);
  guard.set(0, 0, WARDEN_HEIGHT);
  /** A camera-facing quad `w` by `h` centred at (x, y, z). */
  const bill = (x: number, y: number, z: number, w: number, h: number) =>
    new Float32Array([
      cam.rx * w,
      cam.bx,
      cam.ux * h,
      x,
      cam.ry * w,
      cam.by,
      cam.uy * h,
      y,
      cam.rz * w,
      cam.bz,
      cam.uz * h,
      z,
    ]);
  const prm = (shape: number, k: number) => new Float32Array([shape, k, 0, 0]);

  it('cuts a cloud or a star drawn across him, and leaves one beside him alone', () => {
    const y = WARDEN_HEIGHT * 0.5;
    expect(guard.keep(bill(0, y, 0, 2.4, 2.4), prm(SHAPE_DISC, 0.9), true)).toBeLessThan(0.2);
    expect(guard.keep(bill(0, y, 0, 2.4, 2.4), prm(SHAPE_STAR, 0), true)).toBeLessThan(0.5);
    expect(guard.keep(bill(6, y, -6, 2.4, 2.4), prm(SHAPE_DISC, 0.9), true)).toBe(1);
  });

  it('cuts a short bright link or a sigil lying over him, though each is small next to him', () => {
    const y = WARDEN_HEIGHT * 0.5;
    // A link of a chain crossing his chest, and a sigil hovering between him and the camera.
    expect(guard.keep(bill(0.1, y, 0.1, 0.3, 0.75), prm(SHAPE_BEAM, 0.5), true)).toBeLessThan(0.4);
    const near = bill(cam.bx * 4, y + 1 + cam.by * 4, cam.bz * 4, 1.1, 1.4);
    expect(guard.keep(near, prm(SHAPE_SIGIL, 0), true)).toBeLessThan(0.4);
    // The same link a step to his side is left alone.
    expect(guard.keep(bill(1.6, y, -1.6, 0.3, 0.75), prm(SHAPE_BEAM, 0.5), true)).toBe(1);
  });

  it('sends a warning on the ground that reaches him under him, and leaves a far one on top', () => {
    const ring = new Float32Array([3, 0, 0, 0, 0, 1, 0, 0.09, 0, 0, 3, 0]);
    expect(guard.under(ring)).toBe(true);
    const far = new Float32Array([3, 0, 0, 8, 0, 1, 0, 0.09, 0, 0, 3, -8]);
    expect(guard.under(far)).toBe(false);
    // Only flat marks: a billboard over him is cut, not moved.
    expect(guard.under(bill(0, WARDEN_HEIGHT * 0.5, 0, 1, 1))).toBe(false);
  });

  it("sends the Bell-Eater's charge lane and a slam's rim under him when they cross him", () => {
    // A strip as GlowBatch.strip lays it: 1.4 m wide, from (-6, 2) to (6, -2), through his feet.
    const strip = (ax: number, az: number, bx: number, bz: number, hw: number) => {
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      const px = (-dz / len) * hw * 2;
      const pz = (dx / len) * hw * 2;
      return new Float32Array([px, 0, dx, (ax + bx) / 2, 0, 1, 0, 0.05, pz, 0, dz, (az + bz) / 2]);
    };
    expect(guard.under(strip(-6, 2, 6, -2, 0.7))).toBe(true);
    // One segment of a slam's rim line, passing a step from him.
    expect(guard.under(strip(0.6, -1, 0.6, 1, 0.3))).toBe(true);
    // The same lane twelve metres off is left on top, where the crowd cannot hide it.
    expect(guard.under(strip(-6, 14, 6, 10, 0.7))).toBe(false);
  });

  it('lets a thin ring round his feet through nearly whole', () => {
    const ground = new Float32Array([3, 0, 0, 0, 0, 1, 0, 0.09, 0, 0, 3, 0]);
    expect(guard.keep(ground, prm(SHAPE_RING, 0.08), true)).toBeGreaterThan(0.6);
    // Depth-tested ground never covers him at all.
    expect(guard.keep(ground, prm(SHAPE_DISC, 0.9), false)).toBe(1);
  });

  it('leaves what stands behind him alone when depth will hide it anyway', () => {
    const y = WARDEN_HEIGHT * 0.5;
    // Two metres further from the camera than he is.
    const behind = bill(cam.bx * -2, y + cam.by * -2, cam.bz * -2, 2, 2);
    expect(guard.keep(behind, prm(SHAPE_DISC, 0.9), false)).toBe(1);
    expect(guard.keep(behind, prm(SHAPE_DISC, 0.9), true)).toBeLessThan(1);
  });

  it('caps a light on top of him and leaves a far one alone', () => {
    expect(guard.light(0, 0, 4)).toBeLessThan(0.35);
    expect(guard.light(5, 0, 4)).toBe(1);
  });

  it('the probe sees a disc over him and not one behind him', () => {
    const probe = new HeroProbe(basis);
    const y = WARDEN_HEIGHT * 0.5;
    const white = new Float32Array([2, 2, 2, 1]);
    probe.begin(0, 0, WARDEN_HEIGHT);
    probe.add(bill(cam.bx, y + cam.by, cam.bz, 3, 3), white, prm(SHAPE_DISC, 0.5), false, false);
    expect(probe.share()).toBeGreaterThan(0.9);
    probe.begin(0, 0, WARDEN_HEIGHT);
    probe.add(bill(-cam.bx, y - cam.by, -cam.bz, 3, 3), white, prm(SHAPE_DISC, 0.5), false, false);
    expect(probe.share()).toBe(0);
    expect(HERO_HALF_H * 2).toBeGreaterThan(WARDEN_HEIGHT);
  });

  it('ports the shader shapes: a ring is empty in the middle, a disc is not', () => {
    expect(shapeAlpha(SHAPE_RING, 0.1, 0, 0, 0.5, 0.5)).toBe(0);
    expect(shapeAlpha(SHAPE_DISC, 0.5, 0, 0, 0.5, 0.5)).toBeGreaterThan(0.9);
    expect(shapeAlpha(SHAPE_STAR, 0, 0, 0, 0.5, 0.5)).toBe(1);
  });
});
