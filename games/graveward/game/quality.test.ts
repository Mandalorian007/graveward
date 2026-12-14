import { describe, expect, it } from 'vitest';
import { createQuality, MIN_SCALE, type QualityRenderer } from './quality';

function fakeRenderer(): QualityRenderer & { scales: number[]; gpu: number } {
  const r = {
    timingEvery: 0,
    scales: [] as number[],
    gpu: 5,
    timing: {
      get gpuMs() {
        return r.gpu;
      },
      source: 'timestamp',
      samples: 1,
    },
    setResolution(o: { scale?: number }) {
      if (o.scale !== undefined) r.scales.push(o.scale);
    },
  };
  return r;
}

/** Run `seconds` of frames at `intervalMs` with the GPU taking `gpuMs`. */
function play(
  q: ReturnType<typeof createQuality>,
  r: { gpu: number },
  clock: { now: number },
  seconds: number,
  intervalMs: number,
  gpuMs: number,
): void {
  r.gpu = gpuMs;
  const end = clock.now + seconds * 1000;
  while (clock.now < end) {
    clock.now += intervalMs;
    q.frame(clock.now, intervalMs, 1.5);
  }
}

describe('createQuality', () => {
  it('stays at full detail on a machine that keeps up', () => {
    const r = fakeRenderer();
    const q = createQuality(r, true);
    play(q, r, { now: 0 }, 60, 1000 / 60, 6);
    expect(q.scale).toBe(1);
    expect(r.scales).toEqual([]);
    expect(r.timingEvery).toBeGreaterThan(0);
  });

  it('steps the scene down when the GPU runs late, never under the floor, and back up', () => {
    const r = fakeRenderer();
    const q = createQuality(r, true);
    const clock = { now: 0 };
    play(q, r, clock, 20, 33.3, 28);
    expect(q.scale).toBeLessThan(1);
    play(q, r, clock, 600, 33.3, 28);
    expect(q.scale).toBe(MIN_SCALE);
    expect(Math.min(...r.scales)).toBe(MIN_SCALE);
    // Two steps of 15% and no more: thin limbs stair-step under 70%.
    expect(MIN_SCALE).toBe(0.7);
    for (const s of r.scales) expect([0.85, 0.7, 1]).toContain(s);
    play(q, r, clock, 900, 1000 / 60, 5);
    expect(q.scale).toBe(1);
  });

  it("does not answer late frames that are the main thread's", () => {
    const r = fakeRenderer();
    const q = createQuality(r, true);
    const clock = { now: 0 };
    r.gpu = 4;
    for (let i = 0; i < 3000; i++) {
      clock.now += 33.3;
      q.frame(clock.now, 33.3, 25);
    }
    expect(q.scale).toBe(1);
  });

  it('with the setting off, never changes the scene; turning it off restores full detail', () => {
    const r = fakeRenderer();
    const off = createQuality(r, false);
    play(off, r, { now: 0 }, 60, 40, 35);
    expect(r.scales).toEqual([]);
    const q = createQuality(r, true);
    play(q, r, { now: 0 }, 30, 40, 35);
    expect(q.scale).toBeLessThan(1);
    q.adaptive = false;
    expect(q.scale).toBe(1);
    expect(r.scales[r.scales.length - 1]).toBe(1);
  });
});
