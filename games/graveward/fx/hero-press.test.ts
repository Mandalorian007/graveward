/**
 * The late-night press (wave 13): at 8:30 and after, inside a thick crowd, our own sparks,
 * streaks, flashes and pools hid the hero, though the dead no longer did. Under a press our own
 * effects within `NEAR_R0` of him step back (hero.ts `PRESS_LOUD`); the dead's warnings and what
 * bit him keep their voice.
 */
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import type { RunEvent, RunView, Telegraph } from '../rules/types';
import { createBasis } from './batch';
import { createFakeRun } from './fake-view';
import { HeroProbe, NEAR_R0, PRESS_LOUD, pressOf } from './hero';
import { logSeen, night, SHARE_MEAN } from './hero-night';
import { createFxOn } from './index';

/** The loudest additive quad within `NEAR_R0` of the hero (at the origin) this frame. */
class NearLoudest extends HeroProbe {
  max = 0;
  /** The loudest anywhere (the warnings test: a lane's centre may stand off from him). */
  any = 0;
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
      if (l > this.any) this.any = l;
      if (l > this.max && Math.hypot(m[3]!, m[11]!) < NEAR_R0) this.max = l;
    }
    super.add(m, tint, prm, onTop, dark, veil);
  }
}

function rig(press: number) {
  const r = new Renderer(fakeRendererGpu(createFakeDevice()));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 4096, blend: 'additive' });
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
  const probe = new NearLoudest(createBasis());
  fx.setProbe(probe);
  fx.setPress(press >= 0, Math.max(0, press));
  return { r, fx, probe, lights: new Lights() };
}

/**
 * Every skill, flash and chain of the fake night's busiest mode with no enemies (what is
 * measured is ours alone), at a forced press: the loudest quad near him, and our particles.
 */
const hit: RunEvent = {
  type: 'hit',
  enemyId: 1,
  x: 0.8,
  z: 0.4,
  amount: 40,
  crit: true,
  skill: null,
};

function own(press: number) {
  const { r, fx, probe, lights } = rig(press);
  const run = createFakeRun('all', 0, 0);
  const events: RunEvent[] = [];
  let loudest = 0;
  let parts = 0;
  let near = 0;
  for (let f = 0; f < 240; f++) {
    run.step(1 / 30);
    if (f % 40 === 0) run.chainNow(f % 80 === 0);
    // What bit him is not ours (it keeps its voice, tested below): leave it out here.
    let n = 0;
    const got = run.drainEvents(events);
    for (let i = 0; i < got; i++) if (events[i]!.type !== 'hurt') events[n++] = events[i]!;
    fx.onEvents(events, n);
    // A crit beside him every tenth of a second: the white sparks and stars of a press.
    if (f % 3 === 0) fx.onEvents([hit], 1);
    fx.update(1 / 30);
    const view: RunView = {
      ...run.view,
      bossPhase: 0,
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
    parts += fx.stats.ownParts;
    near += fx.stats.nearParts;
  }
  fx.dispose();
  return { loudest, parts, near };
}

describe('in a late-night press, our own fx step back from the hero', () => {
  it('the press counts the risen dead round him: none below 8, all of it at 20', () => {
    expect(pressOf(6)).toBe(0);
    expect(pressOf(14)).toBeCloseTo(0.5, 5);
    expect(pressOf(24)).toBe(1);
  });

  it('with no press our marks near him are as loud as they were', () => {
    expect(own(0).loudest).toBeGreaterThan(PRESS_LOUD * 1.5);
    // (The rule off measures the same: the press is what changes it.)
    expect(own(-1).loudest).toBeGreaterThan(PRESS_LOUD * 1.5);
  });

  it('at full press nothing of ours within 2.5 m of him is louder than PRESS_LOUD', () => {
    expect(own(1).loudest).toBeLessThanOrEqual(PRESS_LOUD + 1e-4);
  });

  it('at full press our particles near him are cut to well under half', () => {
    const off = own(0);
    const on = own(1);
    expect(off.near).toBeGreaterThan(100);
    expect(on.near).toBeLessThan(off.near * 0.4);
  });

  it('the dead’s warnings beside him keep their full voice at full press', () => {
    const { r, fx, probe, lights } = rig(1);
    const run = createFakeRun('ground', 0);
    const base: RunView = { ...run.view, ground: [], actors: [] };
    let f = 0;
    for (const kind of ['cleave', 'slam', 'charge'] as const) {
      for (const t of [0.2, 0.6, 0.95]) {
        const tel: Telegraph = {
          id: 1,
          enemyId: 1,
          kind,
          x: 1.2,
          z: 0.6,
          yaw: 0.5,
          r: 1.6,
          arc: kind === 'cleave' ? Math.PI / 2 : Math.PI * 2,
          len: kind === 'charge' ? 6 : 0,
          t,
          grow: 0,
        };
        fx.update(1 / 60);
        probe.any = 0;
        const frame = r.beginFrame(f / 60, 1 / 60);
        lights.points.length = 0;
        frame.lights = lights;
        fx.draw(frame, r.camera, { ...base, telegraphs: [tel] }, 1);
        r.endFrame();
        f++;
        expect(probe.any, `${kind} at ${t}`).toBeGreaterThan(PRESS_LOUD * 1.5);
      }
    }
    fx.dispose();
  });

  it('a blow that bit him keeps its full voice at full press', () => {
    const { r, fx, probe, lights } = rig(1);
    const run = createFakeRun('ground', 0);
    const view: RunView = { ...run.view, ground: [], actors: [], telegraphs: [] };
    const hurt: RunEvent = {
      type: 'hurt',
      amount: 12,
      by: 'brute',
      attack: 'cleave',
      x: 1.4,
      z: 0.2,
    };
    fx.onEvents([hurt], 1);
    fx.update(1 / 60);
    probe.max = 0;
    const frame = r.beginFrame(0, 1 / 60);
    lights.points.length = 0;
    frame.lights = lights;
    fx.draw(frame, r.camera, view, 1);
    r.endFrame();
    expect(probe.max).toBeGreaterThan(PRESS_LOUD * 1.5);
    fx.dispose();
  });
});

describe('the Lamplighter late at night', () => {
  it('seed 3, 9:05 to 9:30: our fx over him stay under the bound, and step back in a press', () => {
    const late = [['late night', 545, 570]] as const;
    // He stands his ground, so the crowd closes on him: the press the bot's kiting never meets.
    // Seed 3, not 4242 (w14-int): with spawn fronts (w13) the 4242 night brings a thinner crowd
    // to him (press 0.39, and the hush cut his cover only to 0.86 of the unhushed night). Of
    // seeds 1-8 and 4242 standing late, seed 3 is the one with a full press (0.95); the rest
    // stay at 0.4 or under, so this is the night that still holds a press to test the hush in.
    const on = night(3, late, true, 'lamplighter', true, true);
    const off = night(3, late, true, 'lamplighter', false, true);
    expect(on.errors).toEqual([]);
    const a = on.seen[0]!;
    const b = off.seen[0]!;
    logSeen('lamplighter 4242 late, press hush on', a);
    logSeen('lamplighter 4242 late, press hush off', b);
    expect(a.frames).toBeGreaterThan(600);
    expect(a.mean).toBeLessThanOrEqual(SHARE_MEAN);
    // A real press (0.95 on w14-int), and in it: less of ours over him (0.0132 without the
    // hush, 0.0064 with), less round his feet (0.146, 0.115), far fewer particles (12287, 6614).
    // (Written on 4242 before fronts: press 0.65; 0.008 / 0.004; 0.103 / 0.087; 9730 / 5316.)
    expect(a.press).toBeGreaterThan(0.4);
    expect(a.mean).toBeLessThan(b.mean * 0.75);
    expect(a.aroundMean).toBeLessThan(b.aroundMean * 0.95);
    expect(a.nearParts).toBeLessThan(b.nearParts * 0.7);
  }, 240_000);
});
