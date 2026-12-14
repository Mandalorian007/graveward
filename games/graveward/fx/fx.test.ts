import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../content/skills';
import type { RunEvent, RunView, SkillId } from '../rules/types';
import { STATE_COLOR } from '../rules/types';
import { chainState } from './chain';
import { createFakeRun, FAKE_MODES } from './fake-view';
import { GLOW_WGSL } from './glow';
import { createFxOn, FX_LIGHTS, MAX_EMITS } from './index';
import { NEUTRAL } from './palette';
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

/** One drawn frame: events in, a fixed step, then the draw. */
function frameOf(
  s: ReturnType<typeof setup>,
  view: RunView,
  events: readonly RunEvent[],
  lights: Lights,
  f: number,
) {
  s.fx.onEvents(events, events.length);
  s.fx.update(1 / 60);
  s.particles.update(1 / 60);
  const frame = s.r.beginFrame(f / 60, 1 / 60);
  lights.points.length = 0;
  frame.lights = lights;
  s.fx.draw(frame, s.r.camera, view, 1);
  s.r.endFrame();
}

describe('fx under load', () => {
  it('holds the draw, light and batch budgets with 500 dead in every state at once', () => {
    const s = setup();
    const run = createFakeRun('all', 500);
    const e = run.view.enemies;
    for (let i = 0; i < e.count; i++) e.states[i] = 15;
    const events: RunEvent[] = [];
    const lights = new Lights();
    for (let f = 0; f < 120; f++) {
      run.step(1 / 60);
      run.drainEvents(events);
      for (let i = 0; i < e.count; i++) e.states[i] = 15;
      frameOf(s, run.view, events, lights, f);
      expect(s.r.stats.drawCalls).toBeLessThanOrEqual(20);
      expect(lights.points.length).toBeLessThanOrEqual(FX_LIGHTS);
      expect(s.fx.stats.lights).toBeLessThanOrEqual(FX_LIGHTS);
      expect(s.fx.stats.dropped).toBe(0);
    }
    expect(e.count).toBe(500);
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });

  it('draws an empty night, and events with no view yet, without errors', () => {
    const s = setup();
    const run = createFakeRun('ground', 0);
    const v: RunView = {
      ...run.view,
      ground: [],
      actors: [],
      shards: { ...run.view.shards, count: 0 },
    };
    expect(v.enemies.count).toBe(0);
    const lights = new Lights();
    // Events before the first draw: there is no view to find a chain's source in yet.
    const early: RunEvent[] = [
      {
        type: 'chain',
        chainId: 'c',
        from: 'coffin-nails',
        to: 'hearse-wheel',
        name: 'x',
        x: 1,
        z: 1,
        first: true,
      },
      { type: 'level', level: 2 },
      { type: 'shard', xp: 1 },
    ];
    frameOf(s, v, early, lights, 0);
    for (let f = 1; f < 90; f++) frameOf(s, v, [], lights, f);
    expect(s.fx.stats.instances).toBe(0);
    expect(s.fx.stats.flashes).toBe(0);
    expect(lights.points.length).toBe(0);
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });

  it('survives a flood of events in one frame and still shows the chain', () => {
    const s = setup();
    const run = createFakeRun('all', 300);
    const lights = new Lights();
    const flood: RunEvent[] = [
      {
        type: 'chain',
        chainId: 'c',
        from: 'coffin-nails',
        to: 'hearse-wheel',
        name: 'x',
        x: 4,
        z: 2,
        first: false,
      },
    ];
    for (let i = 0; i < 2000; i++) {
      const x = Math.sin(i) * 10;
      const z = Math.cos(i * 1.7) * 10;
      flood.push({ type: 'hit', enemyId: i, x, z, amount: 5, crit: i % 2 === 0, skill: null });
      flood.push({ type: 'kill', enemyId: i, kind: 'shambler', x, z });
      flood.push({ type: 'state', enemyId: i, state: 'pinned', x, z });
    }
    run.step(1 / 60);
    frameOf(s, run.view, flood, lights, 0);
    // The kills and crits fill only their own pool: the chain is still there.
    expect(s.fx.stats.chains).toBe(1);
    expect(s.fx.stats.emits).toBeLessThanOrEqual(MAX_EMITS);
    expect(s.fx.stats.dropped).toBe(0);
    expect(s.r.stats.drawCalls).toBeLessThanOrEqual(20);
    expect(lights.points.length).toBeLessThanOrEqual(FX_LIGHTS);
    // Far more chains than the pool holds: the newest win, nothing overflows.
    const chains: RunEvent[] = [];
    for (let i = 0; i < 500; i++) {
      chains.push({
        type: 'chain',
        chainId: 'c',
        from: 'vigil-candles',
        to: 'passing-bell',
        name: 'x',
        x: Math.sin(i) * 8,
        z: Math.cos(i) * 8,
        first: i % 3 === 0,
      });
    }
    frameOf(s, run.view, chains, lights, 1);
    expect(s.fx.stats.chains).toBeGreaterThan(0);
    expect(s.fx.stats.chains).toBeLessThanOrEqual(48);
    expect(s.fx.stats.dropped).toBe(0);
    expect(lights.points.length).toBeLessThanOrEqual(FX_LIGHTS);
    // Every flash ends: two quiet seconds later none is alive.
    for (let f = 2; f < 200; f++) frameOf(s, run.view, [], lights, f);
    expect(s.fx.stats.flashes).toBe(0);
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });

  it('gives back every GPU buffer it made when disposed, run after run', () => {
    const s = setup();
    const live = () => s.fake.buffers.filter((b) => !b.destroyed).length;
    const run = createFakeRun('all', 300);
    const events: RunEvent[] = [];
    const lights = new Lights();
    const night = (fx: ReturnType<typeof createFxOn>) => {
      for (let f = 0; f < 30; f++) {
        run.step(1 / 60);
        fx.onEvents(events, run.drainEvents(events));
        fx.update(1 / 60);
        const frame = s.r.beginFrame(f / 60, 1 / 60);
        lights.points.length = 0;
        frame.lights = lights;
        fx.draw(frame, s.r.camera, run.view, 1);
        s.r.endFrame();
      }
      fx.dispose();
    };
    night(s.fx);
    const after = live();
    for (let k = 0; k < 3; k++) night(createFxOn(s.r, s.particles));
    expect(live()).toBe(after);
    expect(s.fake.errors).toEqual([]);
  });
});

describe('the state language', () => {
  // Hue (degrees), saturation and value of a linear rgb triple, measured as displayed (sRGB).
  const hsv = (c: ArrayLike<number>) => {
    const r = c[0]! ** (1 / 2.2);
    const g = c[1]! ** (1 / 2.2);
    const b = c[2]! ** (1 / 2.2);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h =
      d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: max > 0 ? d / max : 0, v: max };
  };
  const hex = (s: string) =>
    [1, 3, 5].map((i) => (Number.parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2);

  it('keeps every neutral fx colour clear of the four state hues', () => {
    const states = Object.values(STATE_COLOR).map((c) => hsv(hex(c)));
    // The states themselves are saturated and bright; that is what makes them a language.
    for (const st of states) {
      expect(st.s).toBeGreaterThan(0.5);
      expect(st.v).toBeGreaterThan(0.8);
    }
    for (const [name, c] of Object.entries(NEUTRAL)) {
      const n = hsv(c);
      // A pale tint or a dark material (coffin wood, earth) cannot pass for a state mark. Anything
      // bright and coloured must sit well away from all four hues.
      if (n.s < 0.3 || n.v < 0.35) continue;
      for (const st of states) {
        const d = Math.abs(n.h - st.h);
        expect(Math.min(d, 360 - d), `${name} against a state hue`).toBeGreaterThan(25);
      }
    }
    // The palest of them still must not be a washed-out state: storm violet is the closest call.
    const storm = hsv(NEUTRAL.storm);
    const pinned = hsv(hex(STATE_COLOR.pinned));
    expect(Math.abs(storm.h - pinned.h)).toBeGreaterThan(25);
  });

  it('gives the shader one silhouette per state', () => {
    expect(GLOW_WGSL).toContain('gw_lozenge');
    expect(GLOW_WGSL).toContain('case 7u');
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
