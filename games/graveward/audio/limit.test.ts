import { describe, expect, it } from 'vitest';
import {
  Budget,
  CrowdMeter,
  crowdBoost,
  crowdLevel,
  Deferred,
  FrameBatch,
  RateGate,
  StartCap,
  VoicePool,
} from './limit';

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

describe('RateGate when the clock restarts', () => {
  it('a key is not held shut by plays from the old clock', () => {
    const g = new RateGate([{ minGap: 0.5, burst: 2, window: 2 }]);
    expect(g.allow(0, 5000)).toBe(true);
    expect(g.allow(0, 5001)).toBe(true);
    // A new audio context: time starts again near zero.
    expect(g.allow(0, 0.2)).toBe(true);
    expect(g.allow(0, 0.3)).toBe(false);
    expect(g.allow(0, 0.8)).toBe(true);
    // The burst cap counts again from the new clock: two in two seconds.
    expect(g.allow(0, 1.4)).toBe(false);
    expect(g.allow(0, 2.3)).toBe(true);
  });

  it('a restart on one key leaves the others alone', () => {
    const g = new RateGate([{ minGap: 1 }, { minGap: 1 }]);
    expect(g.allow(0, 100)).toBe(true);
    expect(g.allow(1, 0.5)).toBe(true);
    expect(g.allow(0, 0.6)).toBe(true);
    expect(g.allow(1, 0.7)).toBe(false);
  });
});

describe('FrameBatch', () => {
  it('folds many requests for one key into one, a little louder', () => {
    const b = new FrameBatch(4);
    for (let i = 0; i < 300; i++) b.add(2, 0.5, i % 2 === 0 ? -1 : 1);
    b.add(1, 0.3, 0.5);
    const out: [number, number, number, number][] = [];
    b.each((k, c, gain, pan) => out.push([k, c, gain, pan]));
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
    b.each(() => n++);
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
    expect(crowdBoost(2)).toBeCloseTo(1.125);
    expect(crowdBoost(16)).toBeCloseTo(1.5);
    expect(crowdBoost(300)).toBe(1.5);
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

  it('a first stinger outlives a horde that fills the pool', () => {
    const p = new VoicePool(8);
    const stinger = p.acquire(0, 3, 2);
    // Kills (1), hits (0) and casts (2) arrive for two seconds, far more than there are slots.
    for (let i = 1; i < 600; i++) {
      const t = i / 300;
      expect(p.acquire(t, i % 3, 0.5)).not.toBe(stinger);
    }
    expect(p.live(1.999)).toBe(8);
  });

  it('every slot comes free once its voice has ended', () => {
    const p = new VoicePool(4);
    for (let i = 0; i < 40; i++) p.acquire(i * 0.01, i % 4, 0.3);
    expect(p.live(0.4)).toBeGreaterThan(0);
    expect(p.live(0.4 + 0.3)).toBe(0);
    for (let i = 0; i < 4; i++) {
      expect(p.acquire(1, 0, 0.1)).toBe(i);
      expect(p.stole).toBe(false);
    }
  });

  it('a clock that restarts does not leave slots stuck', () => {
    const p = new VoicePool(2);
    p.acquire(5000, 3, 4);
    p.acquire(5000, 3, 4);
    // Time starts again near zero: the old voices are gone, whatever they were worth.
    expect(p.live(0.1)).toBe(0);
    expect(p.acquire(0.1, 0, 1)).toBe(0);
    expect(p.stole).toBe(false);
    expect(p.acquire(0.1, 0, 1)).toBe(1);
    expect(p.stole).toBe(false);
    expect(p.live(0.2)).toBe(2);
  });
});

describe('FrameBatch.eachByRank', () => {
  it('gives the highest rank first', () => {
    const b = new FrameBatch(4);
    b.add(0, 1, 0);
    b.add(1, 1, 0);
    b.add(2, 1, 0);
    b.add(3, 1, 0);
    const seen: number[] = [];
    b.eachByRank([0, 2, 1, 2], 2, (key) => seen.push(key));
    expect(seen).toEqual([1, 3, 2, 0]);
  });
});

describe('Budget', () => {
  const INF = Number.POSITIVE_INFINITY;

  it('lets a burst through, then holds a class to its rate', () => {
    const b = new Budget([2], [3]);
    let n = 0;
    for (let i = 0; i < 10; i++) if (b.take(0, 0)) n++;
    expect(n).toBe(3);
    // Ten seconds at 60 calls a second: twenty more.
    for (let i = 1; i <= 600; i++) if (b.take(0, i / 60)) n++;
    expect(n).toBeGreaterThanOrEqual(22);
    expect(n).toBeLessThanOrEqual(23);
  });

  it('keeps classes apart, and never refuses an unlimited one', () => {
    const b = new Budget([1, INF], [1, INF]);
    expect(b.take(0, 0)).toBe(true);
    expect(b.take(0, 0)).toBe(false);
    for (let i = 0; i < 500; i++) expect(b.take(1, 0)).toBe(true);
  });

  it('has() looks without spending', () => {
    const b = new Budget([1], [1]);
    expect(b.has(0, 0)).toBe(true);
    expect(b.has(0, 0)).toBe(true);
    expect(b.take(0, 0)).toBe(true);
    expect(b.has(0, 0)).toBe(false);
    expect(b.has(0, 1.01)).toBe(true);
  });

  it('forgives a clock that restarts', () => {
    const b = new Budget([1], [1]);
    expect(b.take(0, 5000)).toBe(true);
    expect(b.take(0, 0.1)).toBe(true);
  });
});

describe('CrowdMeter', () => {
  it('settles on the rate it is fed and falls away when it stops', () => {
    const m = new CrowdMeter();
    for (let i = 0; i < 100; i++) {
      m.add(5);
      m.step(0.1);
    }
    expect(m.rate).toBeGreaterThan(45);
    expect(m.rate).toBeLessThan(55);
    for (let i = 0; i < 50; i++) m.step(0.1);
    expect(m.rate).toBeLessThan(1);
    m.add(100);
    m.reset();
    expect(m.step(0.1)).toBe(0);
  });
});

describe('crowdLevel', () => {
  it('is silent for nothing, full at full, and rises all the way', () => {
    expect(crowdLevel(0, 100)).toBe(0);
    expect(crowdLevel(100, 100)).toBeCloseTo(1);
    expect(crowdLevel(1000, 100)).toBe(1);
    let prev = 0;
    for (let r = 1; r <= 100; r += 3) {
      const v = crowdLevel(r, 100);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    // A few blows are already heard: the curve is steep at the bottom.
    expect(crowdLevel(10, 100)).toBeGreaterThan(0.3);
  });
});

describe('StartCap', () => {
  it('never lets more than its cap start in any one second, however the second is cut', () => {
    const c = new StartCap(5);
    let started = 0;
    const at: number[] = [];
    for (let i = 0; i < 400; i++) {
      const now = i * 0.013;
      if (c.allow(now)) {
        c.take(now);
        at.push(now);
        started++;
      }
    }
    expect(started).toBeGreaterThan(20);
    for (const t of at) {
      expect(at.filter((u) => u >= t && u < t + 1).length).toBeLessThanOrEqual(5);
    }
  });

  it('drops the least important first: a reserve leaves room for what matters more', () => {
    const c = new StartCap(10);
    // The crowd (reserve 6) fills up to 4, then is refused.
    let crowd = 0;
    while (c.allow(0, 6)) {
      c.take(0);
      crowd++;
    }
    expect(crowd).toBe(4);
    // A payoff (reserve 2) still has room for 4 more, a warning (0) for the last 2.
    let payoff = 0;
    while (c.allow(0.1, 2)) {
      c.take(0.1);
      payoff++;
    }
    expect(payoff).toBe(4);
    expect(c.allow(0.2, 0)).toBe(true);
    c.take(0.2);
    c.take(0.2);
    expect(c.allow(0.2, 0)).toBe(false);
    expect(c.count(0.2)).toBe(10);
    // A second after the first starts, they have left the window.
    expect(c.count(1.0)).toBe(6);
    expect(c.allow(1.0, 2)).toBe(true);
    expect(c.allow(1.0, 6)).toBe(false);
  });

  it('forgets starts from a clock that ran ahead (a restarted context)', () => {
    const c = new StartCap(3);
    for (let i = 0; i < 3; i++) c.take(50);
    expect(c.allow(0.5)).toBe(true);
    c.reset();
    expect(c.count(50)).toBe(0);
  });
});

describe('Deferred', () => {
  it('keeps what waits in order, and says when it is full', () => {
    const d = new Deferred(2);
    expect(d.push(4, 1, -0.5, 1)).toBe(true);
    expect(d.push(7, 0.5, 0.5, 1.2)).toBe(true);
    expect(d.push(9, 1, 0, 1)).toBe(false);
    expect(d.length).toBe(2);
    let i = d.peek();
    expect(d.key[i]).toBe(4);
    expect(d.pan[i]).toBe(-0.5);
    d.shift();
    i = d.peek();
    expect(d.key[i]).toBe(7);
    expect(d.rate[i]).toBeCloseTo(1.2);
    d.shift();
    expect(d.peek()).toBe(-1);
    d.shift();
    expect(d.length).toBe(0);
  });
});
