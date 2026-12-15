/**
 * Paint the ground's sheets in workers, at boot, while the scripts and the GPU come up (about
 * 1.6 s of one core on an M4 under load, four times that on a slow phone; it was the biggest
 * single cost before the title). Each part goes to its own worker; `createGround` takes what is
 * done and paints anything missing itself, so the yard looks the same either way.
 *
 * `paintGroundEarly()` returns when every part is in (or has failed, or there are no workers):
 * main.ts awaits it before the title builds the yard.
 */
import { putPaintedGround } from './ground-painted';
// Inlined into this chunk: the workers start without waiting on one more fetch (a whole round
// trip on a slow line, about 0.9 s on Fast 3G).
import GroundWorker from './ground-worker.ts?worker&inline';
import { GROUND_PARTS, type GroundPart, type GroundParts } from './yard-ground';

let started: Promise<void> | null = null;

export function paintGroundEarly(): Promise<void> {
  started ??= paintAll();
  return started;
}

function paintAll(): Promise<void> {
  if (typeof Worker === 'undefined') return Promise.resolve();
  return Promise.all(GROUND_PARTS.map(paintOne)).then(() => undefined);
}

function paintOne(part: GroundPart): Promise<void> {
  return new Promise((done) => {
    let worker: Worker;
    try {
      worker = new GroundWorker({ name: `gw-ground-${part}` });
    } catch {
      done();
      return;
    }
    const finish = (ms: number) => {
      worker.terminate();
      // For scripts/perf-load.mjs: when each part came in, and how long its worker painted.
      performance.mark(ms < 0 ? `gw:ground-${part}-failed` : `gw:ground-${part}`, {
        detail: ms,
      });
      done();
    };
    worker.onmessage = (
      e: MessageEvent<{ part: GroundPart; data: GroundParts[GroundPart]; ms: number }>,
    ) => {
      putPaintedGround(e.data.part, e.data.data as never);
      finish(e.data.ms);
    };
    // A worker that cannot load or throws: the main thread paints that part (createGround).
    worker.onerror = () => finish(-1);
    worker.onmessageerror = () => finish(-1);
    worker.postMessage(part);
  });
}
