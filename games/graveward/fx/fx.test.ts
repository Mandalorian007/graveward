import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../content/skills';
import type { RunEvent, SkillId } from '../rules/types';
import { chainState } from './chain';
import { createFakeRun, FAKE_MODES } from './fake-view';
import { createFxOn } from './index';
import { actorDraw, EXPECTED_PARTS } from './parts';

function setup() {
  const fake = createFakeDevice();
  const r = new Renderer(fakeRendererGpu(fake));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
  return { fake, r, particles, fx };
}

describe('fx', () => {
  it('draws every gallery mode on the fake GPU without errors, in a bounded number of draws', () => {
    const { fake, r, particles, fx } = setup();
    const run = createFakeRun('all', 300);
    const events: RunEvent[] = [];
    const lights = new Lights();
    let maxDraws = 0;
    for (const mode of FAKE_MODES) {
      run.setMode(mode, 300);
      for (let f = 0; f < 150; f++) {
        run.step(1 / 60);
        fx.onEvents(events, run.drainEvents(events));
        fx.update(1 / 60);
        particles.update(1 / 60);
        const frame = r.beginFrame(f / 60, 1 / 60);
        lights.points.length = 0;
        frame.lights = lights;
        fx.draw(frame, r.camera, run.view, 1);
        r.endFrame();
        expect(lights.points.length).toBeLessThanOrEqual(16);
        maxDraws = Math.max(maxDraws, r.stats.drawCalls);
      }
    }
    expect(fake.errors).toEqual([]);
    // Every list, trail and the particle pool is one draw: a crowd never costs a draw per enemy.
    expect(maxDraws).toBeLessThanOrEqual(20);
    fx.dispose();
  });

  it('keeps its own lights within the budget and leaves the scene lights alone', () => {
    const { r, fx } = setup();
    const run = createFakeRun('all', 300);
    const lights = new Lights();
    const mine = { position: [0, 1, 0], color: [1, 1, 1], radius: 5 };
    for (let f = 0; f < 3; f++) {
      run.step(1 / 60);
      const frame = r.beginFrame(f / 60, 1 / 60);
      frame.lights = lights;
      if (f === 0) lights.points.push(mine);
      fx.draw(frame, r.camera, run.view, 1);
      r.endFrame();
      expect(lights.points[0]).toBe(mine);
      expect(lights.points.length).toBeLessThanOrEqual(7);
    }
    fx.dispose();
  });
});

describe('actorDraw', () => {
  it('maps every expected part and falls back to the default for unknown parts', () => {
    for (const skill of Object.keys(EXPECTED_PARTS) as SkillId[]) {
      for (const part of Object.keys(EXPECTED_PARTS[skill])) {
        expect(actorDraw(skill, part)).not.toBe('default');
      }
    }
    expect(actorDraw('coffin-nails', 'mystery')).toBe('default');
    // A part known to another skill still draws as that part.
    expect(actorDraw('coffin-nails', 'raven')).toBe('raven');
  });

  it('lists parts for every skill', () => {
    for (const id of Object.keys(SKILLS)) {
      expect(EXPECTED_PARTS[id as SkillId]).toBeDefined();
    }
  });
});

describe('chainState', () => {
  it('names the state the source leaves and the target uses', () => {
    expect(chainState('coffin-nails', 'hearse-wheel')).toBe('pinned');
    expect(chainState('gravediggers-arc', 'grasping-plot')).toBe('grave');
  });
});
