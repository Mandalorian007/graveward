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
  /**
   * The most Brutes on the field at once this minute, set pieces included (w13: packs of 7 to 10
   * boxed a first-time player in by minute 6). A rise past it is a shambler.
   */
  brutes: number;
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
    brutes: 0,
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
    brutes: 0,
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
    brutes: 0,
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
    brutes: 3,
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
    brutes: 4,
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
    brutes: 5,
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
    brutes: 6,
    lull: 7,
    screen: 104,
    lunge: 1,
    stones: 6,
    earth: 4,
    life: 4.2,
  },
  {
    name: 'No ground left',
    alive: 230,
    wraith: 0.28,
    brute: 0.08,
    brutes: 7,
    lull: 7,
    screen: 122,
    lunge: 2,
    stones: 9,
    earth: 7,
    life: 6.5,
  },
  {
    name: 'The small hours',
    alive: 285,
    wraith: 0.3,
    brute: 0.1,
    brutes: 8,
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
    brutes: 9,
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
   * `wave`: they climb out together across the front (`FRONTS`), in sight, and walk in.
   * `pack`: they rush in together from the front, from just past the edge of the screen.
   * `ring`: a surround. The ground marks where they will climb out (`FRONTS.warn` seconds), then
   * they rise in a closed ring at those marks and walk in. At most two a night (5:45 and 9:00).
   */
  kind: 'wave' | 'ring' | 'pack';
  who: Extract<EnemyKind, 'shambler' | 'wraith' | 'brute'>;
  count: number;
  /** A wave: metres nearer than the usual (the night's first, so it is met at once). */
  near?: number;
}

/**
 * In order of `at`. Grave Knights (2:30, then about every 90 s) are the director's own.
 * w13 (fronts): the rings that came every minute or two are waves from the front now, so there
 * is always a side to run to. The two rings left are the night's surrounds, warned on the ground.
 */
export const NIGHT_EVENTS: readonly NightEvent[] = [
  { at: 0.2, kind: 'wave', who: 'shambler', count: 10, near: 5 },
  { at: 30, kind: 'wave', who: 'shambler', count: 14 },
  { at: 60, kind: 'pack', who: 'wraith', count: 8 },
  { at: 90, kind: 'wave', who: 'shambler', count: 18 },
  { at: 120, kind: 'pack', who: 'shambler', count: 20 },
  { at: 180, kind: 'pack', who: 'brute', count: 4 },
  { at: 210, kind: 'wave', who: 'shambler', count: 22 },
  { at: 270, kind: 'pack', who: 'wraith', count: 12 },
  { at: 300, kind: 'pack', who: 'brute', count: 6 },
  { at: 345, kind: 'ring', who: 'shambler', count: 30 },
  { at: 390, kind: 'pack', who: 'wraith', count: 16 },
  { at: 420, kind: 'wave', who: 'shambler', count: 36 },
  { at: 450, kind: 'pack', who: 'brute', count: 10 },
  { at: 480, kind: 'wave', who: 'shambler', count: 45 },
  { at: 510, kind: 'pack', who: 'wraith', count: 30 },
  { at: 538, kind: 'ring', who: 'shambler', count: 34 },
  { at: 541, kind: 'wave', who: 'shambler', count: 28 },
  { at: 570, kind: 'pack', who: 'brute', count: 12 },
];

/** Past dawn, for those who stay: these repeat, one every `LATE_EVERY` seconds. */
export const LATE_EVENTS: readonly Omit<NightEvent, 'at'>[] = [
  { kind: 'wave', who: 'shambler', count: 60 },
  { kind: 'pack', who: 'wraith', count: 30 },
  { kind: 'pack', who: 'brute', count: 12 },
];
export const LATE_EVERY = 40;

const DEG = Math.PI / 180;

/**
 * Fronts (w13): the dead come from one side at a time, so moving round the yard pays. The director
 * faces the front at a feature of the yard (`FRONT_ANCHORS`) as seen from the hero, and raises
 * `share` of the trickle and every pack and wave inside a `span` facing it: one arc (`single`
 * wide) or, on a `pincer` front, two arcs (`pincerArc` each) at the span's ends. The rest rise
 * on the flanks between the span and the open side. The open side is `open` wide, opposite the
 * front, and nothing new rises there. It is never straight behind the way the hero walked over the
 * last `walkSpan` seconds (it keeps `behind` from that bearing), so a runner keeps room. A front
 * holds `holdMin` to `holdMax` seconds, then swings `swingMin` to `swingMax` to another feature.
 */
export const FRONTS = {
  share: 0.7,
  /** Of the trickle, this share rises ahead of a walker instead (beside the open side, not in it). */
  meet: 0.15,
  /** For the night's first seconds all of it does: whichever way you set off, you meet the dead. */
  opening: 8,
  span: 150 * DEG,
  single: 110 * DEG,
  pincer: 0.35,
  pincerArc: 50 * DEG,
  open: 120 * DEG,
  holdMin: 20,
  holdMax: 40,
  swingMin: 60 * DEG,
  swingMax: 150 * DEG,
  /** Closer than this to its feature the front keeps the bearing it had. */
  near: 10,
  walkSpan: 2,
  /** Metres over `walkSpan` that count as walking somewhere. */
  walkMin: 2,
  behind: 60 * DEG,
  /** A ring's warning: seconds, and marks on the ground round it. */
  warn: 2,
  warnMarks: 12,
} as const;

/** Where a front faces: a feature of the yard, map coordinates (`rules/yard.ts`). */
export interface FrontAnchor {
  name: string;
  e: number;
  n: number;
}

export const FRONT_ANCHORS: readonly FrontAnchor[] = [
  { name: 'the great gate', e: 0, n: 104 },
  // The chapel crypt's door (world 0, -16).
  { name: 'the chapel crypt', e: -11.3, n: 11.3 },
  { name: 'the vault doors', e: 66, n: 40 },
  { name: 'the old rows', e: 70, n: -30 },
  { name: 'the yew treeline', e: 2, n: -50 },
  { name: 'the drowned tower', e: -74, n: -62 },
  { name: 'the bell house', e: -88, n: 60 },
];
