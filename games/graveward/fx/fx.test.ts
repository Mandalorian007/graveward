import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { HERO_HEX } from '../art/palette';
import { SKILLS } from '../content/skills';
import { botChoice, botInput } from '../rules/bot';
import { createSim } from '../rules/run';
import type { RunEvent, RunInput, RunView, SkillId, Telegraph } from '../rules/types';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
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
    // 21: the pool under the hero is its own draw, after the glow.
    expect(maxDraws).toBeLessThanOrEqual(21);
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
      expect(s.r.stats.drawCalls).toBeLessThanOrEqual(21);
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
    // Events before the first draw: there is no view yet.
    const early: RunEvent[] = [
      {
        type: 'chain',
        chainId: 'c',
        from: 'coffin-nails',
        to: 'hearse-wheel',
        name: 'x',
        x: 1,
        z: 1,
        sx: 0,
        sz: 0,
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
        sx: 0,
        sz: 0,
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
        sx: 0,
        sz: 0,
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
  });

  it("uses no Warden red (his cloak's) and no pale gold (the UI's)", () => {
    const gold = hsv(hex(UI_GOLD));
    const red = hsv(hex(HERO_HEX.cloak));
    for (const [name, c] of Object.entries(NEUTRAL)) {
      const n = hsv(c);
      // Near-white and near-black have no hue to speak of.
      if (n.s < 0.12 || n.v < 0.2) continue;
      const dr = Math.abs(n.h - red.h);
      expect(Math.min(dr, 360 - dr), `${name} is the Warden's red`).toBeGreaterThan(20);
      if (n.s > 0.3) {
        const d = Math.abs(n.h - gold.h);
        expect(Math.min(d, 360 - d), `${name} against UI gold`).toBeGreaterThan(15);
      }
    }
    // A landed blow's flash is close to white; what is still coming is `WARN` (warn-hue.test).
    expect(hsv(NEUTRAL.danger).s).toBeLessThan(0.15);
  });

  it('gives the shader one silhouette per state', () => {
    expect(GLOW_WGSL).toContain('gw_lozenge');
    expect(GLOW_WGSL).toContain('case 7u');
  });

  it('has the two warning shapes: a filled sector and a filled lane', () => {
    expect(GLOW_WGSL).toContain('case 8u');
    expect(GLOW_WGSL).toContain('case 9u');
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
    // Names the rules no longer emit are gone, and a part is only known under its own skill.
    expect(actorDraw('coffin-nails', 'nail-fall')).toBe('default');
    expect(actorDraw('passing-bell', 'knell')).toBe('default');
    expect(actorDraw('coffin-nails', 'raven')).toBe('default');
    expect(actorDraw('hearse-wheel', 'wheel-leap')).toBe('wheel');
    expect(actorDraw('ossuary-choir', 'ring')).toBe('toll');
  });

  it('lists parts for every skill', () => {
    for (const id of Object.keys(SKILLS)) {
      expect(EXPECTED_PARTS[id as SkillId]).toBeDefined();
    }
  });
});

describe('fx on the real rules', () => {
  /** A night played by the bot (its life topped up so it reaches any hour), drawn as it goes. */
  const play = (
    seed: number,
    seconds: number,
    drawFrom: number,
    seen: { parts: Set<string>; tel: Set<string>; sfx: Set<string>; rage: boolean },
  ) => {
    const s = setup();
    const sim = createSim({ seed, classId: 'warden' });
    const run = sim.run;
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const events: RunEvent[] = [];
    const lights = new Lights();
    let stays = 2;
    let maxDraws = 0;
    const steps = Math.round(seconds * 60);
    for (let f = 0; f < steps; f++) {
      const p = run.pending;
      if (p) {
        if (p.kind === 'ended') break;
        if (p.kind === 'dawn' && stays-- > 0) run.choose({ kind: 'stay' });
        else {
          const c = botChoice(run);
          if (!c) break;
          run.choose(c);
        }
        continue;
      }
      sim.w.hero.hp = sim.w.hero.hpMax;
      run.step(botInput(run, input), 1 / 60);
      const n = run.drainEvents(events);
      const v = run.view;
      for (const a of v.actors) seen.parts.add(`${a.skill}/${a.part}`);
      for (const t of v.telegraphs) seen.tel.add(t.kind);
      for (const x of v.shrineFx) seen.sfx.add(x.kind);
      if (v.bossPhase >= 2) seen.rage = true;
      if (f < drawFrom * 60 || f % 2) continue;
      s.fx.onEvents(events, n);
      s.fx.update(1 / 30);
      s.particles.update(1 / 30);
      const frame = s.r.beginFrame(f / 60, 1 / 30);
      lights.points.length = 0;
      frame.lights = lights;
      s.fx.draw(frame, s.r.camera, v, 1);
      s.r.endFrame();
      maxDraws = Math.max(maxDraws, s.r.stats.drawCalls);
      expect(s.fx.stats.lights).toBeLessThanOrEqual(FX_LIGHTS);
      expect(s.fx.stats.dropped).toBe(0);
      expect(s.fx.stats.emits).toBeLessThanOrEqual(MAX_EMITS);
    }
    expect(s.fake.errors).toEqual([]);
    expect(maxDraws).toBeGreaterThan(0);
    expect(maxDraws).toBeLessThanOrEqual(21);
    s.fx.dispose();
  };

  it('draws a real night to the boss and past dawn inside every budget, and knows every part', () => {
    const seen = {
      parts: new Set<string>(),
      tel: new Set<string>(),
      sfx: new Set<string>(),
      rage: false,
    };
    // The whole night is stepped; the frames from the first elite on are drawn. Two nights share
    // the proof: with spawn fronts (w13) the Bell-Eater shows only some of his warnings on any one
    // bot night (seed 1: slam and no toll; seed 3: toll and slam), so one seed no longer shows
    // every kind. Seeds 1 and 3 together show all of them, and seed 3 adds its own parts.
    play(1, 700, 140, seen);
    play(3, 700, 140, seen);
    // Every part the rules put in the view has a renderer of its own: nothing falls to the default.
    expect(seen.parts.size).toBeGreaterThan(3);
    for (const sp of seen.parts) {
      const [skill, part] = sp.split('/') as [SkillId, string];
      expect(actorDraw(skill, part), sp).not.toBe('default');
    }
    // The nights showed fx the knight's cleave and all three of the boss's warnings, and its rage,
    // and the 'rise' marks that warn the scripted surround at 5:45 (w13 fronts). The fake danger
    // run below covers every kind as well.
    for (const k of ['charge', 'cleave', 'slam', 'toll', 'rise']) {
      expect(seen.tel.has(k), k).toBe(true);
    }
    expect(seen.rage).toBe(true);
  }, 240_000);
});

describe('warnings, shrines and the boss', () => {
  it('draws every warning kind, both shrine gifts and the enraged boss within the budgets', () => {
    const s = setup();
    const run = createFakeRun('danger', 0);
    const events: RunEvent[] = [];
    const lights = new Lights();
    const kinds = new Set<string>();
    const gifts = new Set<string>();
    let rage = false;
    let quiet = Number.POSITIVE_INFINITY;
    let loud = 0;
    for (let f = 0; f < 60 * 21; f++) {
      run.step(1 / 60);
      run.drainEvents(events);
      frameOf(s, run.view, events, lights, f);
      for (const t of run.view.telegraphs) kinds.add(t.kind);
      for (const x of run.view.shrineFx) gifts.add(x.kind);
      if (run.view.bossPhase >= 2) rage = true;
      quiet = Math.min(quiet, s.fx.stats.instances);
      loud = Math.max(loud, s.fx.stats.instances);
      expect(s.r.stats.drawCalls).toBeLessThanOrEqual(20);
      expect(lights.points.length).toBeLessThanOrEqual(FX_LIGHTS);
      expect(s.fx.stats.dropped).toBe(0);
    }
    expect([...kinds].sort()).toEqual([
      'charge',
      'cleave',
      'earth',
      'rise',
      'slam',
      'stone',
      'toll',
    ]);
    expect([...gifts].sort()).toEqual(['arc', 'beam']);
    expect(rage).toBe(true);
    expect(loud).toBeGreaterThan(quiet);
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });

  it('draws a warning as a soot back, a filled shape and an outline on top, and nothing once gone', () => {
    const s = setup();
    const run = createFakeRun('ground', 0);
    const lights = new Lights();
    const tel: Telegraph = {
      id: 1,
      enemyId: 1,
      kind: 'cleave',
      x: 2,
      z: 2,
      yaw: 0.5,
      r: 3.8,
      arc: Math.PI / 3,
      len: 0,
      t: 0.5,
      grow: 0,
    };
    const base: RunView = { ...run.view, ground: [], telegraphs: [] };
    frameOf(s, base, [], lights, 0);
    expect(s.fx.stats.instances).toBe(0);
    for (const kind of ['cleave', 'slam', 'charge'] as const) {
      tel.kind = kind;
      tel.len = kind === 'charge' ? 14 : 0;
      frameOf(s, { ...base, telegraphs: [tel] }, [], lights, 1);
      // The soot back, the filled shape, and its outline once more over the crowd, drawn as
      // lines (wave 14 overdraw): a circle's is 32 strips at this size, a 120° cleave's is its
      // rim in 13 strips and its two sides, a charge lane's is its two edges and its two ends.
      expect(s.fx.stats.instances, kind).toBe(kind === 'slam' ? 34 : kind === 'cleave' ? 17 : 6);
    }
    frameOf(s, base, [], lights, 2);
    expect(s.fx.stats.instances).toBe(0);
    expect(s.fake.errors).toEqual([]);
    s.fx.dispose();
  });

  it('starts a chain arc where the rules say the blow came from', () => {
    const s = setup();
    const run = createFakeRun('ground', 0);
    const lights = new Lights();
    const base: RunView = { ...run.view, ground: [] };
    const chain: RunEvent = {
      type: 'chain',
      chainId: 'c',
      from: 'coffin-nails',
      to: 'hearse-wheel',
      name: 'x',
      x: 6,
      z: 0,
      sx: -6,
      sz: 0,
      first: true,
    };
    frameOf(s, base, [chain], lights, 0);
    expect(s.fx.stats.chains).toBe(1);
    // Whole from its first frame: twelve link segments, the ring where the link leaves, the
    // ring at the target, and the spent mark there (Pinned: a nail through a ring, two quads).
    expect(s.fx.stats.instances).toBe(16);
    // The first chain of the night is the one the night holds still for.
    expect(s.fx.feel.hold(1 / 60)).toBe(true);
    s.fx.dispose();
  });
});

describe('chainState', () => {
  it('names the state the source leaves and the target uses', () => {
    expect(chainState('coffin-nails', 'hearse-wheel')).toBe('pinned');
    expect(chainState('gravediggers-arc', 'grasping-plot')).toBe('grave');
  });
});
