/**
 * What fx costs late in a real night: instances and the share of the screen its quads shade
 * (overdraw), averaged over ten seconds at 300 s and at 560 s. Seeds 1 and 4 are the busy ones
 * (nails and plots: hundreds of Pinned dead). `FX_SEEDS=1,2,3 FX_LOG=1` prints other nights.
 */
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createSim } from '../rules/run';
import type { RunEvent, RunInput } from '../rules/types';
import { createFakeRun } from './fake-view';
import { createFxOn } from './index';

const CAM_DIST = 22;
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;

interface Cost {
  inst: number;
  cover: number;
  by: number[];
  maxInst: number;
  maxCover: number;
  dead: number;
}

/** Plays a night with the bot and averages fx's cost over `[at, at + 10]` seconds for each `at`. */
function measure(seed: number, ats: readonly number[]): Cost[] {
  const fake = createFakeDevice();
  const r = new Renderer(fakeRendererGpu(fake));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  const sim = createSim({ seed, classId: 'warden' });
  const run = sim.run;
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const lights = new Lights();
  const eye = [0, 0, 0];
  const at = [0, 0, 0];
  const out: Cost[] = ats.map(() => ({
    inst: 0,
    cover: 0,
    by: [0, 0, 0, 0, 0, 0, 0],
    maxInst: 0,
    maxCover: 0,
    dead: 0,
  }));
  const frames = ats.map(() => 0);
  const end = Math.max(...ats) + 10;
  for (let guard = 0; guard < end * 60 * 2; guard++) {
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
    let w = -1;
    for (let i = 0; i < ats.length; i++) if (t >= ats[i]! - 1 && t < ats[i]! + 10) w = i;
    if (w < 0) continue;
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
    const frame = r.beginFrame(t, 1 / 60);
    lights.points.length = 0;
    frame.lights = lights;
    fx.draw(frame, r.camera, v, 1);
    r.endFrame();
    if (t < ats[w]!) continue;
    const c = out[w]!;
    frames[w]!++;
    c.inst += fx.stats.instances;
    c.cover += fx.stats.cover;
    for (let k = 0; k < 7; k++) c.by[k] = c.by[k]! + fx.stats.coverBy[k]!;
    c.dead += v.enemies.count;
    c.maxInst = Math.max(c.maxInst, fx.stats.instances);
    c.maxCover = Math.max(c.maxCover, fx.stats.cover);
  }
  expect(fake.errors).toEqual([]);
  fx.dispose();
  for (let i = 0; i < out.length; i++) {
    const f = Math.max(1, frames[i]!);
    out[i]!.inst /= f;
    out[i]!.cover /= f;
    out[i]!.by = out[i]!.by.map((v) => v / f);
    out[i]!.dead /= f;
  }
  return out;
}

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;

describe('fx cost on a late night', () => {
  const seeds = (env?.FX_SEEDS ?? '1,4').split(',').map(Number);
  for (const seed of seeds) {
    it(`seed ${seed}: instances and overdraw at 300 s and 560 s stay inside the budget`, () => {
      const [a, b] = measure(seed, [300, 560]) as [Cost, Cost];
      if (env?.FX_LOG) {
        for (const [t, c] of [
          [300, a],
          [560, b],
        ] as const) {
          console.log(
            `seed ${seed} t ${t}: dead ${c.dead.toFixed(0)} inst ${c.inst.toFixed(0)} ` +
              `(max ${c.maxInst}) cover ${c.cover.toFixed(2)} (max ${c.maxCover.toFixed(2)}) by ${c.by.map((v) => v.toFixed(2)).join(' ')}`,
          );
        }
      }
      expect(b.inst).toBeGreaterThan(0);
      expect(a.cover).toBeLessThan(COVER_BUDGET);
      expect(b.cover).toBeLessThan(COVER_BUDGET);
      expect(b.maxInst).toBeLessThan(INST_BUDGET);
    }, 180_000);
  }
});

describe('fx cost at the density cap', () => {
  it('480 dead in the gallery crowd, every skill and event firing: inside the same budget', () => {
    const fake = createFakeDevice();
    const r = new Renderer(fakeRendererGpu(fake));
    const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
    const fx = createFxOn(r, particles);
    r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
    const run = createFakeRun('all', 480);
    const events: RunEvent[] = [];
    const lights = new Lights();
    const eye = [0, 0, 0];
    const at = [0, 0, 0];
    const flat = CAM_DIST * Math.cos(CAM_PITCH);
    let inst = 0;
    let cover = 0;
    let maxInst = 0;
    let maxCover = 0;
    const FRAMES = 600;
    for (let f = 0; f < FRAMES; f++) {
      run.step(1 / 60);
      fx.onEvents(events, run.drainEvents(events));
      fx.update(1 / 60);
      particles.update(1 / 60);
      const v = run.view;
      eye[0] = v.hero.x - flat * Math.sin(CAM_YAW);
      eye[1] = CAM_DIST * Math.sin(CAM_PITCH);
      eye[2] = v.hero.z + flat * Math.cos(CAM_YAW);
      at[0] = v.hero.x;
      at[2] = v.hero.z;
      r.camera.lookAt(eye, at);
      const frame = r.beginFrame(f / 60, 1 / 60);
      lights.points.length = 0;
      frame.lights = lights;
      fx.draw(frame, r.camera, v, 1);
      r.endFrame();
      expect(r.stats.drawCalls).toBeLessThanOrEqual(21);
      inst += fx.stats.instances;
      cover += fx.stats.cover;
      maxInst = Math.max(maxInst, fx.stats.instances);
      maxCover = Math.max(maxCover, fx.stats.cover);
    }
    expect(run.view.enemies.count).toBe(480);
    expect(fake.errors).toEqual([]);
    expect(fx.stats.dropped).toBe(0);
    fx.dispose();
    if (env?.FX_LOG) {
      console.log(
        `gallery 480: inst ${(inst / FRAMES).toFixed(0)} (max ${maxInst}) ` +
          `cover ${(cover / FRAMES).toFixed(2)} (max ${maxCover.toFixed(2)})`,
      );
    }
    expect(cover / FRAMES).toBeLessThan(COVER_BUDGET);
    expect(maxInst).toBeLessThan(INST_BUDGET);
  });
});

/** Screens of fx fragments, averaged over ten seconds (720p: one screen is 0.92 M pixels). */
const COVER_BUDGET = 0.8;
const INST_BUDGET = 1800;
