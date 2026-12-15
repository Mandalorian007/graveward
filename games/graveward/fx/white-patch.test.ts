/**
 * No volley of our own white sparks may pile into one patch (w11: at 5:00 on a Lamplighter night
 * a burst of crits on a packed crowd threw hundreds of bright sparks onto one spot, and bloom
 * made it a white blot that hid the dead under it). Sparks near a recent burst share
 * `WHITE_SPOT_MAX` particles; bursts apart from each other each get theirs.
 */
import { type EmitParams, ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import type { RunEvent, RunView } from '../rules/types';
import { createFakeRun } from './fake-view';
import { createFxOn, WHITE_SPOT_MAX, WHITE_SPOT_R } from './index';

interface Burst {
  f: number;
  x: number;
  z: number;
  n: number;
  white: boolean;
}

/** Runs `frames` frames of events and records every particle emit fx makes. */
function record(frames: number, events: (f: number) => RunEvent[]): Burst[] {
  const r = new Renderer(fakeRendererGpu(createFakeDevice()));
  const particles = new ParticleSystem(r, { space: 'world', capacity: 8192, blend: 'additive' });
  const out: Burst[] = [];
  let frame = 0;
  const emit = particles.emit.bind(particles);
  particles.emit = (p: EmitParams, n?: number) => {
    const c = p.colorStart as ArrayLike<number> | undefined;
    // Our whites are bone, silver, storm and shard light: all three channels high and close.
    const white = !!c && Math.min(c[0]!, c[1]!, c[2]!) > 0.6 * Math.max(c[0]!, c[1]!, c[2]!);
    out.push({ f: frame, x: p.x, z: p.z ?? 0, n: n ?? 1, white });
    emit(p, n ?? 1);
  };
  const fx = createFxOn(r, particles);
  r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
  r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
  const run = createFakeRun('ground', 0);
  const v: RunView = { ...run.view, ground: [], actors: [] };
  const lights = new Lights();
  for (let f = 0; f < frames; f++) {
    frame = f;
    const ev = events(f);
    fx.onEvents(ev, ev.length);
    fx.update(1 / 60);
    const fr = r.beginFrame(f / 60, 1 / 60);
    lights.points.length = 0;
    fr.lights = lights;
    fx.draw(fr, r.camera, v, 1);
    r.endFrame();
  }
  fx.dispose();
  return out;
}

const crit = (x: number, z: number): RunEvent => ({
  type: 'hit',
  enemyId: 1,
  x,
  z,
  amount: 40,
  crit: true,
  skill: null,
});

/** The most white particles thrown within `WHITE_SPOT_R` of (x, z) in any 18 frames (0.3 s). */
function worstPatch(bursts: Burst[], x: number, z: number): number {
  let worst = 0;
  const last = bursts.reduce((m, b) => Math.max(m, b.f), 0);
  for (let f0 = 0; f0 <= last; f0++) {
    let n = 0;
    for (const b of bursts) {
      if (!b.white || b.f < f0 || b.f >= f0 + 18) continue;
      if (Math.hypot(b.x - x, b.z - z) < WHITE_SPOT_R) n += b.n;
    }
    worst = Math.max(worst, n);
  }
  return worst;
}

describe('white-patch budget', () => {
  it('holds a volley of crits on one spot to the budget', () => {
    // 40 crits a frame for 10 frames on a 1 m cluster: unguarded, 4800 bright sparks.
    const bursts = record(30, (f) =>
      f < 10
        ? Array.from({ length: 40 }, (_, i) => crit(4 + (i % 5) * 0.2, 2 + (i % 3) * 0.3))
        : [],
    );
    expect(bursts.some((b) => b.white)).toBe(true);
    expect(worstPatch(bursts, 4.4, 2.3)).toBeLessThanOrEqual(WHITE_SPOT_MAX * 2);
  });

  it('still gives one crit its whole burst', () => {
    const bursts = record(4, (f) => (f === 0 ? [crit(0, 6)] : []));
    const sparks = bursts.filter((b) => b.white).reduce((s, b) => s + b.n, 0);
    expect(sparks).toBe(12);
  });

  it('lets crits far apart each have theirs', () => {
    const at = [-8, -4, 0, 4, 8];
    const bursts = record(4, (f) => (f === 0 ? at.map((x) => crit(x, 8)) : []));
    for (const x of at) expect(worstPatch(bursts, x, 8)).toBe(12);
  });
});
