/**
 * The frame budget's regression guard (headless, deterministic night, seed 1 with the bot).
 *
 * What a frame costs the main thread before any drawing: one rules step, draining its events,
 * and the view blend. Measured in a real window this is about a tenth of a millisecond late in
 * the night; the budgets here are several times that, so they fail on a real regression (an
 * accidental O(n²), a per-step allocation storm) and not on a busy machine. The frame time in
 * a real window is measured by hand: see docs/testing.md, "Frame time".
 */
import { describe, expect, it } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createRun } from '../rules/run';
import type { Run, RunEvent, RunInput } from '../rules/types';
import { FramePacer } from './pacing';
import { createSmooth, type Smooth } from './smooth';

// Node's own modules, reached without its types (the game's tsconfig is a browser's).
interface NodeProcess {
  memoryUsage(): { heapUsed: number };
  getBuiltinModule(id: string): unknown;
}
const process = (globalThis as unknown as { process: NodeProcess }).process;
const v8 = process.getBuiltinModule('node:v8') as { setFlagsFromString(flags: string): void };
const vm = process.getBuiltinModule('node:vm') as { runInNewContext(code: string): unknown };
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc') as () => void;

const DT = 1 / 60;
/** Median main-thread ms for step + events + view blend, late in the night. */
const STEP_BUDGET_MS = 0.75;
/**
 * Bytes a step may put on the heap, averaged. Measured: about 36 kB late in the night, nearly
 * all of it short-lived numbers from `moveEnemies` and `stepShards` (see docs/workstreams/perf.md).
 */
const STEP_BUDGET_BYTES = 96 * 1024;
/** Heap growth allowed across code that must not allocate (the measurement's own noise). */
const NO_ALLOC_SLACK_BYTES = 96 * 1024;

interface Rig {
  run: Run;
  smooth: Smooth;
  /** One frame; false when the night is over. */
  frame(): boolean;
}

function rig(seed: string): Rig {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const smooth = createSmooth();
  return {
    run,
    smooth,
    frame() {
      const p = run.pending;
      if (p) {
        if (p.kind === 'ended') return false;
        const c = botChoice(run);
        if (c) run.choose(c);
        return true;
      }
      botInput(run, input);
      smooth.capture(run.view);
      run.step(input, DT);
      run.drainEvents(events);
      smooth.present(run.view, 0.5);
      return true;
    },
  };
}

/**
 * Bytes `batch` puts on the heap over `batches` calls. Read batch by batch and only growth is
 * summed, so a collection in the middle hides one batch's garbage, not all of it.
 */
function allocated(batches: number, batch: () => void): number {
  gc();
  let sum = 0;
  for (let b = 0; b < batches; b++) {
    const before = process.memoryUsage().heapUsed;
    batch();
    const grown = process.memoryUsage().heapUsed - before;
    if (grown > 0) sum += grown;
  }
  return sum;
}

describe('frame budget', () => {
  it('steps, drains and blends the late night well inside a frame', () => {
    const r = rig('1');
    while (r.run.hud().time < 450 && r.frame());
    expect(r.run.view.enemies.count).toBeGreaterThan(100);
    const times: number[] = [];
    for (let i = 0; i < 1800; i++) {
      const t0 = performance.now();
      if (!r.frame()) break;
      times.push(performance.now() - t0);
    }
    expect(times.length).toBeGreaterThan(1500);
    times.sort((a, b) => a - b);
    expect(times[times.length >> 1]).toBeLessThan(STEP_BUDGET_MS);
  }, 120_000);

  it('puts a bounded amount on the heap per step', () => {
    const r = rig('1');
    while (r.run.hud().time < 440 && r.frame());
    // Warm: pools and tables reach their size.
    for (let i = 0; i < 600; i++) r.frame();
    const grown = allocated(60, () => {
      for (let i = 0; i < 20; i++) r.frame();
    });
    expect(grown / 1200).toBeLessThan(STEP_BUDGET_BYTES);
  }, 120_000);

  it('blends the view without allocating arrays or objects', () => {
    const r = rig('1');
    while (r.run.hud().time < 300 && r.frame());
    const { run, smooth } = r;
    const loop = (n: number): void => {
      for (let i = 0; i < n; i++) {
        smooth.capture(run.view);
        // Literals: a computed number passed to a function is itself a heap number in V8.
        smooth.present(run.view, i & 1 ? 0.25 : 0.75);
      }
    };
    loop(4000);
    const shown = smooth.present(run.view, 0.5);
    const grown = allocated(100, () => loop(200));
    // Two boxed numbers a frame (the hero's x and z, 16 bytes each) is all it may cost: an
    // array or an object per frame would be a hundred times that.
    expect(grown / 20_000).toBeLessThan(64);
    // And the same objects come back every frame.
    const again = smooth.present(run.view, 0.25);
    expect(again).toBe(shown);
    expect(again.enemies.x).toBe(shown.enemies.x);
    expect(again.hero).toBe(shown.hero);
  }, 120_000);

  it('paces frames out of fixed storage', () => {
    // A number returned from a call is a heap number until the caller is optimized, so bytes
    // say little here; what must hold is that a long run keeps no more than a short one.
    const pacer = new FramePacer();
    let ts = 0;
    const loop = (n: number): void => {
      for (let i = 0; i < n; i++) {
        ts += 16.6 + (i % 3) * 0.1;
        pacer.next(ts);
      }
    };
    loop(4000);
    gc();
    const before = process.memoryUsage().heapUsed;
    loop(200_000);
    gc();
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(NO_ALLOC_SLACK_BYTES);
  }, 120_000);
});
