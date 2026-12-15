/**
 * At the Bell-Eater its warnings are the loudest thing on the ground, not our own marks (w10:
 * the skills' whites, flashes and pools out-shouted the boss's hatched warnings). While it is
 * up every one of our glow quads is held under `BOSS_OWN_LOUD`; its warnings are not.
 */
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import type { RunEvent, RunView, Telegraph } from '../rules/types';
import { createBasis } from './batch';
import { createFakeRun } from './fake-view';
import { BOSS_OWN_LOUD, HeroProbe } from './hero';
import { createFxOn } from './index';

/** Records the loudest additive quad of a frame: alpha times its brightest channel. */
class Loudest extends HeroProbe {
  max = 0;
  override add(
    m: Float32Array,
    tint: Float32Array,
    prm: Float32Array,
    onTop: boolean,
    dark: boolean,
    veil?: boolean,
  ): void {
    if (!dark && !veil) {
      const mx = Math.max(tint[0]!, tint[1]!, tint[2]!);
      const l = tint[3]! * (prm[2]! > 0 ? Math.max(1, mx) : mx);
      if (l > this.max) this.max = l;
    }
    super.add(m, tint, prm, onTop, dark, veil);
  }
}

function rig() {
  const r = new Renderer(fakeRendererGpu(createFakeDevice()));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 2048, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
  const probe = new Loudest(createBasis());
  fx.setProbe(probe);
  return { r, fx, probe, lights: new Lights() };
}

/**
 * The loudest of our own quads over a stretch of the fake night's busiest mode (every skill,
 * flash and chain), with the boss up or not. No enemies, so no state marks and no boss body:
 * what is measured is ours alone.
 */
function ownLoudest(bossPhase: number): number {
  const { r, fx, probe, lights } = rig();
  const run = createFakeRun('all', 0, 0);
  const events: RunEvent[] = [];
  let loudest = 0;
  for (let f = 0; f < 240; f++) {
    run.step(1 / 30);
    if (f % 40 === 0) run.chainNow(f % 80 === 0);
    const n = run.drainEvents(events);
    fx.onEvents(events, n);
    fx.update(1 / 30);
    const view: RunView = {
      ...run.view,
      bossPhase,
      telegraphs: [],
      enemies: { ...run.view.enemies, count: 0 },
    };
    probe.max = 0;
    const frame = r.beginFrame(f / 30, 1 / 30);
    lights.points.length = 0;
    frame.lights = lights;
    fx.draw(frame, r.camera, view, 1);
    r.endFrame();
    loudest = Math.max(loudest, probe.max);
  }
  return loudest;
}

describe('at the Bell-Eater, its warnings out-shout our own marks', () => {
  it('outside the boss fight our marks are as loud as they were (the ceiling is off)', () => {
    expect(ownLoudest(0)).toBeGreaterThan(BOSS_OWN_LOUD * 1.5);
  });

  it('while it is up, none of our quads is louder than BOSS_OWN_LOUD', () => {
    expect(ownLoudest(1)).toBeLessThanOrEqual(BOSS_OWN_LOUD + 1e-4);
    expect(ownLoudest(2)).toBeLessThanOrEqual(BOSS_OWN_LOUD + 1e-4);
  });

  it('its warnings keep their full voice: each is at least half again as loud as ours', () => {
    const { r, fx, probe, lights } = rig();
    const run = createFakeRun('ground', 0);
    const base: RunView = { ...run.view, bossPhase: 1, ground: [], actors: [] };
    let f = 0;
    for (const kind of ['cleave', 'slam', 'charge', 'toll'] as const) {
      for (const t of [0.2, 0.6, 0.95]) {
        const tel: Telegraph = {
          id: 1,
          enemyId: 1,
          kind,
          x: 4,
          z: 3,
          yaw: 0.5,
          r: 3.8,
          arc: kind === 'cleave' ? Math.PI / 3 : Math.PI * 2,
          len: kind === 'charge' ? 14 : 0,
          t,
          grow: 0,
        };
        fx.update(1 / 60);
        probe.max = 0;
        const frame = r.beginFrame(f / 60, 1 / 60);
        lights.points.length = 0;
        frame.lights = lights;
        fx.draw(frame, r.camera, { ...base, telegraphs: [tel] }, 1);
        r.endFrame();
        f++;
        expect(probe.max, `${kind} at ${t}`).toBeGreaterThan(BOSS_OWN_LOUD * 1.5);
      }
    }
  });
});
