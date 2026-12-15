/**
 * The arithmetic that keeps a horde from clipping or machine-gunning: a per-sound rate gate,
 * a per-frame batch that folds many requests for one sound into one louder play, a budget of
 * starts a second per class of sound, a meter of how busy the fight is (for the crowd beds),
 * and a fixed pool of voice slots with priorities. Pure TypeScript: no WebAudio, no allocation after
 * construction, tested in Node (`limit.test.ts`).
 */

/** How often one sound may speak. */
export interface GateRule {
  /** Seconds between two plays of this sound, at least. */
  minGap: number;
  /** At most this many plays in any `window` seconds (default: no cap beyond `minGap`). */
  burst?: number;
  /** The window `burst` counts over, in seconds. Default 0.5. */
  window?: number;
}

/**
 * Per-key rate limiting. `allow(key, now)` says whether a play may happen now and, if so,
 * records it. Keys are small integers (the sound's index in the bank).
 */
export class RateGate {
  private readonly last: Float64Array;
  /** Ring of recent play times per key, for the burst cap. */
  private readonly ring: Float64Array;
  private readonly head: Uint16Array;
  private readonly rules: readonly GateRule[];
  private readonly slots: number;

  constructor(rules: readonly GateRule[], maxBurst = 16) {
    this.rules = rules;
    this.slots = maxBurst;
    this.last = new Float64Array(rules.length).fill(-1e9);
    this.ring = new Float64Array(rules.length * maxBurst).fill(-1e9);
    this.head = new Uint16Array(rules.length);
  }

  allow(key: number, now: number): boolean {
    const rule = this.rules[key];
    if (!rule) return false;
    // The clock restarted (a new audio context): what this key remembers is in the future, and
    // would hold it shut until time caught up. Forget it.
    if (now < (this.last[key] as number)) this.forget(key);
    if (now - (this.last[key] as number) < rule.minGap) return false;
    const burst = rule.burst === undefined ? 0 : Math.min(rule.burst, this.slots);
    if (burst > 0) {
      const window = rule.window ?? 0.5;
      // The oldest of the last `burst` plays must have left the window.
      const base = key * this.slots;
      const h = this.head[key] as number;
      const oldest = this.ring[base + ((h - burst + this.slots * 2) % this.slots)] as number;
      if (now - oldest < window) return false;
      this.ring[base + h] = now;
      this.head[key] = (h + 1) % this.slots;
    }
    this.last[key] = now;
    return true;
  }

  private forget(key: number): void {
    this.last[key] = -1e9;
    const base = key * this.slots;
    for (let i = 0; i < this.slots; i++) this.ring[base + i] = -1e9;
    this.head[key] = 0;
  }

  /** Forget every play (a new night). */
  reset(): void {
    this.last.fill(-1e9);
    this.ring.fill(-1e9);
    this.head.fill(0);
  }
}

/**
 * Folds the requests of one frame: many kills of one kind in a frame become one play, a little
 * louder, panned to where most of them were. `add` per request, then `each` once, then
 * `clear`. No allocation.
 */
export class FrameBatch {
  readonly count: Uint16Array;
  readonly gain: Float32Array;
  readonly panSum: Float32Array;
  readonly rate: Float32Array;
  /** Keys touched this frame, in first-touch order. */
  private readonly touched: Uint16Array;
  private n = 0;

  constructor(keys: number) {
    this.count = new Uint16Array(keys);
    this.gain = new Float32Array(keys);
    this.panSum = new Float32Array(keys);
    this.rate = new Float32Array(keys);
    this.touched = new Uint16Array(keys);
  }

  add(key: number, gain: number, pan: number, rate = 1): void {
    if (key < 0 || key >= this.count.length) return;
    const c = this.count[key] as number;
    if (c === 0) {
      this.touched[this.n++] = key;
      this.gain[key] = gain;
      this.rate[key] = rate;
    } else if (gain > (this.gain[key] as number)) {
      this.gain[key] = gain;
      this.rate[key] = rate;
    }
    this.count[key] = Math.min(65535, c + 1);
    this.panSum[key] = (this.panSum[key] as number) + pan;
  }

  get size(): number {
    return this.n;
  }

  /** Calls `fn(key, count, gain, pan, rate)` for each key touched, `gain` already boosted. */
  each(fn: (key: number, count: number, gain: number, pan: number, rate: number) => void): void {
    for (let i = 0; i < this.n; i++) {
      const k = this.touched[i] as number;
      const c = this.count[k] as number;
      fn(
        k,
        c,
        (this.gain[k] as number) * crowdBoost(c),
        (this.panSum[k] as number) / c,
        this.rate[k] as number,
      );
    }
  }

  /**
   * The same, most important first: every key of rank `top` (in first-touch order), then the
   * next rank down to 0. `rank[key]` is the key's rank. With a budget of starts behind `fn`,
   * what matters to the player spends it before the crowd does.
   */
  eachByRank(
    rank: ArrayLike<number>,
    top: number,
    fn: (key: number, count: number, gain: number, pan: number, rate: number) => void,
  ): void {
    for (let r = top; r >= 0; r--) {
      for (let i = 0; i < this.n; i++) {
        const k = this.touched[i] as number;
        if ((rank[k] as number) !== r) continue;
        const c = this.count[k] as number;
        fn(
          k,
          c,
          (this.gain[k] as number) * crowdBoost(c),
          (this.panSum[k] as number) / c,
          this.rate[k] as number,
        );
      }
    }
  }

  clear(): void {
    for (let i = 0; i < this.n; i++) {
      const k = this.touched[i] as number;
      this.count[k] = 0;
      this.gain[k] = 0;
      this.panSum[k] = 0;
    }
    this.n = 0;
  }
}

/**
 * Gain for `count` of one sound folded into one play: louder with more, but only by a log and
 * only to half as loud again (about +3.5 dB), so 300 deaths in a frame never bury a stinger.
 */
export function crowdBoost(count: number): number {
  if (count <= 1) return 1;
  return Math.min(1.5, 1 + 0.125 * Math.log2(count));
}

/**
 * A fixed number of voice slots shared by every one-shot. `acquire` returns the slot a new
 * voice may take: a free one, else the lowest-priority (then oldest) one no more important than
 * the newcomer, which the caller must stop. -1 means drop the new voice.
 */
export class VoicePool {
  readonly priority: Int8Array;
  readonly startedAt: Float64Array;
  readonly endsAt: Float64Array;
  /** True when the last `acquire` took a slot that was still playing. */
  stole = false;

  constructor(readonly size: number) {
    this.priority = new Int8Array(size);
    this.startedAt = new Float64Array(size);
    this.endsAt = new Float64Array(size).fill(-1);
  }

  acquire(now: number, priority: number, duration: number): number {
    let best = -1;
    let bestPri = 1e9;
    let bestStart = 1e18;
    for (let i = 0; i < this.size; i++) {
      // Free: its voice has ended, or it started in the future (the clock restarted).
      if ((this.endsAt[i] as number) <= now || (this.startedAt[i] as number) > now) {
        best = i;
        this.stole = false;
        this.take(i, now, priority, duration);
        return best;
      }
      const p = this.priority[i] as number;
      if (p > priority) continue;
      const s = this.startedAt[i] as number;
      if (p < bestPri || (p === bestPri && s < bestStart)) {
        best = i;
        bestPri = p;
        bestStart = s;
      }
    }
    if (best < 0) {
      this.stole = false;
      return -1;
    }
    this.stole = true;
    this.take(best, now, priority, duration);
    return best;
  }

  /** Slots playing at `now`. */
  live(now: number): number {
    let n = 0;
    for (let i = 0; i < this.size; i++) {
      if ((this.endsAt[i] as number) > now && (this.startedAt[i] as number) <= now) n++;
    }
    return n;
  }

  /** Free a slot early (its voice was stopped). */
  release(slot: number): void {
    if (slot >= 0 && slot < this.size) this.endsAt[slot] = -1;
  }

  reset(): void {
    this.endsAt.fill(-1);
  }

  private take(i: number, now: number, priority: number, duration: number): void {
    this.priority[i] = priority;
    this.startedAt[i] = now;
    this.endsAt[i] = now + Math.max(0.01, duration);
  }
}

/**
 * A budget of starts per second for each class of sound (a token bucket per class): the horde
 * may start only so many one-shots a second however many die, so the mix stays a set of
 * separate events and the rest of the crowd is carried by the crowd beds (`CrowdMeter`).
 * A class with `perSecond` of `Infinity` is never refused.
 */
export class Budget {
  private readonly tokens: Float64Array;
  private readonly at: Float64Array;

  constructor(
    private readonly perSecond: readonly number[],
    private readonly burst: readonly number[],
  ) {
    this.tokens = Float64Array.from(burst, (b) => (Number.isFinite(b) ? b : 0));
    this.at = new Float64Array(perSecond.length).fill(-1);
  }

  /** Could a sound of class `cls` start at `now`? Spends nothing. */
  has(cls: number, now: number): boolean {
    const rate = this.perSecond[cls];
    if (rate === undefined) return false;
    if (!Number.isFinite(rate)) return true;
    return this.fill(cls, rate, now) >= 1;
  }

  /** May a sound of class `cls` start at `now`? Spends one start when it may. */
  take(cls: number, now: number): boolean {
    const rate = this.perSecond[cls];
    if (rate === undefined) return false;
    if (!Number.isFinite(rate)) return true;
    const t = this.fill(cls, rate, now);
    if (t < 1) return false;
    this.tokens[cls] = t - 1;
    return true;
  }

  /** Top the bucket up to `now` and return what is in it. */
  private fill(cls: number, rate: number, now: number): number {
    const cap = this.burst[cls] as number;
    const last = this.at[cls] as number;
    // The first call, or the clock restarted: start from a full bucket.
    let t = last < 0 || now < last ? cap : (this.tokens[cls] as number) + (now - last) * rate;
    if (t > cap) t = cap;
    this.at[cls] = now;
    this.tokens[cls] = t;
    return t;
  }

  reset(): void {
    this.at.fill(-1);
  }
}

/**
 * How busy the fight is, as a smoothed count of events a second: `add` every event, `step`
 * with the time passed. The crowd beds' gains follow `level`, so three hundred blows a second
 * are one thick texture and not three hundred starts.
 */
export class CrowdMeter {
  /** Events a second, smoothed. */
  rate = 0;
  private pending = 0;

  /** `rise` and `fall` are the seconds the rate takes to follow a jump up and a drop. */
  constructor(
    private readonly rise = 0.25,
    private readonly fall = 0.9,
  ) {}

  add(n = 1): void {
    this.pending += n;
  }

  step(dt: number): number {
    if (dt <= 0) return this.rate;
    const inst = this.pending / dt;
    this.pending = 0;
    const tc = inst > this.rate ? this.rise : this.fall;
    this.rate += (inst - this.rate) * (1 - Math.exp(-dt / tc));
    if (this.rate < 1e-3) this.rate = 0;
    return this.rate;
  }

  reset(): void {
    this.rate = 0;
    this.pending = 0;
  }
}

/**
 * The level of a crowd bed for `rate` events a second: silent at none, rising by a log (ten
 * times the blows is a step louder, not ten times louder), 1 at `full` and never past it.
 */
export function crowdLevel(rate: number, full: number, knee = full / 40): number {
  if (!(rate > 0)) return 0;
  return Math.min(1, Math.log1p(rate / knee) / Math.log1p(full / knee));
}

/**
 * The whole mix's budget: at most `cap` one-shot starts in any `window` seconds (a sliding
 * window, so no second of the night, however it is cut, holds more). Each start asks with a
 * `reserve`, the room it must leave for what matters more: the least important sound stops
 * first as the window fills, and a sound asked with a reserve of 0 is refused only when the
 * window is full (the caller then defers it, see `Deferred`). A ring of the last `cap` start
 * times: no allocation after construction.
 */
export class StartCap {
  private readonly ring: Float64Array;
  private head = 0;

  constructor(
    readonly cap: number,
    readonly window = 1,
  ) {
    this.ring = new Float64Array(cap).fill(-1e9);
  }

  /** Starts in the window that ends at `now`. A start in the future (a restarted clock) is gone. */
  count(now: number): number {
    const from = now - this.window;
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      const t = this.ring[i] as number;
      if (t > from && t <= now) n++;
    }
    return n;
  }

  /** May a sound that leaves `reserve` starts for more important ones start at `now`? */
  allow(now: number, reserve = 0): boolean {
    return this.count(now) < this.cap - Math.max(0, reserve);
  }

  /** Spend one start at `now` (after `allow`). The ring's oldest entry is the one to go. */
  take(now: number): void {
    this.ring[this.head] = now;
    this.head = (this.head + 1) % this.cap;
  }

  reset(): void {
    this.ring.fill(-1e9);
    this.head = 0;
  }
}

/**
 * Sounds that must never be dropped and found the window full: kept, in order, to start the
 * moment there is room (a warning a fraction of a second late, never a warning lost). A fixed
 * ring. When it is full, `push` reports false and the caller plays the sound at once rather
 * than lose it; the warnings' own gates keep it from ever filling (tested in `index.test.ts`).
 */
export class Deferred {
  readonly key: Int32Array;
  readonly gain: Float32Array;
  readonly pan: Float32Array;
  readonly rate: Float32Array;
  private head = 0;
  private n = 0;

  constructor(readonly size: number) {
    this.key = new Int32Array(size);
    this.gain = new Float32Array(size);
    this.pan = new Float32Array(size);
    this.rate = new Float32Array(size);
  }

  get length(): number {
    return this.n;
  }

  push(key: number, gain: number, pan: number, rate: number): boolean {
    if (this.n >= this.size) return false;
    const i = (this.head + this.n) % this.size;
    this.key[i] = key;
    this.gain[i] = gain;
    this.pan[i] = pan;
    this.rate[i] = rate;
    this.n++;
    return true;
  }

  /** The oldest waiting slot (index into the arrays), or -1. */
  peek(): number {
    return this.n > 0 ? this.head : -1;
  }

  shift(): void {
    if (this.n === 0) return;
    this.head = (this.head + 1) % this.size;
    this.n--;
  }

  clear(): void {
    this.head = 0;
    this.n = 0;
  }
}
