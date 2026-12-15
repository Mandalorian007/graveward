/**
 * No single flash may white out the ground round the hero. Unguarded, a first chain's light
 * (2.2 x its size, reaching 4.5 x its size) landing beside him throws more than twice what a
 * candle's pool does on the ground at his feet. Every fx light that is not a candle's own pool
 * now shares one budget there (FEET_LIGHT, measured on the same rings as AROUND_MEAN), as they
 * already shared one on his chest. (The white disc seen at 9:24 on a Warden night was not this:
 * it was stone under the cut-away, see `art/yard-stone.test.ts`.)
 */
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import type { RunEvent, RunView } from '../rules/types';
import { createFakeRun } from './fake-view';
import { FEET_LIGHT, feetLight } from './hero';
import { createFxOn } from './index';

function worstFeet(guard: boolean, events: (f: number) => RunEvent[]): number {
  const fake = createFakeDevice();
  const r = new Renderer(fakeRendererGpu(fake));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const fx = createFxOn(r, particles);
  fx.setGuard(guard);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
  const run = createFakeRun('ground', 0);
  const v: RunView = { ...run.view, ground: [], actors: [] };
  const lights = new Lights();
  let worst = 0;
  for (let f = 0; f < 120; f++) {
    const ev = events(f);
    fx.onEvents(ev, ev.length);
    fx.update(1 / 60);
    particles.update(1 / 60);
    const frame = r.beginFrame(f / 60, 1 / 60);
    lights.points.length = 0;
    frame.lights = lights;
    fx.draw(frame, r.camera, v, 1);
    r.endFrame();
    worst = Math.max(worst, feetLight(lights.points, v.hero.x, v.hero.z));
  }
  expect(fake.errors).toEqual([]);
  fx.dispose();
  return worst;
}

const chain = (x: number, z: number, first: boolean): RunEvent => ({
  type: 'chain',
  chainId: `c${x}${z}`,
  name: 'Crushed in place',
  from: 'grasping-plot',
  to: 'pallbearers',
  x,
  z,
  sx: x - 3,
  sz: z,
  first,
});

describe('light round the hero feet', () => {
  it('the night first chain landing beside him would blow the ground white unguarded', () => {
    const loud = worstFeet(false, (f) => (f === 0 ? [chain(1.4, 0.4, true)] : []));
    expect(loud).toBeGreaterThan(2 * FEET_LIGHT);
  });

  it('guarded, no flash or stack of flashes beside him throws more than FEET_LIGHT', () => {
    for (const [x, z] of [
      [0, 0],
      [1.4, 0.4],
      [-2.5, 1],
      [4, -3],
    ] as const) {
      const worst = worstFeet(true, (f) => {
        if (f === 0) return [chain(x, z, true), { type: 'level', level: 2 }];
        if (f === 5) return [chain(x + 1, z - 1, false), chain(-x, z, true)];
        if (f === 9) return [{ type: 'shrine', kind: 'storm', x: x * 0.5, z }];
        return [];
      });
      expect(worst, `flashes at ${x}, ${z}`).toBeLessThanOrEqual(FEET_LIGHT + 1e-3);
    }
  });

  it('a chain well away from him keeps its full light', () => {
    // 8 m off with a 10.8 m reach: still lights the rings a little, but it is not cut to nothing.
    const far = worstFeet(true, (f) => (f === 0 ? [chain(9, 0, true)] : []));
    const free = worstFeet(false, (f) => (f === 0 ? [chain(9, 0, true)] : []));
    expect(far).toBeGreaterThan(0.5 * free);
  });
});
