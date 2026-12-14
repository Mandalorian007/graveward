/**
 * Nothing fx draws may hide the Warden. Real bot nights (the busy seeds), the game camera, and a
 * probe that casts a grid of rays through a box round him and evaluates every glow quad they
 * cross (hero.ts): the share of the box washed out or blacked out must stay small on every
 * frame, late at night and through the Bell-Eater's rise. `FX_LOG=1` prints the numbers.
 */
import { WARDEN_HEIGHT } from '@game/art';
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createSim } from '../rules/run';
import type { RunEvent, RunInput } from '../rules/types';
import { createBasis, readBasis } from './batch';
import { SHAPE_DISC, SHAPE_RING, SHAPE_STAR } from './glow';
import { HERO_HALF_H, HeroGuard, HeroProbe, shapeAlpha } from './hero';
import { createFxOn } from './index';

const CAM_DIST = 22;
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;

/** The most of the box round the Warden fx may wash out or black out on any one frame. */
const SHARE_MAX = 0.25;
/** The most on average over a window. */
const SHARE_MEAN = 0.03;
/** The most light fx's point lights may throw on his chest (1 = a full-strength white light). */
const LIGHT_MAX = 1.4;

interface Seen {
  frames: number;
  max: number;
  mean: number;
  /** Frames with more than a tenth of the box gone. */
  over: number;
  light: number;
  /** What covered him on the worst frame (probe.by). */
  worst: string;
}

function night(seed: number, from: number, seconds: number, guard: boolean): Seen {
  const fake = createFakeDevice();
  const r = new Renderer(fakeRendererGpu(fake));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  const basis = createBasis();
  const probe = new HeroProbe(basis);
  fx.setProbe(probe);
  fx.setGuard(guard);
  const sim = createSim({ seed, classId: 'warden' });
  const run = sim.run;
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const lights = new Lights();
  const eye = [0, 0, 0];
  const at = [0, 0, 0];
  const out: Seen = { frames: 0, max: 0, mean: 0, over: 0, light: 0, worst: '' };
  const end = from + seconds;
  for (let step = 0; step < end * 60 * 2; step++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') break;
      const c = p.kind === 'dawn' ? ({ kind: 'stay' } as const) : botChoice(run);
      if (!c) break;
      run.choose(c);
      continue;
    }
    sim.w.hero.hp = sim.w.hero.hpMax;
    run.step(botInput(run, input), 1 / 60);
    const n = run.drainEvents(events);
    const t = run.hud().time;
    if (t >= end) break;
    if (t < from - 1) continue;
    const v = run.view;
    fx.onEvents(events, n);
    fx.update(1 / 60);
    particles.update(1 / 60);
    const flat = CAM_DIST * Math.cos(CAM_PITCH);
    eye[0] = v.hero.x - flat * Math.sin(CAM_YAW);
    eye[1] = CAM_DIST * Math.sin(CAM_PITCH);
    eye[2] = v.hero.z + flat * Math.cos(CAM_YAW);
    at[0] = v.hero.x;
    at[2] = v.hero.z;
    r.camera.lookAt(eye, at);
    // The probe reads the same camera fx is about to.
    readBasis(r.camera, basis);
    const frame = r.beginFrame(t, 1 / 60);
    lights.points.length = 0;
    frame.lights = lights;
    fx.draw(frame, r.camera, v, 1);
    r.endFrame();
    if (t < from) continue;
    const share = probe.share();
    out.frames++;
    out.mean += share;
    if (share > out.max) {
      out.max = share;
      out.worst = `t ${t.toFixed(2)}`;
      for (let i = 0; i < probe.by.length; i++) {
        if (probe.by[i]! > 1) out.worst += ` ${i}:${probe.by[i]!.toFixed(0)}`;
      }
    }
    if (share > 0.1) out.over++;
    let lit = 0;
    for (const l of lights.points) {
      const d = Math.hypot(
        l.position[0]! - v.hero.x,
        l.position[1]! - WARDEN_HEIGHT * 0.6,
        l.position[2]! - v.hero.z,
      );
      const f = Math.max(0, 1 - d / l.radius);
      lit += Math.max(l.color[0]!, l.color[1]!, l.color[2]!) * f * f;
    }
    out.light = Math.max(out.light, lit);
  }
  expect(fake.errors).toEqual([]);
  fx.dispose();
  out.mean /= Math.max(1, out.frames);
  return out;
}

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const log = (what: string, s: Seen) => {
  if (!env?.FX_LOG) return;
  console.log(
    `${what}: frames ${s.frames} share max ${s.max.toFixed(2)} mean ${s.mean.toFixed(3)} ` +
      `over a tenth ${s.over} light ${s.light.toFixed(2)} worst ${s.worst}`,
  );
};

describe('nothing hides the Warden', () => {
  const seeds = (env?.FX_SEEDS ?? '1,4').split(',').map(Number);
  for (const seed of seeds) {
    for (const [name, from, seconds] of [
      ['late night', 545, 25],
      ['the Bell-Eater', 598, 22],
    ] as const) {
      it(`seed ${seed}, ${name}: fx never covers more than a small share of him`, () => {
        const s = night(seed, from, seconds, true);
        log(`seed ${seed} ${name}`, s);
        expect(s.frames).toBeGreaterThan(600);
        expect(s.max).toBeLessThanOrEqual(SHARE_MAX);
        expect(s.mean).toBeLessThanOrEqual(SHARE_MEAN);
        expect(s.light).toBeLessThanOrEqual(LIGHT_MAX);
      }, 180_000);
    }
  }

  // Seed 4's late night: since pacing round 3 its crowd is the busiest of the seeds tried (1-5),
  // so the guard has the most to cut there (guard off: 41 frames over a tenth, on: 35).
  it('would catch it: with the rule off, the same night covers him', () => {
    const off = night(4, 545, 25, false);
    const on = night(4, 545, 25, true);
    log('seed 4 late night, guard off', off);
    expect(off.light).toBeGreaterThan(LIGHT_MAX);
    // (The probe itself is shown to see a covering quad in 'the probe sees a disc over him'.)
    expect(off.over).toBeGreaterThan(on.over);
  }, 180_000);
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
