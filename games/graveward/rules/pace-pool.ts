/**
 * Seeded nights played side by side on worker threads, for the pacing tests: a night is a few
 * seconds of sim, and thirty-two of them in a row would make one test file the long pole of the
 * suite. Each worker loads pace-night.ts through tsx and plays its share; the nights come back
 * in seed order and are the same nights, bit for bit, as playing them here (the sim is seeded).
 *
 * Test support only: nothing in the game imports it. Node types are not in this project, so the
 * little of `node:worker_threads` it needs is declared here.
 */
import { botInput, kiteInput } from './bot';
import { type Paced, pace } from './pace-night';
import { plainChooser, plainDriver } from './plain';
import type { ClassId } from './types';

/** The kiter, the bot, or the plain player (rules/plain.ts), who also picks its own cards. */
export type Driver = 'kite' | 'bot' | 'plain';

interface Job {
  /** Marks the job as ours (a test runner may run its own files on worker threads). */
  pacePool: true;
  driver: Driver;
  seeds: number[];
  classId: ClassId;
}
interface Done {
  seeds: number[];
  nights: Paced[];
}
interface WorkerLike {
  on(event: 'message', f: (v: Done) => void): void;
  on(event: 'error', f: (e: Error) => void): void;
  on(event: 'exit', f: (code: number) => void): void;
}
interface Threads {
  Worker: new (url: URL, o: { workerData: Job; execArgv: string[] }) => WorkerLike;
  isMainThread: boolean;
  parentPort: { postMessage(v: Done): void } | null;
  workerData: Job | null;
}
declare const process: {
  getBuiltinModule(id: 'node:worker_threads'): Threads;
};

const threads = process.getBuiltinModule('node:worker_threads');

function play(job: Job): Paced[] {
  const classId = job.classId;
  if (job.driver === 'plain') {
    return job.seeds.map((s) => pace(s, plainDriver(s), { classId, choose: plainChooser(s) }));
  }
  const drive = job.driver === 'kite' ? kiteInput : botInput;
  return job.seeds.map((s) => pace(s, drive, { classId }));
}

/** The nights of `seeds` driven by `driver`, on up to `ways` threads at once. */
export function nights(
  driver: Driver,
  seeds: number[],
  ways = 4,
  classId: ClassId = 'warden',
): Promise<Paced[]> {
  const n = Math.max(1, Math.min(ways, seeds.length));
  const parts: number[][] = Array.from({ length: n }, () => []);
  // Dealt round, so each thread gets early and late seeds alike.
  for (let i = 0; i < seeds.length; i++) parts[i % n]!.push(seeds[i]!);
  const got = new Map<number, Paced>();
  return Promise.all(
    parts.map(
      (part) =>
        new Promise<void>((resolve, reject) => {
          const w = new threads.Worker(new URL(import.meta.url), {
            workerData: { pacePool: true, driver, seeds: part, classId },
            execArgv: ['--import', 'tsx'],
          });
          w.on('message', (d) => {
            for (let i = 0; i < d.seeds.length; i++) got.set(d.seeds[i]!, d.nights[i]!);
            resolve();
          });
          w.on('error', reject);
          w.on('exit', (code) => {
            if (code !== 0) reject(new Error(`pace worker exited with ${code}`));
          });
        }),
    ),
  ).then(() => seeds.map((s) => got.get(s)!));
}

// Run as a worker: play the share and send it back.
if (!threads.isMainThread && threads.workerData?.pacePool === true && threads.parentPort) {
  const job = threads.workerData;
  threads.parentPort.postMessage({ seeds: job.seeds, nights: play(job) });
}
