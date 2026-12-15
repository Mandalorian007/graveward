import { Renderer } from '@thunderclap-engine/engine/render';
import { countAllocs, createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import { createFakeRun } from '../fx/fake-view';
import type { EnemyView } from '../rules/types';
import {
  createOccupancy,
  fillOccupancy,
  OCC_BYTES,
  OCC_CELL,
  OCC_N,
  OCC_WGSL,
  occupied,
} from './occupancy';
import { CLEAR_LOW, createYard, STONE_WGSL } from './yard';

function crowdOf(xs: number[], zs: number[], phase = 1): EnemyView {
  const n = xs.length;
  return {
    count: n,
    id: new Uint32Array(n),
    kind: new Uint8Array(n),
    x: Float32Array.from(xs),
    z: Float32Array.from(zs),
    yaw: new Float32Array(n),
    hp01: new Float32Array(n).fill(1),
    states: new Uint8Array(n),
    phase: new Uint8Array(n).fill(phase),
    phaseT: new Float32Array(n),
    hitT: new Float32Array(n),
  } as unknown as EnemyView;
}

describe('the clearing over the dead (wave 13)', () => {
  it('marks the cells the dead stand in, and only those', () => {
    const o = createOccupancy();
    fillOccupancy(o, crowdOf([9, -14], [3, -12]), [0.45], 0, 0, true);
    expect(occupied(o, 9, 3)).toBe(true);
    expect(occupied(o, -14, -12)).toBe(true);
    // His body and an arm's reach round it, not the cell beyond.
    expect(occupied(o, 9 + 0.45 + OCC_PAD_TEST, 3)).toBe(true);
    expect(occupied(o, 9 + 3 * OCC_CELL, 3)).toBe(false);
    expect(occupied(o, 0, 0)).toBe(false);
    // Out of the grid (more than a screen away) is never marked, and never throws.
    fillOccupancy(o, crowdOf([400], [0]), [0.45], 0, 0, true);
    expect(o.bits.every((w) => w === 0)).toBe(true);
  });

  it('forgets the dying, and clears when off', () => {
    const o = createOccupancy();
    fillOccupancy(o, crowdOf([2], [2], 2), [0.45], 0, 0, true);
    expect(occupied(o, 2, 2)).toBe(false);
    fillOccupancy(o, crowdOf([2], [2]), [0.45], 0, 0, false);
    expect(occupied(o, 2, 2)).toBe(false);
    expect(o.origin[3]).toBe(0);
  });

  it('covers more than a laptop screen round the hero, in a small block', () => {
    expect(OCC_N * OCC_CELL).toBeGreaterThanOrEqual(36);
    expect(OCC_BYTES).toBeLessThanOrEqual(256);
    expect(OCC_WGSL).toContain('@group(1) @binding(0) var<uniform> gwOcc');
    // The stone shader thins only what stands tall over the dead, as round the hero.
    expect(STONE_WGSL).toContain('gw_occ(lands)');
    expect(STONE_WGSL).toContain('crowd * tall');
    expect(CLEAR_LOW).toBeGreaterThan(1.1);
  });

  it('fills from a crowd of 400 without allocating', () => {
    const renderer = new Renderer(fakeRendererGpu(createFakeDevice()));
    const yard = createYard(renderer);
    const run = createFakeRun('all', 400);
    run.step(1 / 60);
    const frame = renderer.beginFrame(0, 1 / 60);
    yard.occupy(run.view.enemies, 0, 0);
    const counts = countAllocs(() => {
      yard.occupy(run.view.enemies, 0, 0);
      yard.draw(frame, 0, 0, 0);
    });
    renderer.endFrame();
    expect(counts.arrayBuffers).toBe(0);
    yard.dispose();
  });
});

const OCC_PAD_TEST = 0.3;
