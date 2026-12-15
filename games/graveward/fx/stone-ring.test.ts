import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import type { RunView, Telegraph } from '../rules/types';
import { createFakeRun } from './fake-view';
import { HIT_HOLD } from './hazards';
import { createFxOn } from './index';

// Wave 13: a death to a thrown headstone showed no circle. The circle must be drawn from the
// throw to the blow and for a beat after it, over the crowd, wherever it falls.

function setup() {
  const fake = createFakeDevice();
  const r = new Renderer(fakeRendererGpu(fake));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
  return { fake, r, particles, fx };
}

function draw(s: ReturnType<typeof setup>, view: RunView, f: number) {
  s.fx.update(1 / 60);
  const frame = s.r.beginFrame(f / 60, 1 / 60);
  const lights = new Lights();
  frame.lights = lights;
  s.fx.draw(frame, s.r.camera, view, 1);
  s.r.endFrame();
  return { n: s.fx.stats.onTop, dropped: s.fx.stats.dropped };
}

function stone(id: number, x: number, z: number, t: number, grow: number): Telegraph {
  return { id, enemyId: id, kind: 'stone', x, z, yaw: 0, r: 1.4, arc: 0, len: 0, t, grow };
}

/** Strips drawn over everything for one ring line of this size: most of a 32-strip circle. */
const RING = 20;

describe('thrown headstone circle', () => {
  it('draws a whole ring through the flight, at the blow and for HIT_HOLD after it', () => {
    const s = setup();
    const run = createFakeRun('ground', 0);
    const base: RunView = { ...run.view, ground: [], telegraphs: [] };
    const empty = draw(s, base, 0).n;
    // Beside the hero, and on him (where his guard sends the strips over his body under the
    // crowd, so fewer stay on top).
    const hx = base.hero.x + 3;
    const hz = base.hero.z;
    let f = 1;
    for (const [t, grow] of [
      [0, 0],
      [0.5, 0],
      [0.99, 0],
      [1, 0],
      [1, HIT_HOLD * 0.25],
      [1, HIT_HOLD * 0.9],
    ] as const) {
      const got = draw(s, { ...base, telegraphs: [stone(1, hx + 0.3, hz, t, grow)] }, f++);
      expect(got.n - empty, `t ${t} grow ${grow}`).toBeGreaterThanOrEqual(RING);
      expect(got.dropped).toBe(0);
    }
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });

  it('draws every ring over a crowd of 400, at his feet and out at the screen edge', () => {
    const s = setup();
    const run = createFakeRun('all', 400);
    for (let f = 0; f < 90; f++) run.step(1 / 60);
    const crowd: RunView = { ...run.view, telegraphs: [] };
    const alone = draw(s, crowd, 0).n;
    const stones: Telegraph[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      // Some at the hero, some out at the edge of the screen.
      const d = i % 2 === 0 ? 1 : 14;
      stones.push(
        stone(i + 1, crowd.hero.x + Math.cos(a) * d, crowd.hero.z + Math.sin(a) * d, 0.9, 0),
      );
    }
    const got = draw(s, { ...crowd, telegraphs: stones }, 1);
    // Those at his feet keep fewer strips on top (see above).
    expect(got.n - alone).toBeGreaterThanOrEqual(10 * 16);
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });
});
