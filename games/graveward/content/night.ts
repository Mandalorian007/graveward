/**
 * The shape of the night, minute by minute: how many of the dead the yard holds, who they are,
 * and the set pieces (packs that rush from one side, rings that close from every side). The
 * director (`rules/director.ts`) reads this table; `docs/design/game-design.md` prints it.
 *
 * A minute is a step: the count climbs to its number in the first seconds, holds, then stops
 * rising for a breath (`lull`) before the next minute opens with something new.
 */
import type { EnemyKind } from '../rules/types';

export interface NightStage {
  /** The minute's name in the design table (not shown to the player). */
  name: string;
  /** How many of the dead the night keeps alive through this minute. */
  alive: number;
  /** Share of ordinary rises that are wraiths, and brutes (the rest are shamblers). */
  wraith: number;
  brute: number;
  /** Seconds at the end of the minute when the count is let fall: the breath before the next. */
  lull: number;
  /**
   * The floor: at least this many of the dead are kept where the player can see them, however
   * fast the player runs or kills. In a lull the floor is `LULL_SCREEN` of it: fewer, not none.
   */
  screen: number;
  /** How many wraiths may be lunging at once (`rules/lunge.ts`). */
  lunge: number;
  /**
   * Harm that does not wait for the crowd (`rules/hazards.ts`), as a number a minute: headstones
   * thrown by Brutes in sight, and patches of grasping earth. A straight line to the next minute.
   */
  stones: number;
  earth: number;
  /**
   * How tough the dead that rise are when this minute opens, as a multiple of their life at
   * dusk. It climbs in a straight line to the next minute's number (the last to `NIGHT.dawnLife`).
   * Set minute by minute against what a build can do by then: one curve could not follow a
   * build that leaps when its oaths arrive.
   */
  life: number;
}

/** In a lull the on-screen floor falls to this share. */
export const LULL_SCREEN = 0.8;

/** Minute `i` covers 60 i to 60 i + 60 seconds. Past dawn the last row holds. */
export const NIGHT_STAGES: readonly NightStage[] = [
  {
    name: 'The first to rise',
    alive: 48,
    wraith: 0,
    brute: 0,
    lull: 5,
    screen: 50,
    lunge: 0,
    stones: 0,
    earth: 0,
    life: 1,
  },
  {
    name: 'Wraiths',
    alive: 72,
    wraith: 0.16,
    brute: 0,
    lull: 5,
    screen: 58,
    lunge: 4,
    stones: 0,
    earth: 0,
    life: 1.05,
  },
  {
    name: 'The first knight',
    alive: 86,
    wraith: 0.18,
    brute: 0,
    lull: 5,
    screen: 66,
    lunge: 4,
    stones: 0,
    earth: 0,
    life: 1.2,
  },
  {
    name: 'The heavy dead',
    alive: 102,
    wraith: 0.2,
    brute: 0.03,
    lull: 6,
    screen: 76,
    lunge: 4,
    stones: 0,
    earth: 0,
    life: 1.4,
  },
  {
    name: 'The yard fills',
    alive: 124,
    wraith: 0.22,
    brute: 0.04,
    lull: 6,
    screen: 88,
    lunge: 4,
    stones: 0,
    earth: 0,
    life: 1.8,
  },
  {
    name: 'Midnight',
    alive: 146,
    wraith: 0.22,
    brute: 0.05,
    lull: 6,
    screen: 96,
    lunge: 4,
    stones: 4,
    earth: 0,
    life: 2.6,
  },
  {
    name: 'The long dark',
    alive: 180,
    wraith: 0.26,
    brute: 0.07,
    lull: 7,
    screen: 104,
    lunge: 1,
    stones: 8,
    earth: 4,
    life: 4.2,
  },
  {
    name: 'No ground left',
    alive: 230,
    wraith: 0.28,
    brute: 0.08,
    lull: 7,
    screen: 122,
    lunge: 2,
    stones: 11,
    earth: 7,
    life: 6.5,
  },
  {
    name: 'The small hours',
    alive: 285,
    wraith: 0.3,
    brute: 0.1,
    lull: 7,
    screen: 146,
    lunge: 4,
    stones: 14,
    earth: 10,
    life: 9.5,
  },
  {
    name: 'Before the bell',
    alive: 340,
    wraith: 0.32,
    brute: 0.12,
    lull: 10,
    screen: 175,
    lunge: 6,
    stones: 18,
    earth: 14,
    life: 13,
  },
];

export interface NightEvent {
  /** Seconds into the night. */
  at: number;
  /**
   * `ring`: they climb out in a closed ring around you, in sight, and walk in.
   * `pack`: they rush in together from one side, from just past the edge of the screen.
   */
  kind: 'ring' | 'pack';
  who: Extract<EnemyKind, 'shambler' | 'wraith' | 'brute'>;
  count: number;
}

/** In order of `at`. Grave Knights (2:30, then about every 90 s) are the director's own. */
export const NIGHT_EVENTS: readonly NightEvent[] = [
  { at: 0.2, kind: 'ring', who: 'shambler', count: 10 },
  { at: 30, kind: 'pack', who: 'shambler', count: 12 },
  { at: 60, kind: 'pack', who: 'wraith', count: 8 },
  { at: 90, kind: 'ring', who: 'shambler', count: 18 },
  { at: 120, kind: 'pack', who: 'shambler', count: 20 },
  { at: 180, kind: 'pack', who: 'brute', count: 4 },
  { at: 210, kind: 'ring', who: 'shambler', count: 22 },
  { at: 270, kind: 'pack', who: 'wraith', count: 12 },
  { at: 300, kind: 'ring', who: 'shambler', count: 30 },
  { at: 360, kind: 'pack', who: 'brute', count: 6 },
  { at: 390, kind: 'pack', who: 'wraith', count: 16 },
  { at: 420, kind: 'ring', who: 'shambler', count: 44 },
  { at: 450, kind: 'pack', who: 'brute', count: 10 },
  { at: 480, kind: 'ring', who: 'shambler', count: 60 },
  { at: 510, kind: 'pack', who: 'wraith', count: 30 },
  { at: 540, kind: 'ring', who: 'shambler', count: 70 },
  { at: 570, kind: 'pack', who: 'brute', count: 12 },
];

/** Past dawn, for those who stay: these repeat, one every `LATE_EVERY` seconds. */
export const LATE_EVENTS: readonly Omit<NightEvent, 'at'>[] = [
  { kind: 'ring', who: 'shambler', count: 60 },
  { kind: 'pack', who: 'wraith', count: 30 },
  { kind: 'pack', who: 'brute', count: 12 },
];
export const LATE_EVERY = 40;
