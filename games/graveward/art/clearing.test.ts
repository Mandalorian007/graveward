import { Renderer } from '@thunderclap-engine/engine/render';
import { countAllocs, createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import {
  CLEAR_BOSS_R,
  CLEAR_CORE_R,
  CLEAR_FADE_S,
  CLEAR_HIGH,
  CLEAR_LOW,
  CLEAR_MAX,
  CLEAR_R,
  CLEAR_R_EDGE,
  CLEAR_ROOF_LOW,
  CLEAR_ROOF_MAX,
  createYard,
  STONE_WGSL,
  stepClear,
} from './yard';

describe('the clearing round the fight', () => {
  it('keeps a ghost of what it thins, and spares headstones and low walls', () => {
    expect(CLEAR_MAX).toBeLessThan(1);
    expect(CLEAR_MAX).toBeGreaterThan(0.5);
    // A headstone (about a metre) never thins; a tree's crown or a roof always may.
    expect(CLEAR_LOW).toBeGreaterThan(1.1);
    expect(CLEAR_HIGH).toBeLessThanOrEqual(2.2);
    // Wide enough for the dead on the hero. The edge is soft (half a second of slow walking)
    // so it slides over a big roof as a fade, and narrow enough that the yard still reads.
    expect(CLEAR_R).toBeGreaterThanOrEqual(6);
    expect(CLEAR_R_EDGE - CLEAR_R).toBeGreaterThanOrEqual(2);
    expect(CLEAR_R_EDGE - CLEAR_R).toBeLessThanOrEqual(3);
    expect(CLEAR_BOSS_R).toBeGreaterThanOrEqual(6);
  });

  it('clears a roof over the fight almost wholly, on any screen', () => {
    // A crypt (4 m) or a mausoleum (4.5 m) roof is over the line; a man's head is not.
    expect(CLEAR_ROOF_LOW).toBeGreaterThan(2.2);
    expect(CLEAR_ROOF_LOW).toBeLessThan(3.5);
    expect(CLEAR_ROOF_MAX).toBeGreaterThan(0.93);
    expect(CLEAR_ROOF_MAX).toBeLessThan(1);
    // Round the hero himself everything tall goes; the ghost is kept in the ring beyond.
    expect(CLEAR_CORE_R).toBeGreaterThanOrEqual(3);
    expect(CLEAR_R - CLEAR_CORE_R).toBeGreaterThanOrEqual(2.5);
    // The dither is cut in CSS pixels, so a phone's dense screen gets the laptop's grain.
    expect(STONE_WGSL).toContain('floor(in.clip.xy / dpr)');
  });

  it("opens round the Bell-Eater over a fifth of a second, and closes when it's gone", () => {
    let open = 0;
    let t = 0;
    while (open < 1) {
      open = stepClear(open, true, 1 / 60);
      t += 1 / 60;
    }
    expect(t).toBeCloseTo(CLEAR_FADE_S, 1);
    expect(stepClear(1, false, CLEAR_FADE_S / 2)).toBeCloseTo(0.5);
    expect(stepClear(0.1, false, 1)).toBe(0);
  });

  it('ramps in the yard without allocating', () => {
    const renderer = new Renderer(fakeRendererGpu(createFakeDevice()));
    const yard = createYard(renderer);
    let t = 0;
    const frameAt = () => {
      t += 1 / 60;
      const frame = renderer.beginFrame(t, 1 / 60);
      yard.bossAt(4, -3, true);
      yard.draw(frame, t, 0, 0);
      renderer.endFrame();
    };
    for (let i = 0; i < 3; i++) frameAt();
    expect(yard.bossClear).toBeGreaterThan(0);
    expect(yard.bossClear).toBeLessThan(1);
    t += 1 / 60;
    const frame = renderer.beginFrame(t, 1 / 60);
    const counts = countAllocs(() => {
      yard.bossAt(4, -3, true);
      yard.draw(frame, t, 0, 0);
    });
    renderer.endFrame();
    expect(counts.arrayBuffers).toBe(0);
    for (let i = 0; i < 20; i++) frameAt();
    expect(yard.bossClear).toBe(1);
    yard.dispose();
  });
});
