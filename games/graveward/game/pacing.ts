/**
 * Frame pacing: the time each displayed frame is told has passed.
 *
 * The engine's loop reads `performance.now()` when its frame callback happens to run, and that
 * moves a millisecond or two either way from frame to frame. With a 1/60 s rules step on a 60 Hz
 * display those wobbling deltas make the loop run no step in one frame and two in the next
 * (measured: about one frame in five each way at a steady 60 fps), and since the dead and the
 * Warden are drawn where the last step left them, the picture stutters while the frame rate
 * reads as perfect.
 *
 * So the game drives the loop itself (`pacedHost` + `loop.tickOnce`) from the display's own
 * frame timestamps, snapped to whole display frames:
 *   - the display's period is the mean of the recent single-frame deltas, pulled to a common
 *     refresh rate when it is within 1% of one (so 16.6 ms and 16.7 ms are both exactly
 *     1/60 s; the game then runs at most 1% fast or slow, which nobody can see);
 *   - a delta within a quarter period of a whole number of periods (1..4) becomes exactly that
 *     many periods: a 60 Hz display runs exactly one rules step a frame, and a dropped frame
 *     exactly two;
 *   - anything else (a variable-rate display, a long stall) passes through as it is.
 * The first delta after a start is a little under one rules step, so the loop's interpolation
 * factor sits just under 1: the frame shows the newest step, not the one before it.
 *
 * `FramePacer` is pure (no DOM, no clock) and unit-tested. Engine: this is a workaround; see
 * the upstream ask in docs/workstreams/perf.md.
 */
import type { GameLoop } from '@thunderclap-engine/engine/core';
import type { Host } from '@thunderclap-engine/engine/host';

/** Refresh rates a measured period is pulled to (Hz). */
const COMMON_HZ = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240] as const;
/** How close (relative) the median must be to a common rate to be taken for it. */
const RATE_TOLERANCE = 0.01;
/** The same while the estimate is young (rougher), and how far it must move to let a rate go. */
const RATE_RELEASE = 0.04;
/** How close a delta must be to a whole number of periods, as a share of one period. */
const SNAP_TOLERANCE = 0.25;
const MAX_WHOLE = 4;
const HISTORY = 128;
/** Deltas longer than this (ms) say nothing about the display. */
const MAX_SAMPLE_MS = 100;
/** The first delta after a start, as a share of the rules step (see the header). */
const PRIME = 0.98;

export class FramePacer {
  private readonly recent = new Float64Array(HISTORY);
  private readonly sorted = new Float64Array(HISTORY);
  private count = 0;
  private head = 0;
  private last = -1;
  private periodMs = 0;
  private locked = 0;

  /** `stepMs` is the rules step (1000/60). */
  constructor(private readonly stepMs = 1000 / 60) {}

  /** The display period in force (ms), or 0 before enough frames have been seen. */
  get period(): number {
    return this.periodMs;
  }

  /** The loop (re)started: the next frame is the first of a run. */
  restart(): void {
    this.last = -1;
  }

  /** The frame at `ts` (ms): how many seconds the loop should be told have passed. */
  next(ts: number): number {
    if (this.last < 0) {
      this.last = ts;
      return (this.stepMs * PRIME) / 1000;
    }
    const raw = ts - this.last;
    this.last = ts;
    if (!(raw > 0)) return 0;
    if (raw < MAX_SAMPLE_MS) this.learn(raw);
    const p = this.periodMs;
    if (p > 0) {
      const whole = Math.round(raw / p);
      if (whole >= 1 && whole <= MAX_WHOLE && Math.abs(raw - whole * p) < p * SNAP_TOLERANCE) {
        return (whole * p) / 1000;
      }
    }
    return raw / 1000;
  }

  private learn(raw: number): void {
    this.recent[this.head] = raw;
    this.head = (this.head + 1) % HISTORY;
    if (this.count < HISTORY) this.count++;
    const n = this.count;
    // Every frame while the estimate is young, then now and then: a display does not change.
    if (n < 8 || (n === HISTORY && this.head % 16 !== 0)) return;
    const s = this.sorted;
    for (let i = 0; i < n; i++) s[i] = this.recent[i];
    // Insertion sort: at most 128 numbers, no allocation.
    for (let i = 1; i < n; i++) {
      const v = s[i];
      let j = i - 1;
      while (j >= 0 && s[j] > v) {
        s[j + 1] = s[j];
        j--;
      }
      s[j + 1] = v;
    }
    // The median says which deltas are single frames; their mean is far steadier than it is
    // (the wobble of consecutive timestamps cancels), so a 60 Hz display reads as 60.
    const median = s[n >> 1];
    let sum = 0;
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (Math.abs(s[i] - median) < median * SNAP_TOLERANCE) {
        sum += s[i];
        m++;
      }
    }
    let period = m > 0 ? sum / m : median;
    // Once a common rate is taken, it is kept until the estimate is clearly somewhere else.
    if (this.locked > 0 && Math.abs(period - this.locked) < this.locked * RATE_RELEASE) {
      period = this.locked;
    } else {
      this.locked = 0;
      const tolerance = n < HISTORY ? RATE_RELEASE : RATE_TOLERANCE;
      for (let i = 0; i < COMMON_HZ.length; i++) {
        const ms = 1000 / COMMON_HZ[i];
        if (Math.abs(period - ms) < ms * tolerance) {
          period = ms;
          this.locked = ms;
          break;
        }
      }
    }
    this.periodMs = period;
  }
}

export interface Pacing {
  /** The host to hand to `createGame`: the loop's own frame requests never fire. */
  readonly host: Host;
  readonly pacer: FramePacer;
  /** Once the engine is built: drive this loop from the display's frames. */
  attach(loop: GameLoop): void;
  /**
   * Called after each frame the loop ran: the display's timestamp (ms), the real interval since
   * the frame before (ms, 0 on the first of a run) and the main-thread time the frame took.
   */
  onFrame: ((ts: number, intervalMs: number, cpuMs: number) => void) | null;
}

/**
 * Wrap the page's host so the game drives the loop. The loop still starts, stops, pauses and
 * halts as before (hidden tab, device loss): a stopped loop gets no frames.
 */
export function createPacing(base: Host, stepMs = 1000 / 60): Pacing {
  const pacer = new FramePacer(stepMs);
  let loop: GameLoop | null = null;
  let wanted = false;
  let raf = 0;
  let handle = 0;
  let lastTs = -1;
  const drive = (ts: number): void => {
    raf = 0;
    if (!wanted) return;
    // Ask for the next frame first: a frame that throws must not stop the game for good.
    raf = base.requestFrame(drive);
    if (!loop?.isRunning) return;
    const interval = lastTs < 0 ? 0 : ts - lastTs;
    lastTs = ts;
    const t0 = performance.now();
    loop.tickOnce(pacer.next(ts));
    if (pacing.onFrame) pacing.onFrame(ts, interval, performance.now() - t0);
  };
  const host: Host = Object.create(base, {
    requestFrame: {
      value: (_cb: (timeMs: number) => void): number => {
        // The loop asks once per start; its callback (which reads its own clock) is never run.
        wanted = true;
        pacer.restart();
        lastTs = -1;
        if (raf === 0) raf = base.requestFrame(drive);
        return ++handle;
      },
    },
    cancelFrame: {
      value: (_handle: number): void => {
        wanted = false;
        if (raf !== 0) base.cancelFrame(raf);
        raf = 0;
      },
    },
  });
  const pacing: Pacing = {
    host,
    pacer,
    attach(l) {
      loop = l;
    },
    onFrame: null,
  };
  return pacing;
}
