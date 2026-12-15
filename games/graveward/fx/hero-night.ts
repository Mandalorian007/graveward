/**
 * Tests only: a real bot night (the Warden class unless told otherwise, kept alive) seen by the game camera with fx on
 * the fake GPU and the hero probe (hero.ts) reading every glow quad, measured over one or more
 * windows of the same night. hero.test.ts and hero-late.test.ts share it.
 */
import { WARDEN_HEIGHT } from '@game/art';
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { CLASSES } from '../content/classes';
import { botChoice, botInput } from '../rules/bot';
import { createSim } from '../rules/run';
import type { ClassId, RunEvent, RunInput } from '../rules/types';
import { createBasis, readBasis } from './batch';
import { feetLight, HeroProbe } from './hero';
import { createFxOn } from './index';

export const CAM_DIST = 22;
export const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;

/** The most of the box round the Warden fx may wash out or black out on any one frame. */
export const SHARE_MAX = 0.25;
/** The most on average over a window. */
export const SHARE_MEAN = 0.03;
/** The most light fx's point lights may throw on his chest (1 = a full-strength white light). */
export const LIGHT_MAX = 1.4;
/**
 * The most our own skill light may leave, on average over a window, on the ground round his feet
 * (probe.around: rings 0.9 to 2.1 m, after the dark pool under him; enemy warnings left out).
 * Before the pool and the hush every late window sat between 0.09 and 0.22.
 */
export const AROUND_MEAN = 0.12;

/** The two windows every seed is read over: late at night, and the Bell-Eater's rise. */
export const WINDOWS = [
  ['late night', 545, 570],
  ['the Bell-Eater', 598, 620],
] as const;

export interface Seen {
  frames: number;
  max: number;
  mean: number;
  /** Frames with more than a tenth of the box gone. */
  over: number;
  light: number;
  /** What covered him on the worst frame (probe.by). */
  worst: string;
  /** Light our fx left on the ground round his feet (probe.around), mean and worst frame. */
  aroundMean: number;
  aroundMax: number;
  /** Mean light round his feet per glow shape (probe.aroundBy), for reading a failure. */
  aroundBy: string;
  /** fx point light on the worst spot of the ground round his feet, worst frame (hero.ts). */
  feet: number;
  /** The press round him (hero.ts `pressOf`), mean over the window. */
  press: number;
  /** Our own particles emitted within `NEAR_R1` of him over the window. */
  nearParts: number;
}

/**
 * One night of `seed`, fx drawn from a second before the first window to the end of the last,
 * measured inside each `[from, to)` window. `guard` false turns the rule that keeps him clear off.
 * `classId` is who walks the night (the Warden by default). `press` false turns the press hush
 * off (hero.ts `PRESS_LOUD`); `still` holds him still inside the windows, so the crowd closes in.
 */
export function night(
  seed: number,
  windows: readonly (readonly [string, number, number])[],
  guard: boolean,
  classId: ClassId = 'warden',
  press = true,
  still = false,
): { seen: Seen[]; errors: unknown[] } {
  const fake = createFakeDevice();
  const r = new Renderer(fakeRendererGpu(fake));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  const basis = createBasis();
  const probe = new HeroProbe(basis);
  fx.setProbe(probe);
  fx.setGuard(guard);
  fx.setPress(press);
  const sim = createSim({ seed, classId });
  const run = sim.run;
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const lights = new Lights();
  const eye = [0, 0, 0];
  const at = [0, 0, 0];
  const seen: Seen[] = windows.map(() => ({
    frames: 0,
    max: 0,
    mean: 0,
    over: 0,
    light: 0,
    worst: '',
    aroundMean: 0,
    aroundMax: 0,
    aroundBy: '',
    feet: 0,
    press: 0,
    nearParts: 0,
  }));
  const aroundBy = windows.map(() => new Float32Array(32));
  const start = windows[0]![1];
  const end = windows[windows.length - 1]![2];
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
    // `still`: inside the windows he stands his ground, and the crowd closes on him (the press).
    const tNow = run.hud().time;
    if (still && tNow >= start) {
      input.moveX = 0;
      input.moveZ = 0;
      run.step(input, 1 / 60);
    } else run.step(botInput(run, input), 1 / 60);
    const n = run.drainEvents(events);
    const t = run.hud().time;
    if (t >= end) break;
    if (t < start - 1) continue;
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
    let w = -1;
    for (let i = 0; i < windows.length; i++) {
      if (t >= windows[i]![1] && t < windows[i]![2]) w = i;
    }
    if (w < 0) continue;
    const out = seen[w]!;
    const share = probe.share();
    out.frames++;
    out.mean += share;
    out.press += fx.stats.press;
    out.nearParts += fx.stats.nearParts;
    if (share > out.max) {
      out.max = share;
      out.worst = `t ${t.toFixed(2)}`;
      for (let i = 0; i < probe.by.length; i++) {
        if (probe.by[i]! > 1) out.worst += ` ${i}:${probe.by[i]!.toFixed(0)}`;
      }
    }
    if (share > 0.1) out.over++;
    const around = probe.around();
    out.aroundMean += around;
    if (around > out.aroundMax) out.aroundMax = around;
    const by = aroundBy[w]!;
    for (let i = 0; i < 32; i++) by[i] = by[i]! + probe.aroundBy[i]!;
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
    out.feet = Math.max(out.feet, feetLight(lights.points, v.hero.x, v.hero.z));
  }
  fx.dispose();
  for (const s of seen) {
    s.mean /= Math.max(1, s.frames);
    s.aroundMean /= Math.max(1, s.frames);
    s.press /= Math.max(1, s.frames);
  }
  for (let w = 0; w < seen.length; w++) {
    const s = seen[w]!;
    const by = aroundBy[w]!;
    for (let i = 0; i < 32; i++) {
      const v = by[i]! / Math.max(1, s.frames);
      if (v >= 0.005) s.aroundBy += ` ${i}:${v.toFixed(3)}`;
    }
  }
  return { seen, errors: fake.errors };
}

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;

/** `FX_LOG=1` prints a window's numbers. */
export function logSeen(what: string, s: Seen): void {
  if (!env?.FX_LOG) return;
  console.log(
    `${what}: frames ${s.frames} share max ${s.max.toFixed(2)} mean ${s.mean.toFixed(3)} ` +
      `over a tenth ${s.over} light ${s.light.toFixed(2)} around mean ${s.aroundMean.toFixed(3)} ` +
      `max ${s.aroundMax.toFixed(2)} (by${s.aroundBy}) feet ${s.feet.toFixed(2)} ` +
      `press ${s.press.toFixed(2)} near parts ${s.nearParts} worst ${s.worst}`,
  );
}

/**
 * Every seed's night, both windows, against the bounds. The statistic is the worst case: the
 * worst frame of any seed may wash out at most SHARE_MAX of him, the busiest window's average at
 * most SHARE_MEAN, and the brightest light LIGHT_MAX.
 */
export function heroNights(
  label: string,
  seeds: readonly number[],
  classId: ClassId = 'warden',
): Map<number, Seen[]> {
  const nights = new Map<number, Seen[]>();
  const who = CLASSES[classId].name.replace(/^The /, 'the ');
  describe(`nothing hides ${who} (${label})`, () => {
    for (const seed of seeds) {
      it(`seed ${seed}: fx never covers more than a small share of him, late and at the Bell-Eater`, () => {
        const { seen, errors } = night(seed, WINDOWS, true, classId);
        expect(errors).toEqual([]);
        nights.set(seed, seen);
        for (let i = 0; i < WINDOWS.length; i++) {
          const s = seen[i]!;
          const what = `seed ${seed} ${WINDOWS[i]![0]}`;
          logSeen(what, s);
          expect(s.frames, what).toBeGreaterThan(600);
          expect(s.max, `${what}: worst frame (${s.worst})`).toBeLessThanOrEqual(SHARE_MAX);
          expect(s.mean, `${what}: mean share`).toBeLessThanOrEqual(SHARE_MEAN);
          expect(s.light, `${what}: light on his chest`).toBeLessThanOrEqual(LIGHT_MAX);
          expect(s.aroundMean, `${what}: light round his feet`).toBeLessThanOrEqual(AROUND_MEAN);
        }
      }, 120_000);
    }
  });
  return nights;
}
