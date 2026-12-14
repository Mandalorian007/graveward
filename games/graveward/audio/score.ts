/**
 * The night's music, as a pure planner. `planBar` writes one bar of notes for a mood at a
 * tension; `layerGains` says how loud each looping bed should be. The director (`music.ts`)
 * only turns these into voices, so everything here is deterministic and tested in Node.
 *
 * The music is in D, minor and modal: aeolian at rest, phrygian (the flat second) when the night
 * presses in, dorian on the title, a bright ionian at dawn. Bells carry short motifs in
 * eight-bar phrases; every phrase rolls whether the motif is stated, wandered around, or left
 * out, and where it is transposed, so ten minutes never loop. Under it: a distant toll that
 * comes more often as the night goes on, bowed strings, a heartbeat when life runs low, and
 * drums for the elite and the boss. Over it all, the yard: creaks, the dead rising, a crow.
 *
 * The night has a shape and the music follows it (`nightShape`, from `content/night.ts`):
 * strings come in with the wraiths (minute 2), the toll doubles then, the flat second arrives
 * with the long dark (minute 7), the toll doubles again when no ground is left (minute 8) and
 * the drums start in the small hours (minute 9). Each minute's lull lets all of it fall back.
 */
import { NIGHT_STAGES, type NightStage } from '../content/night';
import type { MusicMood } from './index';

export type Inst =
  'bell' | 'toll' | 'glass' | 'string' | 'drum' | 'heart' | 'creak' | 'rise' | 'crow';

export interface NoteEvent {
  inst: Inst;
  /** Beats after the start of the bar. */
  beat: number;
  /** MIDI note (ignored by unpitched instruments). */
  midi: number;
  /** 0..1. */
  gain: number;
  /** -1..1. */
  pan: number;
}

export type Layer = 'drone' | 'dread' | 'dawn' | 'wind';
export const LAYERS: readonly Layer[] = ['drone', 'dread', 'dawn', 'wind'];

export const BEATS = 4;
/** D4. */
const ROOT = 62;

const SCALES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  ionian: [0, 2, 4, 5, 7, 9, 11],
} as const;
type Scale = keyof typeof SCALES;

/** Short bell figures: [scale degree, beat within a two-bar span]. */
const MOTIFS: readonly (readonly [number, number])[][] = [
  [
    [4, 0],
    [3, 1.5],
    [0, 3],
  ],
  [
    [0, 0],
    [2, 1],
    [1, 2],
    [-1, 4],
  ],
  [
    [7, 0],
    [5, 2],
    [4, 3],
    [2, 5],
  ],
  [
    [4, 0],
    [5, 0.5],
    [4, 1],
    [1, 3],
  ],
  [
    [0, 0],
    [4, 2],
    [3, 4],
    [5, 6],
  ],
  [
    [2, 0],
    [1, 1],
    [0, 2],
    [-3, 4],
  ],
  [
    [6, 0],
    [4, 1.5],
    [5, 3],
    [3, 4.5],
    [0, 6],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 2],
    [-2, 3],
  ],
];

/** Deterministic hash to [0, 1). */
export function hash01(a: number, b: number, c = 0): number {
  let h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2246822519;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The night the score is written for, in seconds: the ten minutes of `content/night.ts`. */
export const NIGHT_SECONDS = NIGHT_STAGES.length * 60;
/** How far the shape falls in a minute's lull, and how long a new minute takes to arrive. */
const LULL_DIP = 0.12;
const MINUTE_RAMP = 6;

/** How full minute `i` is, 0..1: its count of the dead between the first minute's and the last's. */
function stageLevel(i: number): number {
  const first = (NIGHT_STAGES[0] as NightStage).alive;
  const last = (NIGHT_STAGES[NIGHT_STAGES.length - 1] as NightStage).alive;
  const at = (NIGHT_STAGES[Math.max(0, Math.min(NIGHT_STAGES.length - 1, i))] as NightStage).alive;
  // A square root: the ear hears the yard double, not add.
  return Math.sqrt(clamp01((at - first) / Math.max(1, last - first)));
}

/**
 * The shape of the night at `seconds`, 0..1, read from the same table the director spawns from
 * (`NIGHT_STAGES`): each minute is a step up that arrives over its first seconds, and each ends
 * in its lull, where the shape falls back for a breath before the next minute opens. 1 from the
 * last minute's arrival on, and past dawn.
 */
export function nightShape(seconds: number): number {
  const n = NIGHT_STAGES.length;
  if (!(seconds > 0)) return 0;
  if (seconds >= n * 60) return 1;
  const i = Math.floor(seconds / 60);
  const into = seconds - i * 60;
  const here = stageLevel(i);
  const before = i > 0 ? stageLevel(i - 1) - LULL_DIP : 0;
  let v = before + (here - before) * smooth(0, MINUTE_RAMP, into);
  const lull = (NIGHT_STAGES[i] as NightStage).lull;
  v -= LULL_DIP * smooth(60 - lull, 60 - lull + 2, into);
  return clamp01(v);
}

/**
 * How tense the music is, 0..1, from how far the night has gone and how much life is left.
 * The night climbs minute by minute (`nightShape`); low life pushes it further.
 */
export function tensionOf(night01: number, life01: number): number {
  const hurt = 1 - clamp01(life01);
  return clamp01(0.15 + 0.8 * nightShape(night01 * NIGHT_SECONDS) + 0.35 * hurt * hurt);
}

/** How close to death, 0..1: the heartbeat. Silent above 60% life. */
export function dangerOf(life01: number): number {
  return smooth(0.6, 0.12, clamp01(life01));
}

/** Seconds in one bar of `mood` at `tension`. */
export function barSeconds(mood: MusicMood, tension: number): number {
  return (BEATS * 60) / bpmOf(mood, tension);
}

export function bpmOf(mood: MusicMood, tension: number): number {
  switch (mood) {
    case 'title':
      return 52;
    case 'night':
      return 56 + 16 * clamp01(tension);
    case 'elite':
      return 76;
    case 'boss':
      return 88;
    case 'dawn':
      return 54;
    default:
      return 60;
  }
}

/** Target gains of the looping beds for a mood. Writes into `out` (indexed like `LAYERS`). */
export function layerGains(
  mood: MusicMood,
  tension: number,
  out: Float32Array = new Float32Array(4),
): Float32Array {
  const t = clamp01(tension);
  let drone = 0;
  let dread = 0;
  let dawn = 0;
  let wind = 0;
  switch (mood) {
    case 'title':
      drone = 0.7;
      wind = 0.55;
      break;
    case 'night':
      drone = 0.75 + 0.2 * t;
      dread = 0.9 * smooth(0.3, 1, t);
      wind = 0.85 - 0.35 * t;
      break;
    case 'elite':
      drone = 1;
      dread = 0.75;
      wind = 0.45;
      break;
    case 'boss':
      drone = 1;
      dread = 1;
      wind = 0.3;
      break;
    case 'dawn':
      drone = 0.2;
      dawn = 1;
      wind = 0.3;
      break;
    default:
      break;
  }
  out[0] = drone;
  out[1] = dread;
  out[2] = dawn;
  out[3] = wind;
  return out;
}

function scaleOf(mood: MusicMood, tension: number): Scale {
  if (mood === 'dawn') return 'ionian';
  if (mood === 'title') return 'dorian';
  if (mood === 'boss' || mood === 'elite') return 'phrygian';
  return tension > 0.65 ? 'phrygian' : 'aeolian';
}

/** MIDI note of scale `degree` (any integer, wraps by octaves) above `root`. */
export function degreeToMidi(scale: readonly number[], degree: number, root = ROOT): number {
  const n = scale.length;
  const oct = Math.floor(degree / n);
  const i = degree - oct * n;
  return root + 12 * oct + (scale[i] as number);
}

/**
 * One bar of `mood`. Pure: the same arguments always give the same notes.
 * `tension` and `danger` are 0..1 (see `tensionOf`, `dangerOf`).
 */
export function planBar(
  mood: MusicMood,
  bar: number,
  tension: number,
  danger: number,
  seed = 1,
): NoteEvent[] {
  const out: NoteEvent[] = [];
  if (mood === 'silent') return out;
  const t = clamp01(tension);
  const scale = SCALES[scaleOf(mood, t)];
  const r = (salt: number) => hash01(seed, bar, salt);
  const phrase = Math.floor(bar / 8);
  const pos = bar % 8;
  const rp = (salt: number) => hash01(seed + 7, phrase, salt);
  const pan = (salt: number) => (r(salt) * 2 - 1) * 0.6;

  // --- bells: an eight-bar phrase states a motif, wanders, or rests --------------
  const busy = mood === 'boss' ? 0.9 : mood === 'elite' ? 0.7 : 0.45 + 0.35 * t;
  const kindRoll = rp(1);
  const kind =
    phrase === 0 || kindRoll < busy * 0.6 ? 'motif' : kindRoll < busy ? 'wander' : 'rest';
  const bellGain = mood === 'dawn' || mood === 'title' ? 0.55 : 0.45;
  if (kind === 'motif') {
    const motif = MOTIFS[Math.floor(rp(2) * MOTIFS.length)] as (readonly [number, number])[];
    // Stated at bar 0, answered at bar 4 a step or a fourth away.
    const shift = pos < 4 ? 0 : ([0, -1, 3, 2, -2][Math.floor(rp(3) * 5)] as number);
    const local = pos % 4;
    if (local < 2) {
      for (const [deg, beat] of motif) {
        const b = beat - local * BEATS;
        if (b < 0 || b >= BEATS) continue;
        out.push({
          inst: 'bell',
          beat: b,
          midi: degreeToMidi(scale, deg + shift),
          gain: bellGain * (0.8 + 0.2 * r(10 + beat)),
          pan: pan(20 + beat),
        });
      }
    }
  } else if (kind === 'wander' && r(4) < 0.55) {
    const deg = Math.floor(r(5) * 9) - 1;
    out.push({
      inst: 'bell',
      beat: Math.floor(r(6) * 8) / 2,
      midi: degreeToMidi(scale, deg),
      gain: bellGain * 0.7,
      pan: pan(7),
    });
  }

  // --- the distant toll ---------------------------------------------------------
  const tollEvery =
    mood === 'boss'
      ? 1
      : mood === 'elite'
        ? 2
        : mood === 'night'
          ? t < 0.4
            ? 8
            : t < 0.75
              ? 4
              : 2
          : 8;
  if (bar % tollEvery === 0 && !(mood === 'dawn' && pos !== 0)) {
    // The boss's toll swings between D and the tritone.
    const midi = mood === 'boss' && (bar & 1) === 1 ? 44 : mood === 'dawn' ? 57 : 50;
    out.push({
      inst: 'toll',
      beat: 0,
      midi,
      gain: mood === 'night' ? 0.5 + 0.3 * t : 0.7,
      pan: -0.2,
    });
  }

  // --- glass: high, rare, more often when calm ----------------------------------
  const glassChance =
    mood === 'dawn' ? 0.6 : mood === 'title' ? 0.35 : mood === 'night' ? 0.25 * (1 - t) : 0;
  if (r(30) < glassChance) {
    out.push({
      inst: 'glass',
      beat: Math.floor(r(31) * 8) / 2,
      midi: degreeToMidi(scale, Math.floor(r(32) * 7), ROOT + 24),
      gain: 0.5,
      pan: pan(33),
    });
  }

  // --- bowed strings under the tension ------------------------------------------
  if ((mood === 'night' && t > 0.3) || mood === 'elite' || mood === 'boss' || mood === 'dawn') {
    if (mood === 'boss' || mood === 'elite') {
      // An ostinato: root, then the flat second.
      out.push({ inst: 'string', beat: 0, midi: 50, gain: 0.7, pan: -0.3 });
      out.push({ inst: 'string', beat: 2, midi: pos % 2 === 0 ? 51 : 50, gain: 0.55, pan: 0.3 });
    } else if (bar % 2 === 0) {
      const choices = mood === 'dawn' ? [50, 54, 57] : [50, 46, 45, 51];
      const midi = choices[Math.floor(r(40) * choices.length)] as number;
      out.push({ inst: 'string', beat: 0, midi, gain: 0.3 + 0.5 * t, pan: pan(41) });
    }
  }

  // --- drums -----------------------------------------------------------------------
  const drums =
    mood === 'boss'
      ? [0, 0.75, 1.5, 2, 2.5, 3, 3.5]
      : mood === 'elite'
        ? [0, 1.5, 2, 3]
        : mood === 'night' && t > 0.8
          ? [0, 2]
          : [];
  for (const b of drums) {
    const accent = b === 0 || b === 2;
    out.push({ inst: 'drum', beat: b, midi: 0, gain: accent ? 0.9 : 0.5, pan: 0 });
  }

  // --- the heartbeat ---------------------------------------------------------------
  const d = clamp01(danger);
  if (d > 0.05 && mood !== 'dawn' && mood !== 'title') {
    const beats = d > 0.7 ? [0, 1, 2, 3] : [0, 2];
    for (const b of beats)
      out.push({ inst: 'heart', beat: b, midi: 0, gain: 0.3 + 0.7 * d, pan: 0 });
  }

  // --- the yard --------------------------------------------------------------------
  if (mood === 'night' || mood === 'title') {
    if (r(50) < 0.06 + 0.12 * t) {
      out.push({ inst: 'rise', beat: r(51) * 3, midi: 0, gain: 0.8, pan: pan(52) * 1.5 });
    }
    if (r(53) < 0.07)
      out.push({ inst: 'creak', beat: r(54) * 3, midi: 0, gain: 0.8, pan: pan(55) * 1.5 });
    if (r(56) < 0.06)
      out.push({ inst: 'crow', beat: r(57) * 3, midi: 0, gain: 0.8, pan: pan(58) * 1.5 });
  } else if (mood === 'elite' && r(50) < 0.12) {
    out.push({ inst: 'rise', beat: r(51) * 3, midi: 0, gain: 0.8, pan: pan(52) * 1.5 });
  }

  for (const n of out) n.pan = Math.max(-1, Math.min(1, n.pan));
  return out;
}
