/**
 * No GPU pipeline is made in the middle of a night. A pipeline made on the frame its first user
 * appears compiles there and then, and on a cold shader cache that frame takes 50 to 200 ms:
 * the first Grave Knight, the Bell-Eater rising, its toll ring. The art (`dead.ts` warmFrames)
 * and the fx (`fx/batch.ts`, `fx/index.ts` trailWarmMesh) draw every kind and every material in
 * their first frames; this plays a night with the bot into the Bell-Eater fight, drawing the art
 * and the fx through the engine's fake device in windows, and fails on any pipeline made after
 * the first second, naming it.
 */
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { createWorldArtFor } from '../art';
import { createFxOn } from '../fx';
import { botChoice, botInput } from '../rules/bot';
import { createSim } from '../rules/run';
import type { RunEvent, RunInput } from '../rules/types';
import { VIEW } from '../rules/view';

/** Seconds of night in which pipelines may be made (the art's and the fx's warm frames). */
const WARM_SECONDS = 1;
/**
 * The windows the fx and the art play and draw in (the rules alone run between, to keep the
 * test fast): the start, the critic's 0:30, the thick of the night, and the Bell-Eater from its
 * rise, through its first tolls and charges.
 */
const WINDOWS: readonly (readonly [number, number])[] = [
  [0, 2],
  [28, 34],
  [300, 304],
];
/** Seconds of the boss fight played, from the Bell-Eater's rise. */
const BOSS_SECONDS = 24;
/** Drawn every this many steps inside a window (every step in the first second). */
const DRAW_EVERY = 2;

describe('pipelines are made at the start of the night, never in it', () => {
  it('a night with the bot, into the Bell-Eater fight: nothing made after the first second', () => {
    const fake = createFakeDevice();
    const made: { label: string; t: number }[] = [];
    let now = 0;
    const device = fake.device as unknown as {
      createRenderPipeline: (d: GPURenderPipelineDescriptor) => GPURenderPipeline;
    };
    const create = device.createRenderPipeline.bind(device);
    device.createRenderPipeline = (d) => {
      made.push({ label: d.label ?? '?', t: now });
      return create(d);
    };
    const r = new Renderer(fakeRendererGpu(fake));
    const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
    const art = createWorldArtFor(r);
    const fx = createFxOn(r, particles);
    r.camera.setPerspective(VIEW.fov, VIEW.aspect, 0.5, 160);
    const sim = createSim({ seed: 1, classId: 'warden' });
    const run = sim.run;
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const events: RunEvent[] = [];
    const eye = [0, 0, 0];
    const at = [0, 0, 0];
    const flat = Math.cos(VIEW.pitch) * VIEW.dist;
    let bossAt = -1;
    let step = 0;
    for (let guard = 0; guard < 800 * 60 * 2; guard++) {
      const p = run.pending;
      if (p) {
        if (p.kind === 'ended') break;
        const c = p.kind === 'dawn' ? ({ kind: 'stay' } as const) : botChoice(run);
        if (!c) break;
        run.choose(c);
        continue;
      }
      // The bot is kept alive: this is about what the night shows, not whether it survives.
      sim.w.hero.hp = sim.w.hero.hpMax;
      run.step(botInput(run, input), 1 / 60);
      const n = run.drainEvents(events);
      const v = run.view;
      now = run.hud().time;
      if (bossAt < 0 && run.hud().boss?.boss === true) bossAt = now;
      if (bossAt >= 0 && now > bossAt + BOSS_SECONDS) break;
      let live = bossAt >= 0;
      for (const [a, b] of WINDOWS) if (now >= a && now < b) live = true;
      if (!live) continue;
      fx.onEvents(events, n);
      fx.update(1 / 60);
      particles.update(1 / 60);
      step++;
      if (now > WARM_SECONDS && step % DRAW_EVERY !== 0) continue;
      eye[0] = v.hero.x - Math.sin(VIEW.yaw) * flat;
      eye[1] = Math.sin(VIEW.pitch) * VIEW.dist;
      eye[2] = v.hero.z + Math.cos(VIEW.yaw) * flat;
      at[0] = v.hero.x;
      at[2] = v.hero.z;
      r.camera.lookAt(eye, at);
      const frame = r.beginFrame(now, 1 / 60);
      art.draw(frame, r.camera, v, 1, now);
      fx.draw(frame, r.camera, v, 1);
      r.endFrame();
    }
    expect(bossAt).toBeGreaterThan(0);
    expect(fake.errors).toEqual([]);
    const late = made
      .filter((m) => m.t > WARM_SECONDS)
      .map((m) => `${m.label} @${m.t.toFixed(1)}s`);
    expect(late).toEqual([]);
    expect(made.length).toBeGreaterThan(0);
    fx.dispose();
    art.dispose();
  }, 180_000);
});
