/**
 * One night's report to Stormwatch: `night_begun` at its first step (after the Rite is sworn),
 * `night_ended` when it ends (death, leaving at an exit, past the last exit, or given up).
 * Built only while Stormwatch is on, and never for the practice yard (./index.ts).
 *
 * Each night is told once: the night gets an id when it begins, and `begun` and `ended` each
 * send at most once under it. A night that never began (given up at dusk) sends nothing. The
 * outbox keeps each event's own id through retries, and the hub dedupes by that id.
 */
import type { RiteId, RunResult } from '../rules/types';
import type { EventSink } from './client';
import { type NightStart, nightBegunPayload, nightEndedPayload } from './payload';

export interface NightReport {
  /** The night's first step: the Rite is sworn (or there was none to swear). */
  readonly begun: (rite: RiteId | undefined) => void;
  /** The night is over. */
  readonly ended: (result: RunResult) => void;
  /** The night's id, made when it began; null before. */
  readonly id: () => string | null;
}

export interface NightReportOptions {
  sink: EventSink;
  classId: NightStart['classId'];
  daily: boolean;
  /** Wall clock, ms. */
  now: () => number;
  /** A fresh id for a night. */
  newId: () => string;
}

export function createNightReport(opts: NightReportOptions): NightReport {
  let id: string | null = null;
  let start: NightStart | null = null;
  let startedAt = 0;
  let done = false;
  return {
    begun(rite) {
      if (start || done) return;
      id = opts.newId();
      startedAt = opts.now();
      start = { classId: opts.classId, rite, daily: opts.daily };
      opts.sink.emit('graveward.night_begun', nightBegunPayload(start));
    },
    ended(result) {
      if (done) return;
      done = true;
      if (!start) return;
      const payload = nightEndedPayload(start, result, opts.now() - startedAt);
      opts.sink.emit('graveward.night_ended', payload);
    },
    id: () => id,
  };
}
