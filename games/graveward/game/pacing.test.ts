import { describe, expect, it } from 'vitest';
import { FramePacer } from './pacing';

const STEP = 1 / 60;

/** Feed the pacer a stream of frame deltas (ms) and count rules steps per frame like the loop. */
function run(deltas: number[]): { steps: number[]; total: number; fed: number } {
  const pacer = new FramePacer();
  let ts = 1000;
  let acc = 0;
  let total = 0;
  const steps: number[] = [];
  acc += pacer.next(ts);
  for (const d of deltas) {
    ts += d;
    acc += pacer.next(ts);
    const n = Math.floor(acc / STEP + 1e-9);
    acc -= n * STEP;
    steps.push(n);
    total += n;
  }
  return { steps, total, fed: deltas.reduce((a, b) => a + b, 0) };
}

/** A deterministic wobble in [-1, 1]. */
function wobble(i: number): number {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

describe('FramePacer', () => {
  it('runs exactly one step a frame on a 60 Hz display whose timestamps wobble', () => {
    const deltas = Array.from({ length: 600 }, (_, i) => 1000 / 60 + wobble(i) * 1.8);
    const { steps } = run(deltas);
    // The first frames, before the period is known, may double up; after that, never.
    expect(steps.slice(40).every((n) => n === 1)).toBe(true);
  });

  it('runs two steps for a dropped frame, then one again', () => {
    const deltas = Array.from({ length: 200 }, (_, i) => 1000 / 60 + wobble(i) * 1.5);
    deltas[120] = 2000 / 60 + 1.2;
    const { steps } = run(deltas);
    expect(steps[120]).toBe(2);
    expect(steps.slice(40, 120).every((n) => n === 1)).toBe(true);
    expect(steps.slice(121).every((n) => n === 1)).toBe(true);
  });

  it('alternates none and one on a 120 Hz display', () => {
    const deltas = Array.from({ length: 400 }, (_, i) => 1000 / 120 + wobble(i) * 0.9);
    const { steps } = run(deltas);
    const tail = steps.slice(40);
    for (let i = 1; i < tail.length; i++) expect(tail[i] + tail[i - 1]).toBe(1);
  });

  it('keeps real time: the steps run match the time fed', () => {
    for (const hz of [50, 60, 75, 90, 120, 144]) {
      const deltas = Array.from({ length: 1200 }, (_, i) => 1000 / hz + wobble(i) * 0.8);
      const { total, fed } = run(deltas);
      expect(Math.abs(total - fed / (1000 * STEP))).toBeLessThan(3);
    }
  });

  it('passes an odd rate and a long stall through untouched', () => {
    const pacer = new FramePacer();
    pacer.next(0);
    let ts = 0;
    for (let i = 0; i < 60; i++) {
      ts += 18.2;
      expect(pacer.next(ts)).toBeCloseTo(0.0182, 6);
    }
    ts += 700;
    expect(pacer.next(ts)).toBeCloseTo(0.7, 6);
  });

  it('starts a run just under one step, and again after a restart', () => {
    const pacer = new FramePacer();
    expect(pacer.next(5000)).toBeCloseTo(STEP * 0.98, 6);
    pacer.next(5016.7);
    pacer.restart();
    expect(pacer.next(99999)).toBeCloseTo(STEP * 0.98, 6);
  });
});
