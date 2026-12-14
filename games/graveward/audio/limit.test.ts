import { describe, expect, it } from 'vitest';
import { crowdBoost, FrameBatch, RateGate, VoicePool } from './limit';

describe('RateGate', () => {
  it('holds a sound for its minimum gap', () => {
    const g = new RateGate([{ minGap: 0.1 }]);
    expect(g.allow(0, 0)).toBe(true);
    expect(g.allow(0, 0.05)).toBe(false);
    expect(g.allow(0, 0.099)).toBe(false);
    expect(g.allow(0, 0.1)).toBe(true);
  });

  it('keeps keys apart', () => {
    const g = new RateGate([{ minGap: 1 }, { minGap: 1 }]);
    expect(g.allow(0, 0)).toBe(true);
    expect(g.allow(1, 0)).toBe(true);
    expect(g.allow(0, 0.5)).toBe(false);
  });

  it('caps a burst within its window', () => {
    const g = new RateGate([{ minGap: 0.01, burst: 3, window: 0.5 }]);
    let played = 0;
    // 300 requests over one second, one every 1/300 s.
    for (let i = 0; i < 300; i++) if (g.allow(0, i / 300)) played++;
    // At most 3 per half second: 6 in a second (plus the window edge).
    expect(played).toBeGreaterThanOrEqual(5);
    expect(played).toBeLessThanOrEqual(7);
  });

  it('a horde of 300 deaths in one frame plays once', () => {
    const g = new RateGate([{ minGap: 0.04, burst: 8 }]);
    let played = 0;
    for (let i = 0; i < 300; i++) if (g.allow(0, 1)) played++;
    expect(played).toBe(1);
  });

  it('refuses unknown keys and resets', () => {
    const g = new RateGate([{ minGap: 10 }]);
    expect(g.allow(5, 0)).toBe(false);
    expect(g.allow(0, 0)).toBe(true);
    expect(g.allow(0, 1)).toBe(false);
    g.reset();
    expect(g.allow(0, 1)).toBe(true);
  });
});

describe('FrameBatch', () => {
  it('folds many requests for one key into one, a little louder', () => {
    const b = new FrameBatch(4);
    for (let i = 0; i < 300; i++) b.add(2, 0.5, i % 2 === 0 ? -1 : 1);
    b.add(1, 0.3, 0.5);
    const out: [number, number, number, number][] = [];
    b.forEach((k, c, gain, pan) => out.push([k, c, gain, pan]));
    expect(out.length).toBe(2);
    const [k, c, gain, pan] = out[0]!;
    expect(k).toBe(2);
    expect(c).toBe(300);
    expect(gain).toBeGreaterThan(0.5);
    expect(gain).toBeLessThanOrEqual(1);
    expect(pan).toBeCloseTo(0, 5);
    expect(out[1]![0]).toBe(1);
    expect(out[1]![2]).toBeCloseTo(0.3);
  });

  it('clears for the next frame', () => {
    const b = new FrameBatch(2);
    b.add(0, 1, 0);
    b.clear();
    expect(b.size).toBe(0);
    b.add(1, 1, 0);
    let n = 0;
    b.forEach(() => n++);
    expect(n).toBe(1);
  });

  it('ignores out-of-range keys', () => {
    const b = new FrameBatch(2);
    b.add(-1, 1, 0);
    b.add(9, 1, 0);
    expect(b.size).toBe(0);
  });

  it('crowd boost grows by a log and is capped', () => {
    expect(crowdBoost(1)).toBe(1);
    expect(crowdBoost(2)).toBeCloseTo(1.25);
    expect(crowdBoost(16)).toBeCloseTo(2);
    expect(crowdBoost(300)).toBe(2);
  });
});

describe('VoicePool', () => {
  it('fills free slots first', () => {
    const p = new VoicePool(3);
    expect(p.acquire(0, 1, 1)).toBe(0);
    expect(p.acquire(0, 1, 1)).toBe(1);
    expect(p.acquire(0, 1, 1)).toBe(2);
    expect(p.stole).toBe(false);
    expect(p.live(0.5)).toBe(3);
  });

  it('reuses a slot once its voice has ended', () => {
    const p = new VoicePool(1);
    expect(p.acquire(0, 1, 0.5)).toBe(0);
    expect(p.acquire(0.6, 1, 0.5)).toBe(0);
    expect(p.stole).toBe(false);
  });

  it('steals the lowest priority, oldest first', () => {
    const p = new VoicePool(3);
    p.acquire(0, 2, 5); // slot 0, important
    p.acquire(0.1, 0, 5); // slot 1, trivial, older
    p.acquire(0.2, 0, 5); // slot 2, trivial, newer
    expect(p.acquire(0.3, 1, 5)).toBe(1);
    expect(p.stole).toBe(true);
    expect(p.acquire(0.4, 1, 5)).toBe(2);
  });

  it('drops a newcomer less important than everything playing', () => {
    const p = new VoicePool(2);
    p.acquire(0, 3, 5);
    p.acquire(0, 3, 5);
    expect(p.acquire(0.1, 1, 1)).toBe(-1);
    expect(p.stole).toBe(false);
    // An equal priority still steals (the oldest).
    expect(p.acquire(0.1, 3, 1)).toBe(0);
  });

  it('a horde never takes the chain stinger', () => {
    const p = new VoicePool(4);
    const stinger = p.acquire(0, 3, 2);
    for (let i = 0; i < 300; i++) expect(p.acquire(0.001 * i, 0, 0.3)).not.toBe(stinger);
    expect(p.live(0.31)).toBeLessThanOrEqual(4);
  });

  it('release frees a slot', () => {
    const p = new VoicePool(1);
    p.acquire(0, 3, 10);
    p.release(0);
    expect(p.acquire(0.1, 0, 1)).toBe(0);
    expect(p.stole).toBe(false);
  });
});
