/**
 * The two events a night sends to Stormwatch, built from the night's own numbers. Pure: no
 * engine, no clock, no storage; the night reporter (./night.ts) hands in the wall clock.
 *
 * The hub's manifest is built to exactly these payloads (docs/stormwatch.md). It is strict: an
 * undeclared key gets the event rejected, so optional fields are left out, never `undefined`.
 * Every number is whole and non-negative, and capped where the hub caps it.
 */
import type { ClassId, RiteId, RunResult } from '../rules/types';

export type NightBegun = {
  class: ClassId;
  rite?: RiteId;
  /** Only on the daily night, and then true. */
  daily?: true;
};

export type NightEnded = {
  won: boolean;
  /** The larger of the wall clock and the play time, ms, at most 7 days. */
  duration_ms: number;
  /** Night clock seconds played, at most `duration_ms / 1000`. */
  play_seconds: number;
  class: ClassId;
  rite?: RiteId;
  daily?: true;
  level: number;
  /** The dead killed ("RISEN SLAIN"). */
  slain: number;
  /** Elites killed, the Bell-Eater counted. */
  elites: number;
  boss_felled: boolean;
  /** Times the player chose to stay past an exit. */
  tier: number;
  /** The plain cause of death, at most 64 characters. Only on a lost night that had one. */
  death_by?: string;
};

/** The event map the outbox is typed with. */
export type NightEvents = {
  'graveward.night_begun': NightBegun;
  'graveward.night_ended': NightEnded;
};

export type NightEventType = keyof NightEvents;

export const NIGHT_LIMITS = {
  durationMs: 7 * 24 * 60 * 60 * 1000,
  level: 999,
  slain: 1_000_000,
  deathBy: 64,
} as const;

/** What is known of a night when it begins (after the Rite is sworn). */
export interface NightStart {
  classId: ClassId;
  rite?: RiteId | undefined;
  daily: boolean;
}

/** A whole, non-negative number no larger than `max`. */
function whole(n: number | undefined, max = Number.MAX_SAFE_INTEGER): number {
  if (n === undefined || !Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), max);
}

/**
 * Times the player stayed past an exit: the run's difficulty tier (`RunView.tier`, +1 at each
 * stay). The result does not carry the view, so it is read from the night's marks, where the
 * rules put one `stay` mark at each `tier++` (rules/run.ts) and never drop one (rules/tally.ts
 * keeps room for every mark but level-ups). A result without stats (built outside the rules)
 * stayed nowhere.
 */
export function tierOf(result: Pick<RunResult, 'stats'>): number {
  const marks = result.stats?.marks;
  if (!marks) return 0;
  let n = 0;
  for (const m of marks) if (m.kind === 'stay') n++;
  return n;
}

export function nightBegunPayload(start: NightStart): NightBegun {
  const out: NightBegun = { class: start.classId };
  if (start.rite) out.rite = start.rite;
  if (start.daily) out.daily = true;
  return out;
}

/**
 * The night's end. `wallMs`: the wall clock from the night's first step to its end. The rite is
 * the one sworn at the start, else the one the result's build holds.
 */
export function nightEndedPayload(
  start: NightStart,
  result: RunResult,
  wallMs: number,
): NightEnded {
  const playMs = whole(result.time) * 1000;
  const duration = Math.min(Math.max(whole(wallMs), playMs), NIGHT_LIMITS.durationMs);
  const out: NightEnded = {
    won: result.won === true,
    duration_ms: duration,
    play_seconds: Math.min(whole(result.time), Math.floor(duration / 1000)),
    class: start.classId,
    level: whole(result.level, NIGHT_LIMITS.level),
    slain: whole(result.kills, NIGHT_LIMITS.slain),
    elites: whole(result.elitesSlain) + (result.bossSlain ? 1 : 0),
    boss_felled: result.bossSlain === true,
    tier: tierOf(result),
  };
  const rite = start.rite ?? result.build?.rites?.[0];
  if (rite) out.rite = rite;
  if (start.daily) out.daily = true;
  const cause = result.death?.text.trim();
  if (!out.won && cause) out.death_by = cause.slice(0, NIGHT_LIMITS.deathBy);
  return out;
}
