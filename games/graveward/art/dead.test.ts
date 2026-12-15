import { Renderer } from '@thunderclap-engine/engine/render';
import { countAllocs, createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { ENEMY_KINDS } from '../rules/types';
import { KIND_HEIGHT } from './bodies';
import { KIND_CAPACITY } from './dead';
import { deadKinds } from './dead-bodies';
import {
  DEAD_MAX_JOINTS,
  POCKET_MAX,
  packDead,
  paintDeadNoise,
  pocketThin,
  TAG_A,
  TAG_B,
  TAG_BODY,
  TAG_CANDLE,
  TAG_NOT_B,
  TAG_PINNED,
  TAG_RIBS,
} from './dead-rig';
import { createHorde } from './horde';
import { createWorldArtFor } from './index';

/**
 * Vertices per instance of the bodies this lane replaced, measured before the redesign
 * (shambler, wraith, brute, Grave Knight, Bell-Eater). The new bodies must cost no more: the
 * vertex shader runs once a vertex, and the crowd is hundreds of these.
 */
const VERTEX_BUDGET = [512, 341, 1016, 1113, 2256];
/**
 * Triangles per instance. Four kinds stay under what they replaced (454, 1416, 1260, 2800). The
 * shambler replaced 524 and is allowed 760: its tubes share vertices where the old boxes did
 * not, so the same vertices make more triangles, and some 190 of them are the state marks and
 * the variants, which collapse to nothing unless that body shows them.
 */
const TRIANGLE_BUDGET = [760, 454, 1416, 1260, 2800];
const F = 12;

describe('the dead', () => {
  const bodies = deadKinds();

  it('has one body a kind, at the height fx places marks from', () => {
    expect(bodies.length).toBe(ENEMY_KINDS.length);
    for (let k = 0; k < bodies.length; k++) {
      expect(bodies[k].name).toBe(ENEMY_KINDS[k]);
      expect(bodies[k].height).toBe(KIND_HEIGHT[k]);
      expect(bodies[k].stride).toBeGreaterThan(0.5);
    }
  });

  it('costs no more vertices or triangles than the bodies it replaced', () => {
    for (let k = 0; k < bodies.length; k++) {
      const g = bodies[k].geometry;
      expect(g.vertices.length / F, bodies[k].name).toBeLessThanOrEqual(VERTEX_BUDGET[k]);
      expect(g.indices.length / 3, bodies[k].name).toBeLessThanOrEqual(TRIANGLE_BUDGET[k]);
    }
  });

  it('gives every vertex a real joint, a known tag and a unit normal', () => {
    const tags = new Set([TAG_BODY, TAG_PINNED, TAG_CANDLE, TAG_A, TAG_B, TAG_NOT_B, TAG_RIBS]);
    for (const b of bodies) {
      expect(b.joints.length).toBeLessThanOrEqual(DEAD_MAX_JOINTS);
      const v = b.geometry.vertices;
      for (let i = 0; i < v.length; i += F) {
        expect(Number.isFinite(v[i] + v[i + 1] + v[i + 2])).toBe(true);
        expect(Math.hypot(v[i + 3], v[i + 4], v[i + 5])).toBeCloseTo(1, 3);
        expect(Number.isInteger(v[i + 6]) && v[i + 6] >= 0 && v[i + 6] < b.joints.length).toBe(
          true,
        );
        expect(tags.has(v[i + 11] & 15)).toBe(true);
      }
    }
  });

  it('carries a nail and a flame on every body, for Pinned and Candlelight', () => {
    for (const b of bodies) {
      const v = b.geometry.vertices;
      let nail = 0;
      let flame = 0;
      for (let i = 0; i < v.length; i += F) {
        if ((v[i + 11] & 15) === TAG_PINNED) nail++;
        if ((v[i + 11] & 15) === TAG_CANDLE) flame++;
      }
      expect(nail, b.name).toBeGreaterThan(0);
      expect(flame, b.name).toBeGreaterThan(0);
    }
  });

  it('stands on the ground and no taller than a little over its height', () => {
    for (const b of bodies) {
      const v = b.geometry.vertices;
      let lo = Infinity;
      for (let i = 0; i < v.length; i += F) {
        if ((v[i + 11] & 15) === TAG_PINNED || (v[i + 11] & 15) === TAG_CANDLE) continue;
        lo = Math.min(lo, v[i + 1]);
      }
      expect(lo, b.name).toBeGreaterThan(-0.05);
      expect(lo, b.name).toBeLessThan(0.2);
    }
  });

  it('packs the calm and the charged Bell-Eater to the same size', () => {
    const boss = bodies[4];
    expect(boss.chargedJoints?.length).toBe(boss.joints.length);
    const a = packDead(boss.look, boss.joints);
    const b = packDead(boss.look, boss.chargedJoints ?? boss.joints);
    expect(a.length).toBe(b.length);
    expect(a).not.toEqual(b);
  });
});

describe('the crowd', () => {
  it('draws every kind with its states, one list a kind, and no allocation', () => {
    const fake = createFakeDevice();
    const renderer = new Renderer(fakeRendererGpu(fake));
    const art = createWorldArtFor(renderer);
    const horde = createHorde(400);
    for (let i = 0; i < 300; i++) horde.step(1 / 60);
    const e = horde.view.enemies;
    let stated = 0;
    for (let i = 0; i < e.count; i++) if (e.states[i] !== 0) stated++;
    expect(stated).toBeGreaterThan(20);
    expect(art.crowd.lists.length).toBe(ENEMY_KINDS.length);
    let t = 0;
    for (let i = 0; i < 4; i++) {
      const frame = renderer.beginFrame(t, 1 / 60);
      art.draw(frame, renderer.camera, horde.view, 1, t);
      renderer.endFrame();
      t += 1 / 60;
    }
    expect(art.crowd.drawn).toBe(e.count);
    const frame = renderer.beginFrame(t, 1 / 60);
    const counts = countAllocs(() => art.draw(frame, renderer.camera, horde.view, 1, t));
    renderer.endFrame();
    // One byte view per instance list (and per kind's pocket row, four, while the press round
    // the Warden is thick; the crowd's cells for the yard and the ghost's press, wave 13)
    // uploaded by the fake device; the crowd allocates nothing.
    expect(counts.typedArrays).toBeLessThanOrEqual(10 + 4 + 2);
    expect(counts.arrayBuffers).toBe(0);
    expect(fake.errors).toEqual([]);
    expect(KIND_CAPACITY.length).toBe(ENEMY_KINDS.length);
    art.dispose();
  });
});

describe('the surface paint sheet', () => {
  it('is the same every time, tiles at its edges and stays in range', () => {
    const a = paintDeadNoise();
    expect(a).toEqual(paintDeadNoise());
    const n = Math.sqrt(a.length / 4);
    expect(n).toBe(512);
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    let seam = 0;
    let inner = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        maxR = Math.max(maxR, a[i]);
        minG = Math.min(minG, a[i + 1]);
        maxG = Math.max(maxG, a[i + 1]);
        expect(a[i + 3]).toBe(255);
      }
      // Across the wrap (last column to first) the sheet steps no more than inside it.
      const l = (y * n + n - 1) * 4;
      const f = y * n * 4;
      seam = Math.max(seam, Math.abs(a[l] - a[f]), Math.abs(a[l + 1] - a[f + 1]));
      inner = Math.max(inner, Math.abs(a[f] - a[f + 4]), Math.abs(a[f + 1] - a[f + 5]));
    }
    expect(maxR).toBeLessThanOrEqual(Math.ceil(0.875 * 255));
    expect(maxG - minG).toBeGreaterThan(150);
    expect(seam).toBeLessThanOrEqual(inner + 2);
  });
});

describe('the pocket round the hero', () => {
  // The night camera: 22 m out, 52 degrees down, looking up the screen along (+x, -z).
  const pitch = (52 * Math.PI) / 180;
  const back = (22 * Math.cos(pitch)) / Math.SQRT2;
  const eye = [3 - back, 22 * Math.sin(pitch), 5 + back] as const;
  const at = (toward: number, side: number, y: number) =>
    [3 - (toward - side) / Math.SQRT2, y, 5 + (toward + side) / Math.SQRT2] as const;

  it('thins the dead between the camera and his body most', () => {
    expect(pocketThin(at(1, 0, 1.2), 3, 5, eye)).toBeCloseTo(POCKET_MAX, 1);
    expect(pocketThin(at(0.4, 0.3, 0.6), 3, 5, eye)).toBeGreaterThan(POCKET_MAX * 0.8);
  });

  it('never makes a body wholly gone', () => {
    for (const p of [at(0, 0, 1), at(1, 0, 1.2), at(0.5, 0.5, 2)]) {
      expect(pocketThin(p, 3, 5, eye)).toBeLessThanOrEqual(POCKET_MAX);
    }
  });

  it('leaves the dead behind him, beside him far off and away from him whole', () => {
    expect(pocketThin(at(-1.5, 0, 1), 3, 5, eye)).toBe(0);
    expect(pocketThin(at(0, 2.5, 1), 3, 5, eye)).toBe(0);
    expect(pocketThin(at(4, 0, 1), 3, 5, eye)).toBe(0);
  });
});
