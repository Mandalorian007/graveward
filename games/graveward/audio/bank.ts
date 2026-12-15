/**
 * Every sound in Graveward, as data. Each entry is an engine `SoundSpec` (layers of oscillators,
 * seeded noise and crackle, each with an envelope and filters) that the engine renders once into
 * a buffer with an `OfflineAudioContext`, so the game ships no audio files.
 *
 * Plus how each sound may be played: its bus, its rate gate (so a horde never machine-guns),
 * its priority in the shared voice pool, its per-sound voice cap and its pitch jitter.
 *
 * The palette, in plain words:
 * - iron is struck metal and wood; candle is breath and warm tone; bone is dry clatter;
 * - the four states keep the colour logic in sound: graves are low and earthy, pinned is cold
 *   metal, candlelight is a warm major swell, named is a sharp high glint;
 * - the Passing Bell's toll is the signature: a real bell's partials (hum, prime, minor tierce,
 *   quint, nominal) with a beating pair, so it sounds like bronze and not a beep.
 */
import {
  type Envelope,
  type FilterSpec,
  type Layer,
  loopSafeFreq,
  type NoiseColor,
  type OscSource,
  pluck,
  type SoundSpec,
} from '@thunderclap-engine/engine/audio';
import type { StateId } from '../rules/types';
import type { GateRule } from './limit';

export type SoundBus = 'sfx' | 'ui' | 'music';

export interface BankEntry {
  spec: SoundSpec;
  bus: SoundBus;
  /** Rate limit. */
  gate: GateRule;
  /** Rank in the shared one-shot pool: 0 trivia (shards, states), 3 never cut (stingers). */
  priority: number;
  /** Simultaneous plays of this one sound (the engine steals its oldest past this). */
  maxVoices: number;
  /** Random pitch either way, in semitones. */
  vary: number;
  /** Mix level, 0..1. */
  gain: number;
}

// ------------------------------------------------------------------ helpers ----

const env = (attack: number, decay: number, sustain = 0, release = 0.05, hold = 0): Envelope => ({
  attack,
  hold,
  decay,
  sustain,
  release,
  curve: 'exp',
});

type OscExtra = Partial<Omit<OscSource, 'type' | 'wave' | 'freq'>>;
const osc = (wave: OscSource['wave'], freq: number, extra: OscExtra = {}): OscSource => ({
  type: 'osc',
  wave,
  freq,
  ...extra,
});
const sine = (freq: number, extra: OscExtra = {}) => osc('sine', freq, extra);
const noise = (color: NoiseColor, seed = 1) => ({ type: 'noise' as const, color, seed });
const crackle = (density: number, seed = 1, clickDecay = 0.004) => ({
  type: 'crackle' as const,
  density,
  seed,
  clickDecay,
});
const lp = (freq: number, freqEnd?: number, q = 0.7): FilterSpec =>
  freqEnd === undefined ? { type: 'lowpass', freq, q } : { type: 'lowpass', freq, freqEnd, q };
const hp = (freq: number, freqEnd?: number, q = 0.7): FilterSpec =>
  freqEnd === undefined ? { type: 'highpass', freq, q } : { type: 'highpass', freq, freqEnd, q };
const bp = (freq: number, q = 1, freqEnd?: number): FilterSpec =>
  freqEnd === undefined ? { type: 'bandpass', freq, q } : { type: 'bandpass', freq, freqEnd, q };
const peak = (freq: number, q: number, gain: number): FilterSpec => ({
  type: 'peaking',
  freq,
  q,
  gain,
});

/**
 * A struck bell: real church-bell partial ratios (hum 0.5, prime 1, minor tierce 1.2, quint 1.5,
 * nominal 2, then the bright upper partials), each decaying at its own pace, a slightly detuned
 * twin of the prime for the slow beating, and a short metal strike. `ring` scales every decay.
 */
function bell(f: number, start: number, gain: number, ring = 1, bright = 1): Layer[] {
  const P = [0.5, 1, 1.002, 1.2, 1.5, 2, 2.5, 3, 4.2];
  const D = [4.2, 3.4, 3.2, 2.6, 2.1, 2.4, 1.3, 1.0, 0.5];
  const G = [0.45, 0.55, 0.3, 0.32, 0.22, 0.48, 0.18 * bright, 0.15 * bright, 0.1 * bright];
  const out: Layer[] = [];
  for (let i = 0; i < P.length; i++) {
    const freq = f * (P[i] as number);
    if (freq > 16000) continue;
    out.push({
      source: sine(freq),
      env: pluck((D[i] as number) * ring, 0.003),
      gain: gain * (G[i] as number),
      start,
    });
  }
  out.push({
    source: noise('white', 7),
    env: pluck(0.04),
    gain: gain * 0.25 * bright,
    start,
    filter: bp(Math.min(9000, f * 8), 2),
  });
  return out;
}

/** A small, bright FM bell (chimes, the level-up arpeggio, music notes). */
const chime = (f: number, start: number, gain: number, decay = 0.9, ratio = 3.5): Layer => ({
  source: sine(f, { fm: { ratio, index: 1.3, indexEnd: 0 } }),
  env: pluck(decay, 0.002),
  gain,
  start,
});

/** One raven caw: a nasal, rough saw through a throat formant, falling a little. */
function caw(start: number, gain: number, pitch = 620, seed = 1): Layer[] {
  return [
    {
      source: osc('sawtooth', pitch, { freqEnd: pitch * 0.8, vibrato: { rate: 34, depth: 45 } }),
      env: env(0.012, 0.12, 0.45, 0.06),
      gate: 0.16,
      gain,
      start,
      filter: [bp(1350, 3), hp(450)],
    },
    {
      source: noise('white', seed),
      env: env(0.01, 0.12, 0.2, 0.05),
      gate: 0.14,
      gain: gain * 0.35,
      start,
      filter: bp(1900, 2),
    },
  ];
}

/** A sung "aah": detuned saws through two vowel formants. */
function choir(freqs: readonly number[], start: number, gain: number, e: Envelope): Layer[] {
  const out: Layer[] = [];
  freqs.forEach((f, i) => {
    for (const d of [-9, 8]) {
      out.push({
        source: osc('sawtooth', f, { detune: d, vibrato: { rate: 4.6 + i * 0.3, depth: 10 } }),
        env: e,
        gain: gain / freqs.length,
        start,
        pan: (i / Math.max(1, freqs.length - 1) - 0.5) * 0.6 * Math.sign(d),
        filter: [lp(2600), peak(720, 3, 14), peak(1150, 4, 10), hp(150)],
      });
    }
  });
  return out;
}

const spec = (duration: number, layers: Layer[], normalize = 0.85): SoundSpec => ({
  duration,
  layers,
  normalize,
});

/** Common rule shapes. */
const GATE = {
  cast: { minGap: 0.06, burst: 6, window: 0.5 },
  hit: { minGap: 0.035, burst: 8, window: 0.5 },
  kill: { minGap: 0.045, burst: 7, window: 0.5 },
  state: { minGap: 0.12, burst: 4, window: 0.6 },
  stinger: { minGap: 0.25, burst: 3, window: 1.5 },
  small: { minGap: 0.3, burst: 3, window: 1.5 },
  event: { minGap: 0.3 },
  ui: { minGap: 0.03 },
} satisfies Record<string, GateRule>;

const sfx = (
  s: SoundSpec,
  gate: GateRule,
  priority: number,
  gain: number,
  vary = 0,
  maxVoices = 4,
): BankEntry => ({ spec: s, bus: 'sfx', gate, priority, gain, vary, maxVoices });

// ------------------------------------------------------------- the bank ----

const D3 = 146.83;
/** Pinned's voice: the FM ratio of cold struck iron. Only Pinned's tick and stingers use it. */
const IRON = 3.01;
/** Named's voice: the FM ratio of its glint. Only Named's tick and stingers use it. */
const GLINT = Math.SQRT2;
const LOOP = 8;
const lf = (f: number) => loopSafeFreq(f, LOOP);

export const BANK = {
  // ---- skills: cast ---------------------------------------------------------
  /** Gravedigger's Arc: a heavy spade whoosh, then the bite of earth. */
  'cast.arc': sfx(
    spec(0.5, [
      { source: noise('white', 11), env: env(0.07, 0.22), filter: bp(500, 1.1, 2200), gain: 0.9 },
      { source: noise('pink', 12), env: env(0.05, 0.18), filter: lp(900), gain: 0.4 },
      { source: noise('brown', 13), env: pluck(0.14), start: 0.17, filter: lp(380), gain: 0.6 },
      { source: sine(95, { freqEnd: 52 }), env: pluck(0.13), start: 0.17, gain: 0.45 },
    ]),
    GATE.cast,
    2,
    0.55,
    1.2,
  ),
  /** Coffin Nails: three quick iron whistles leaving the hand. */
  'cast.nails': sfx(
    spec(0.28, [
      ...[0, 0.035, 0.07].map(
        (t, i): Layer => ({
          source: noise('white', 21 + i),
          env: env(0.004, 0.07),
          start: t,
          filter: bp(3200 + i * 500, 3, 5200),
          gain: 0.6,
          pan: (i - 1) * 0.3,
        }),
      ),
      { source: sine(2600, { freqEnd: 1900 }), env: pluck(0.05), gain: 0.1 },
    ]),
    GATE.cast,
    2,
    0.42,
    1,
  ),
  /** Hearse Wheel: a rumbling, rattling roll with a little fire in it. */
  'cast.wheel': sfx(
    spec(1.0, [
      {
        source: noise('brown', 31),
        env: env(0.08, 0.75, 0.2, 0.15),
        filter: lp(300),
        tremolo: { rate: 11, depth: 0.65 },
        gain: 1,
      },
      {
        source: osc('sawtooth', 52, { freqEnd: 44 }),
        env: env(0.06, 0.7, 0.2, 0.15),
        filter: lp(220),
        tremolo: { rate: 11, depth: 0.5 },
        gain: 0.35,
      },
      { source: crackle(70, 32), env: env(0.05, 0.8), filter: bp(2200, 0.8), gain: 0.25 },
    ]),
    GATE.cast,
    2,
    0.5,
    0.8,
    3,
  ),
  /** Vigil Candles: a soft ignite, a warm breath of flame. */
  'cast.candle': sfx(
    spec(0.6, [
      { source: noise('pink', 41), env: env(0.03, 0.3), filter: lp(280, 2800), gain: 0.6 },
      { source: osc('triangle', 220, { freqEnd: 330 }), env: env(0.02, 0.4), gain: 0.14 },
      { source: crackle(35, 42), env: env(0.05, 0.45), filter: hp(1600), gain: 0.18 },
    ]),
    GATE.cast,
    2,
    0.4,
    1,
  ),
  /** Passing Bell: the toll. The signature sound of the game. */
  'cast.bell': sfx(
    spec(4.6, [...bell(D3, 0, 1, 1.05), { source: sine(73.4), env: env(0.01, 2.5), gain: 0.25 }]),
    { minGap: 0.4 },
    3,
    0.8,
    0.4,
    3,
  ),
  /** Last Words: a chisel scraping an epitaph, with a thin ringing tone. */
  'cast.words': sfx(
    spec(0.65, [
      {
        source: noise('white', 51),
        env: env(0.02, 0.3, 0.3, 0.1),
        gate: 0.4,
        filter: bp(2300, 4),
        tremolo: { rate: 23, depth: 0.85 },
        gain: 0.7,
      },
      { source: noise('pink', 52), env: env(0.05, 0.35), filter: bp(900, 2), gain: 0.25 },
      { source: sine(1174, { freqEnd: 1108 }), env: env(0.01, 0.5), gain: 0.08 },
    ]),
    GATE.cast,
    2,
    0.45,
    0.6,
  ),
  /** Pallbearers: a coffin slammed down. Wood, weight and dust. */
  'cast.coffin': sfx(
    spec(0.75, [
      { source: sine(72, { freqEnd: 34 }), env: pluck(0.35), gain: 1 },
      { source: noise('brown', 61), env: pluck(0.25), filter: lp(420), gain: 0.8 },
      {
        source: osc('triangle', 195, { freqEnd: 160 }),
        env: pluck(0.09),
        filter: bp(210, 2),
        gain: 0.5,
      },
      { source: noise('pink', 62), env: pluck(0.045), filter: bp(1300, 1), gain: 0.45 },
      { source: noise('pink', 63), env: env(0.05, 0.4), start: 0.04, filter: lp(700), gain: 0.15 },
    ]),
    GATE.cast,
    2,
    0.7,
    0.8,
  ),
  /** Grasping Plot: earth cracking open, hands clawing through. */
  'cast.plot': sfx(
    spec(0.85, [
      {
        source: noise('brown', 71),
        env: env(0.1, 0.6),
        filter: lp(700),
        tremolo: { rate: 7, depth: 0.5 },
        gain: 0.8,
      },
      { source: crackle(90, 72, 0.01), env: env(0.06, 0.65), filter: bp(650, 0.8), gain: 0.7 },
      { source: sine(58), env: env(0.12, 0.5), gain: 0.35 },
    ]),
    GATE.cast,
    2,
    0.55,
    1,
  ),
  /**
   * Fence Line: iron tearing up through the earth, picket after picket. The pickets clank short
   * and dry: a long ring would be Pinned's struck iron, and Pinned's tick speaks when they pin.
   */
  'cast.fence': sfx(
    spec(0.5, [
      { source: noise('brown', 301), env: env(0.02, 0.3), filter: lp(520), gain: 0.7 },
      ...[0, 0.04, 0.08, 0.12, 0.16].map(
        (t, i): Layer => ({
          source: sine(1180 + i * 130, { fm: { ratio: 2.41, index: 1.4, indexEnd: 0 } }),
          env: pluck(0.045, 0.002),
          start: t,
          gain: 0.34,
          pan: (i - 2) * 0.22,
        }),
      ),
      { source: noise('white', 302), env: env(0.02, 0.2), filter: bp(1500, 2, 4200), gain: 0.3 },
    ]),
    GATE.cast,
    2,
    0.5,
    1,
  ),
  /** Censer: the chain's clink and a slow breath of smoke going round. */
  'cast.censer': sfx(
    spec(0.6, [
      { source: noise('pink', 311), env: env(0.18, 0.36), filter: bp(520, 0.9, 900), gain: 0.6 },
      {
        source: sine(1560, { fm: { ratio: 1.73, index: 1.1, indexEnd: 0 } }),
        env: pluck(0.16, 0.002),
        gain: 0.16,
      },
      {
        source: sine(1890, { fm: { ratio: 1.73, index: 1.1, indexEnd: 0 } }),
        env: pluck(0.12, 0.002),
        start: 0.09,
        gain: 0.11,
      },
      { source: sine(196), env: env(0.15, 0.35), gain: 0.14 },
    ]),
    GATE.cast,
    1,
    0.3,
    1,
    2,
  ),
  /** Restless Hound: a dry, hollow bark and the rattle of the run. */
  'cast.hound': sfx(
    spec(0.42, [
      {
        source: osc('sawtooth', 210, { freqEnd: 120, vibrato: { rate: 42, depth: 30 } }),
        env: env(0.008, 0.1, 0.3, 0.05),
        gate: 0.1,
        filter: [bp(620, 2.2), hp(180)],
        gain: 0.9,
      },
      {
        source: osc('sawtooth', 190, { freqEnd: 105, vibrato: { rate: 42, depth: 30 } }),
        env: env(0.008, 0.09, 0.3, 0.05),
        gate: 0.09,
        start: 0.17,
        filter: [bp(560, 2.2), hp(180)],
        gain: 0.7,
      },
      { source: crackle(70, 321, 0.006), env: env(0.02, 0.36), filter: bp(1700, 1.2), gain: 0.4 },
    ]),
    GATE.cast,
    2,
    0.45,
    1.5,
  ),
  /** Murder of Ravens: two caws and the beat of wings. */
  'cast.ravens': sfx(
    spec(0.7, [
      ...caw(0, 0.8, 640, 81),
      ...caw(0.27, 0.6, 590, 82),
      {
        source: noise('pink', 83),
        env: env(0.02, 0.35),
        filter: lp(1300),
        tremolo: { rate: 9, depth: 0.9 },
        gain: 0.3,
      },
    ]),
    GATE.cast,
    2,
    0.38,
    1.5,
    3,
  ),
  /** Ossuary Choir: bone choristers, a low minor chord sung. */
  'cast.choir': sfx(
    spec(1.8, choir([D3, 174.6, 220], 0, 1, env(0.35, 0.6, 0.6, 0.5))),
    { minGap: 0.5 },
    2,
    0.45,
    0,
    2,
  ),

  /** Carrion Verdict: the whole flock at once, over a low knell. */
  'cast.verdict': sfx(
    spec(0.9, [
      ...caw(0, 0.7, 610, 401),
      ...caw(0.08, 0.6, 560, 402),
      ...caw(0.18, 0.55, 680, 403),
      { source: sine(D3 / 2), env: env(0.01, 0.7), gain: 0.35 },
      {
        source: noise('pink', 404),
        env: env(0.02, 0.45),
        filter: lp(1200),
        tremolo: { rate: 11, depth: 0.9 },
        gain: 0.35,
      },
    ]),
    GATE.cast,
    2,
    0.4,
    1.2,
    3,
  ),
  /** Breaking Wheel: the wheel's rumble, and a spray of nails off it. */
  'cast.breaking': sfx(
    spec(0.7, [
      { source: noise('brown', 411), env: env(0.05, 0.5), filter: lp(320), gain: 0.8 },
      { source: sine(70, { freqEnd: 55 }), env: env(0.04, 0.45), gain: 0.4 },
      { source: noise('white', 412), env: pluck(0.03), start: 0.1, filter: bp(4200, 3), gain: 0.3 },
      {
        source: noise('white', 413),
        env: pluck(0.03),
        start: 0.19,
        filter: bp(3800, 3),
        gain: 0.25,
      },
    ]),
    GATE.cast,
    2,
    0.5,
    1,
  ),
  /** Unmarked Grave: the ground gives way, earth falling into the dark. */
  'cast.pit': sfx(
    spec(1.1, [
      { source: sine(80, { freqEnd: 32 }), env: env(0.02, 0.9), gain: 0.7 },
      { source: noise('brown', 421), env: env(0.08, 0.8), filter: lp(260), gain: 0.9 },
      {
        source: noise('pink', 422),
        env: env(0.2, 0.5),
        start: 0.15,
        filter: bp(700, 0.8),
        gain: 0.25,
      },
    ]),
    { minGap: 0.4 },
    2,
    0.55,
    0.8,
    2,
  ),
  /** Deathwatch: one dry tick of the beetle's clock. It comes faster as its elite weakens. */
  'cast.deathwatch': sfx(
    spec(0.08, [
      { source: noise('white', 431), env: pluck(0.012), filter: bp(3200, 4), gain: 0.9 },
      { source: sine(1100, { freqEnd: 700 }), env: pluck(0.02), gain: 0.35 },
    ]),
    { minGap: 0.07 },
    2,
    0.42,
    0.4,
    3,
  ),

  // ---- skills: hit ----------------------------------------------------------
  'hit.arc': sfx(
    spec(0.26, [
      { source: sine(115, { freqEnd: 45 }), env: pluck(0.14), gain: 1 },
      { source: noise('brown', 91), env: pluck(0.09), filter: lp(520), gain: 0.7 },
      { source: noise('pink', 92), env: pluck(0.025), filter: bp(1500, 1), gain: 0.3 },
    ]),
    GATE.hit,
    1,
    0.38,
    2,
  ),
  /** A nail driven home: a dull thunk and an iron ting. */
  'hit.nails': sfx(
    spec(0.28, [
      { source: sine(185, { freqEnd: 120 }), env: pluck(0.05), gain: 0.7 },
      {
        source: sine(1850, { fm: { ratio: 2.76, index: 2, indexEnd: 0 } }),
        env: pluck(0.14),
        gain: 0.25,
      },
      { source: noise('white', 101), env: pluck(0.01), filter: hp(2200), gain: 0.4 },
    ]),
    GATE.hit,
    1,
    0.32,
    2,
  ),
  'hit.wheel': sfx(
    spec(0.26, [
      { source: noise('brown', 111), env: pluck(0.08), filter: bp(800, 1), gain: 0.8 },
      { source: crackle(400, 112), env: pluck(0.1), gain: 0.5 },
      { source: sine(95, { freqEnd: 60 }), env: pluck(0.1), gain: 0.5 },
    ]),
    GATE.hit,
    1,
    0.32,
    2,
  ),
  /** Candlelight scorching: a short sizzle. */
  'hit.candle': sfx(
    spec(0.2, [
      { source: noise('white', 121), env: env(0.005, 0.12), filter: hp(3200), gain: 0.4 },
      { source: crackle(220, 122), env: env(0.005, 0.15), filter: hp(1200), gain: 0.5 },
    ]),
    GATE.hit,
    0,
    0.2,
    2,
  ),
  /**
   * Struck by the toll's ring: a faint shimmer of the bell's own partials (prime, minor tierce,
   * quint). Plain sines, not FM: the FM glint belongs to Named.
   */
  'hit.bell': sfx(
    spec(0.45, [
      { source: sine(880), env: pluck(0.3), gain: 0.4 },
      { source: sine(1056), env: pluck(0.24), gain: 0.18 },
      { source: sine(1320), env: pluck(0.2), gain: 0.2 },
    ]),
    GATE.hit,
    0,
    0.16,
    3,
  ),
  /** A sharp slice. */
  'hit.words': sfx(
    spec(0.16, [
      { source: noise('white', 131), env: pluck(0.06), filter: hp(4200, 1500), gain: 0.6 },
      { source: sine(1250, { freqEnd: 600 }), env: pluck(0.05), gain: 0.2 },
    ]),
    GATE.hit,
    1,
    0.3,
    1.5,
  ),
  'hit.coffin': sfx(
    spec(0.32, [
      { source: sine(82, { freqEnd: 40 }), env: pluck(0.2), gain: 1 },
      { source: noise('brown', 141), env: pluck(0.12), filter: lp(320), gain: 0.7 },
    ]),
    GATE.hit,
    1,
    0.38,
    1.5,
  ),
  'hit.plot': sfx(
    spec(0.16, [
      { source: noise('pink', 151), env: pluck(0.07), filter: lp(900), gain: 0.7 },
      { source: sine(140, { freqEnd: 90 }), env: pluck(0.06), gain: 0.5 },
    ]),
    GATE.hit,
    0,
    0.28,
    2,
  ),
  /** A picket going in: iron through old bone, a dry clank with no ring. */
  'hit.fence': sfx(
    spec(0.18, [
      {
        source: sine(820, { fm: { ratio: 2.41, index: 1.2, indexEnd: 0 } }),
        env: pluck(0.035, 0.002),
        gain: 0.5,
      },
      { source: noise('pink', 331), env: pluck(0.05), filter: bp(900, 1.2), gain: 0.6 },
      { source: sine(120, { freqEnd: 70 }), env: pluck(0.08), gain: 0.4 },
    ]),
    GATE.hit,
    1,
    0.3,
    2,
  ),
  /** The censer's bowl striking: a dull brass knock and a hiss of ash. */
  'hit.censer': sfx(
    spec(0.2, [
      { source: sine(330, { freqEnd: 250 }), env: pluck(0.09), gain: 0.6 },
      { source: sine(985), env: pluck(0.05, 0.002), gain: 0.14 },
      { source: noise('white', 341), env: env(0.01, 0.15), filter: hp(2600), gain: 0.22 },
    ]),
    GATE.hit,
    0,
    0.26,
    2,
  ),
  /** The hound's jaws: a snap and a crunch. */
  'hit.hound': sfx(
    spec(0.2, [
      { source: noise('white', 351), env: pluck(0.01), filter: hp(2400), gain: 0.7 },
      { source: crackle(120, 352, 0.008), env: env(0.01, 0.13), filter: bp(1100, 1), gain: 0.7 },
      { source: sine(150, { freqEnd: 80 }), env: pluck(0.07), start: 0.02, gain: 0.5 },
    ]),
    GATE.hit,
    1,
    0.32,
    2,
  ),
  /** A raven's dive and peck. */
  'hit.ravens': sfx(
    spec(0.2, [
      { source: noise('white', 161), env: env(0.02, 0.12), filter: bp(2200, 1.5, 600), gain: 0.6 },
      { source: noise('white', 162), env: pluck(0.008), start: 0.12, filter: hp(3000), gain: 0.5 },
    ]),
    GATE.hit,
    1,
    0.28,
    2,
  ),
  /** Anything else landing on the dead: flesh and old bone. */
  'hit.generic': sfx(
    spec(0.16, [
      { source: noise('pink', 171), env: pluck(0.05), filter: bp(1000, 1), gain: 0.7 },
      { source: sine(150, { freqEnd: 80 }), env: pluck(0.06), gain: 0.5 },
    ]),
    GATE.hit,
    0,
    0.3,
    2,
  ),
  /** A critical hit: a bright crack on top of the hit. */
  'hit.crit': sfx(
    spec(0.22, [
      { source: noise('white', 181), env: pluck(0.03), filter: hp(2600), gain: 0.6 },
      {
        source: sine(2400, { fm: { ratio: 3.5, index: 3, indexEnd: 0 } }),
        env: pluck(0.1),
        gain: 0.25,
      },
    ]),
    { minGap: 0.08, burst: 4, window: 0.5 },
    1,
    0.3,
    1.5,
  ),

  // ---- the dead -------------------------------------------------------------
  /** A shambler falls apart: dry bone clatter. */
  'kill.bones': sfx(
    spec(0.38, [
      { source: crackle(140, 191, 0.006), env: env(0.002, 0.28), filter: bp(1800, 1.5), gain: 0.9 },
      ...[0, 0.05, 0.12, 0.19].map(
        (t, i): Layer => ({
          source: osc('triangle', [900, 1300, 720, 1050][i] as number),
          env: pluck(0.025),
          start: t,
          gain: 0.3,
        }),
      ),
    ]),
    GATE.kill,
    1,
    0.35,
    2.5,
    6,
  ),
  /** A wraith unravels: a falling sigh. */
  'kill.wraith': sfx(
    spec(0.65, [
      { source: noise('pink', 201), env: env(0.04, 0.5), filter: bp(800, 3, 280), gain: 0.8 },
      {
        source: sine(420, { freqEnd: 170, vibrato: { rate: 6, depth: 30 } }),
        env: env(0.03, 0.5),
        gain: 0.15,
      },
    ]),
    GATE.kill,
    1,
    0.3,
    2,
    4,
  ),
  /** A brute goes down hard. */
  'kill.brute': sfx(
    spec(0.5, [
      { source: noise('brown', 211), env: pluck(0.28), filter: lp(600), gain: 0.9 },
      { source: crackle(160, 212, 0.008), env: env(0.002, 0.3), filter: bp(900, 1), gain: 0.6 },
      { source: sine(92, { freqEnd: 45 }), env: pluck(0.22), gain: 0.6 },
    ]),
    GATE.kill,
    1,
    0.4,
    1.5,
    3,
  ),
  /** The Grave Knight's armour crashes to the ground. */
  'kill.knight': sfx(
    spec(1.3, [
      {
        source: sine(420, { fm: { ratio: 2.41, index: 6, indexEnd: 0 } }),
        env: pluck(0.7),
        gain: 0.5,
      },
      { source: noise('white', 221), env: pluck(0.3), filter: bp(3000, 1), gain: 0.5 },
      { source: sine(62, { freqEnd: 38 }), env: pluck(0.6), gain: 0.8 },
      { source: crackle(200, 222, 0.01), env: env(0.002, 0.5), filter: bp(1500, 1), gain: 0.4 },
      {
        source: sine(660, { fm: { ratio: 2.9, index: 4, indexEnd: 0 } }),
        env: pluck(0.5),
        start: 0.12,
        gain: 0.25,
      },
    ]),
    GATE.event,
    3,
    0.7,
    0.5,
    2,
  ),

  // ---- states (quiet: the stinger is the reward) ----------------------------
  // Each state has one voice, shared by its tick here and its chain stingers below, and used by
  // nothing else (`STATE_VOICE`, checked in `bank.test.ts`):
  //   grave        a low hollow D that holds its pitch, on earth (hits fall in pitch; this rings)
  //   pinned       struck iron: FM at ratio 3.01, on A and E
  //   candlelight  a warm D major on triangles, under a breath of flame
  //   named        a glint: FM at ratio sqrt 2, on D and the tritone above, with a high hiss
  /** A fresh grave: earth settling on a low hollow D. */
  'state.grave': sfx(
    spec(0.32, [
      { source: noise('brown', 231), env: env(0.01, 0.22), filter: lp(420), gain: 0.7 },
      { source: sine(D3 / 2), env: pluck(0.25), gain: 0.3 },
      { source: sine(D3), env: pluck(0.2), gain: 0.15 },
    ]),
    GATE.state,
    0,
    0.25,
    1.5,
  ),
  /** Pinned: a cold iron clink. */
  'state.pinned': sfx(
    spec(0.28, [
      {
        source: sine(1318.5, { fm: { ratio: IRON, index: 1.5, indexEnd: 0 } }),
        env: pluck(0.15),
        gain: 0.4,
      },
      { source: sine(2637), env: pluck(0.08), gain: 0.2 },
    ]),
    GATE.state,
    0,
    0.18,
    1.5,
  ),
  /** Candlelight takes: a soft warm whoomph. */
  'state.candle': sfx(
    spec(0.34, [
      { source: noise('pink', 241), env: env(0.02, 0.22), filter: lp(200, 1300), gain: 0.7 },
      { source: osc('triangle', 293.7), env: env(0.02, 0.25), filter: lp(2400), gain: 0.12 },
    ]),
    GATE.state,
    0,
    0.22,
    1,
  ),
  /** Named: a sharp whispered glint. */
  'state.named': sfx(
    spec(0.45, [
      { source: noise('white', 251), env: env(0.01, 0.2), filter: bp(5200, 2), gain: 0.4 },
      {
        source: sine(1661, { fm: { ratio: GLINT, index: 1.5, indexEnd: 0 } }),
        env: pluck(0.35),
        gain: 0.25,
      },
    ]),
    GATE.state,
    1,
    0.24,
    0.5,
  ),

  // ---- chain stingers -------------------------------------------------------
  /** Graves: low and earthy. A falling fifth on hollow wood and earth. */
  'chain.grave': sfx(
    spec(0.9, [
      { source: sine(D3), env: pluck(0.55), gain: 0.7 },
      { source: sine(D3 / 2), env: pluck(0.7), gain: 0.6 },
      { source: noise('brown', 261), env: pluck(0.12), filter: lp(400), gain: 0.6 },
      { source: sine(110), env: pluck(0.6), start: 0.12, gain: 0.7 },
      { source: osc('triangle', 220), env: pluck(0.3), start: 0.12, gain: 0.2 },
      { source: noise('brown', 262), env: pluck(0.1), start: 0.12, filter: lp(350), gain: 0.4 },
    ]),
    GATE.stinger,
    3,
    0.6,
    0,
    3,
  ),
  /** Pinned: two cold struck-iron notes. */
  'chain.pinned': sfx(
    spec(0.9, [
      {
        source: sine(880, { fm: { ratio: IRON, index: 2.5, indexEnd: 0.2 } }),
        env: pluck(0.45),
        gain: 0.6,
      },
      {
        source: sine(1318.5, { fm: { ratio: IRON, index: 2.5, indexEnd: 0.2 } }),
        env: pluck(0.55),
        start: 0.08,
        gain: 0.55,
      },
      { source: noise('white', 271), env: pluck(0.015), filter: hp(3500), gain: 0.35 },
    ]),
    GATE.stinger,
    3,
    0.45,
    0,
    3,
  ),
  /** Candlelight: a warm major swell. */
  'chain.candle': sfx(
    spec(1.0, [
      ...[293.7, 440, 740].map(
        (f, i): Layer => ({
          source: osc('triangle', f),
          env: env(0.02 + i * 0.03, 0.7),
          start: i * 0.04,
          filter: lp(2400),
          gain: 0.4,
          pan: (i - 1) * 0.3,
        }),
      ),
      { source: noise('pink', 281), env: env(0.03, 0.3), filter: lp(300, 1500), gain: 0.25 },
    ]),
    GATE.stinger,
    3,
    0.5,
    0,
    3,
  ),
  /** Named: a sharp, high glint with a tritone in it. */
  'chain.named': sfx(
    spec(0.8, [
      {
        source: sine(1174.7, { fm: { ratio: GLINT, index: 4, indexEnd: 0 } }),
        env: pluck(0.35),
        gain: 0.5,
      },
      { source: noise('white', 291), env: pluck(0.05), filter: bp(6000, 2), gain: 0.4 },
      {
        source: sine(1661, { fm: { ratio: GLINT, index: 3, indexEnd: 0 } }),
        env: pluck(0.45),
        start: 0.07,
        gain: 0.45,
      },
    ]),
    GATE.stinger,
    3,
    0.42,
    0,
    3,
  ),
  // A routine chain, fired again within seconds: the same voice, one short note.
  'chain.grave.small': sfx(
    spec(0.4, [
      { source: sine(D3), env: pluck(0.22), gain: 0.6 },
      { source: sine(D3 / 2), env: pluck(0.28), gain: 0.5 },
      { source: noise('brown', 263), env: pluck(0.06), filter: lp(420), gain: 0.4 },
    ]),
    GATE.small,
    2,
    0.36,
    0,
    2,
  ),
  'chain.pinned.small': sfx(
    spec(0.35, [
      {
        source: sine(1318.5, { fm: { ratio: IRON, index: 2, indexEnd: 0.2 } }),
        env: pluck(0.2),
        gain: 0.6,
      },
      { source: noise('white', 272), env: pluck(0.01), filter: hp(3500), gain: 0.25 },
    ]),
    GATE.small,
    2,
    0.27,
    0,
    2,
  ),
  'chain.candle.small': sfx(
    spec(0.45, [
      { source: osc('triangle', 293.7), env: env(0.015, 0.3), filter: lp(2400), gain: 0.5 },
      { source: osc('triangle', 440), env: env(0.03, 0.3), filter: lp(2400), gain: 0.4 },
      { source: noise('pink', 282), env: env(0.02, 0.15), filter: lp(300, 1300), gain: 0.2 },
    ]),
    GATE.small,
    2,
    0.3,
    0,
    2,
  ),
  'chain.named.small': sfx(
    spec(0.35, [
      {
        source: sine(1661, { fm: { ratio: GLINT, index: 3, indexEnd: 0 } }),
        env: pluck(0.2),
        gain: 0.5,
      },
      { source: noise('white', 292), env: pluck(0.03), filter: bp(6000, 2), gain: 0.3 },
    ]),
    GATE.small,
    2,
    0.25,
    0,
    2,
  ),
  /** First time a grave chain fires: three falling notes, a buried bell, a long earth tail. */
  'chain.grave.first': sfx(
    spec(2.2, [
      ...bell(D3 / 2, 0.24, 0.7, 0.55, 0.3),
      { source: sine(220), env: pluck(0.5), gain: 0.5 },
      { source: sine(D3), env: pluck(0.6), start: 0.12, gain: 0.55 },
      { source: sine(110), env: pluck(0.8), start: 0.24, gain: 0.6 },
      { source: noise('brown', 301), env: env(0.02, 1.4), filter: lp(300), start: 0.24, gain: 0.6 },
    ]),
    { minGap: 0.6 },
    3,
    0.75,
    0,
    2,
  ),
  'chain.pinned.first': sfx(
    spec(2.0, [
      ...[880, 1174.7, 1318.5, 1760].map(
        (f, i): Layer => ({
          source: sine(f, { fm: { ratio: IRON, index: 2.8, indexEnd: 0.1 } }),
          env: pluck(1.1 - i * 0.1),
          start: i * 0.08,
          gain: 0.4,
          pan: (i - 1.5) * 0.25,
        }),
      ),
      { source: noise('white', 311), env: pluck(0.02), filter: hp(3500), gain: 0.35 },
      { source: sine(110), env: pluck(1.2), start: 0.24, gain: 0.35 },
    ]),
    { minGap: 0.6 },
    3,
    0.6,
    0,
    2,
  ),
  'chain.candle.first': sfx(
    spec(2.2, [
      ...[293.7, 370, 440, 587.3, 740].map(
        (f, i): Layer => ({
          source: osc('triangle', f, { vibrato: { rate: 5, depth: 6 } }),
          env: env(0.05 + i * 0.04, 1.4, 0, 0.1),
          start: i * 0.06,
          filter: lp(2600),
          gain: 0.35,
          pan: (i - 2) * 0.2,
        }),
      ),
      { source: noise('pink', 321), env: env(0.08, 0.8), filter: lp(300, 2200), gain: 0.3 },
      { source: sine(146.8), env: env(0.1, 1.5), gain: 0.3 },
    ]),
    { minGap: 0.6 },
    3,
    0.6,
    0,
    2,
  ),
  'chain.named.first': sfx(
    spec(1.8, [
      ...[1174.7, 1661, 2349].map(
        (f, i): Layer => ({
          source: sine(f, { fm: { ratio: GLINT, index: 4, indexEnd: 0 } }),
          env: pluck(0.9 - i * 0.15),
          start: i * 0.07,
          gain: 0.4,
          pan: (i - 1) * 0.35,
        }),
      ),
      { source: noise('white', 331), env: env(0.01, 0.5), filter: bp(5500, 1.5, 9000), gain: 0.35 },
      { source: sine(73.4), env: pluck(1.2), gain: 0.45 },
    ]),
    { minGap: 0.6 },
    3,
    0.55,
    0,
    2,
  ),

  // ---- the hero and the night ----------------------------------------------
  /** The warden is hurt: a gut punch. */
  hurt: sfx(
    spec(0.32, [
      { source: sine(125, { freqEnd: 50 }), env: pluck(0.16), gain: 1 },
      { source: noise('pink', 341), env: pluck(0.08), filter: lp(900), gain: 0.6 },
      {
        source: osc('sawtooth', 150, { freqEnd: 110 }),
        env: pluck(0.12),
        filter: bp(500, 2),
        gain: 0.25,
      },
    ]),
    { minGap: 0.18, burst: 3, window: 0.8 },
    2,
    0.6,
    1,
    2,
  ),
  /** A soul shard picked up. Pitch climbs with a streak of pickups. */
  shard: sfx(
    spec(0.18, [
      { source: sine(1568), env: pluck(0.09), gain: 0.6 },
      { source: sine(3136), env: pluck(0.035), gain: 0.25 },
    ]),
    { minGap: 0.04, burst: 10, window: 0.5 },
    0,
    0.16,
    0,
    6,
  ),
  /** Level up: four rising bells. */
  level: sfx(
    spec(1.7, [
      chime(587.3, 0, 0.5),
      chime(698.5, 0.08, 0.5),
      chime(880, 0.16, 0.5),
      chime(1174.7, 0.24, 0.55, 1.2),
      { source: sine(293.7), env: env(0.05, 1.2), gain: 0.25 },
    ]),
    { minGap: 0.5 },
    3,
    0.55,
    0,
    2,
  ),
  /** An elite claws out of the ground: a long rumble, a creak, a low iron horn. */
  'elite.rise': sfx(
    spec(2.6, [
      { source: noise('brown', 351), env: env(0.4, 1.5, 0, 0.2), filter: lp(220), gain: 1 },
      {
        source: osc('sawtooth', 92, { vibrato: { rate: 13, depth: 140 } }),
        env: env(0.3, 0.7),
        filter: bp(720, 5),
        gain: 0.3,
      },
      {
        source: osc('sawtooth', 73.4),
        env: env(0.5, 1, 0.5, 0.6),
        gate: 1.6,
        filter: lp(450, 900),
        gain: 0.5,
        start: 0.3,
      },
      {
        source: osc('sawtooth', 77.8),
        env: env(0.5, 1, 0.5, 0.6),
        gate: 1.6,
        filter: lp(450, 900),
        gain: 0.3,
        start: 0.3,
      },
    ]),
    { minGap: 1 },
    3,
    0.65,
    0,
    2,
  ),
  /** A font heals: water and three clear chimes. */
  'shrine.font': sfx(
    spec(1.3, [
      chime(1318.5, 0, 0.35, 0.8, 2),
      chime(1760, 0.09, 0.3, 0.8, 2),
      chime(2349, 0.18, 0.25, 0.9, 2),
      {
        source: noise('pink', 361),
        env: env(0.05, 0.9),
        filter: bp(4000, 2),
        tremolo: { rate: 14, depth: 0.7 },
        gain: 0.25,
      },
    ]),
    { minGap: 0.5 },
    3,
    0.5,
  ),
  /** A pyre shrine: a roar of fire. */
  'shrine.pyre': sfx(
    spec(1.3, [
      { source: noise('brown', 371), env: env(0.15, 0.9), filter: lp(300, 2000), gain: 0.8 },
      { source: noise('pink', 372), env: env(0.2, 0.8), filter: lp(800, 3500), gain: 0.4 },
      { source: crackle(160, 373), env: env(0.05, 1), filter: hp(1000), gain: 0.4 },
    ]),
    { minGap: 0.5 },
    3,
    0.6,
  ),
  /** A storm shrine: a crack of lightning and its thunder. */
  'shrine.storm': sfx(
    spec(1.6, [
      { source: crackle(600, 381, 0.002), env: pluck(0.3), filter: hp(1800), gain: 0.7 },
      { source: noise('white', 382), env: pluck(0.12), filter: hp(1500), gain: 0.4 },
      { source: noise('brown', 383), env: env(0.06, 1.3), start: 0.08, filter: lp(220), gain: 1 },
      {
        source: osc('sawtooth', 58, { freqEnd: 40 }),
        env: env(0.05, 0.6),
        filter: lp(200),
        gain: 0.25,
      },
    ]),
    { minGap: 0.5 },
    3,
    0.6,
  ),
  /** An open grave sealed: a stone slab set down, a low chord. */
  'grave.sealed': sfx(
    spec(1.3, [
      { source: sine(66, { freqEnd: 48 }), env: pluck(0.45), gain: 1 },
      { source: noise('brown', 391), env: pluck(0.3), filter: lp(320), gain: 0.7 },
      { source: noise('pink', 392), env: pluck(0.025), filter: bp(2000, 1), gain: 0.3 },
      { source: sine(73.4), env: pluck(1.1), start: 0.05, gain: 0.25 },
      { source: sine(110), env: pluck(1.0), start: 0.05, gain: 0.2 },
    ]),
    { minGap: 0.4 },
    3,
    0.6,
  ),
  /** A union forms: bells in a chord over a sung root. */
  union: sfx(
    spec(3, [
      ...bell(D3, 0, 0.6, 0.7),
      ...bell(220, 0.1, 0.4, 0.6, 0.6),
      chime(587.3, 0.2, 0.25, 1.6),
      ...choir([73.4, 110, D3], 0, 0.7, env(0.4, 1, 0.5, 0.8)),
    ]),
    { minGap: 1 },
    3,
    0.7,
  ),
  /** A vow is earned: a sung minor seventh chord. */
  vow: sfx(
    spec(2.8, choir([D3, 174.6, 220, 261.6], 0, 1, env(0.5, 1.2, 0.5, 0.8))),
    { minGap: 1 },
    3,
    0.55,
  ),
  /**
   * The Bell-Eater rises: the peak of the night, in three beats over the camera's swing. The
   * ground breaks (a crack and a boom); something huge drags itself up (a roar that climbs for
   * two seconds); then its cracked bell strikes, a tritone in it, and the yard shakes under it.
   */
  'boss.rise': sfx(
    spec(5.6, [
      // 0.0 s: the ground breaks.
      { source: crackle(320, 401, 0.012), env: pluck(0.5), filter: bp(800, 0.8), gain: 0.7 },
      { source: sine(72, { freqEnd: 38 }), env: env(0.005, 1.5), gain: 1 },
      { source: osc('triangle', 144, { freqEnd: 76 }), env: env(0.005, 0.9), gain: 0.4 },
      { source: noise('brown', 402), env: env(0.01, 1.8), filter: lp(320), gain: 0.8 },
      // 0.4 s: it climbs out.
      {
        source: osc('sawtooth', 49, { freqEnd: 98, vibrato: { rate: 19, depth: 90 } }),
        env: env(1.8, 0.5),
        start: 0.4,
        filter: [lp(320, 1500), peak(620, 2, 8)],
        gain: 0.5,
        pan: -0.2,
      },
      {
        source: osc('sawtooth', 73.4, { freqEnd: 138.6, vibrato: { rate: 23, depth: 110 } }),
        env: env(1.8, 0.5),
        start: 0.4,
        filter: [lp(380, 1900), peak(980, 3, 8)],
        gain: 0.35,
        pan: 0.2,
      },
      {
        source: noise('pink', 403),
        env: env(1.9, 0.4),
        start: 0.4,
        filter: bp(300, 1.2, 1700),
        gain: 0.45,
      },
      {
        source: crackle(70, 404, 0.01),
        env: env(1.6, 0.6),
        start: 0.4,
        filter: bp(600, 0.8),
        gain: 0.4,
      },
      // 2.4 s: the cracked bell.
      ...bell(73.4, 2.4, 1, 0.75, 0.9),
      ...bell(73.4 * 1.06, 2.42, 0.55, 0.7, 0.6),
      ...bell(103.8, 2.4, 0.3, 0.5, 0.5),
      { source: sine(64, { freqEnd: 34 }), env: env(0.01, 2.2), start: 2.4, gain: 0.8 },
      { source: noise('white', 405), env: pluck(0.25), start: 2.4, filter: hp(1500), gain: 0.3 },
      {
        source: noise('brown', 406),
        env: env(0.5, 2.3),
        start: 2.4,
        filter: lp(200, 520),
        gain: 0.7,
      },
    ]),
    { minGap: 2 },
    3,
    0.9,
    0,
    2,
  ),
  /** The Bell-Eater enrages: a roar, and the bell struck out of tune. */
  'boss.rage': sfx(
    spec(2.8, [
      {
        source: osc('sawtooth', 110, { freqEnd: 69, vibrato: { rate: 27, depth: 120 } }),
        env: env(0.08, 1.6, 0, 0.3),
        filter: [bp(520, 2), lp(2200)],
        gain: 0.7,
        pan: -0.25,
      },
      {
        source: osc('sawtooth', 164, { freqEnd: 98, vibrato: { rate: 31, depth: 150 } }),
        env: env(0.1, 1.4, 0, 0.3),
        filter: [bp(900, 2.5), lp(2600)],
        gain: 0.5,
        pan: 0.25,
      },
      { source: noise('pink', 407), env: env(0.05, 1.2), filter: bp(1200, 1.2), gain: 0.4 },
      ...bell(103.8, 0.05, 0.6, 0.6, 0.7),
      { source: sine(84, { freqEnd: 46 }), env: pluck(0.8), gain: 0.6 },
    ]),
    { minGap: 2 },
    3,
    0.8,
    0,
    2,
  ),
  /**
   * The Bell-Eater's hide turns a blow: a dull, dead clang that goes nowhere. Short, choked and
   * falling in pitch, so it reads as "that did nothing" next to the hits that ring.
   */
  'boss.glance': sfx(
    spec(0.3, [
      {
        source: sine(330, { freqEnd: 290, fm: { ratio: 2.41, index: 3.5, indexEnd: 0.5 } }),
        env: pluck(0.075),
        filter: lp(1900),
        gain: 0.8,
      },
      { source: osc('triangle', 196, { freqEnd: 150 }), env: pluck(0.06), gain: 0.6 },
      { source: noise('pink', 408), env: pluck(0.02), filter: bp(900, 1.2), gain: 0.5 },
    ]),
    { minGap: 0.4, burst: 3, window: 3 },
    2,
    0.5,
    1,
    2,
  ),

  /** The Bell-Eater falls: a bell shattering, a long low tail. */
  'boss.dead': sfx(
    spec(3.8, [
      ...[523, 611, 777, 943, 1210].map(
        (f, i): Layer => ({
          source: sine(f, { fm: { ratio: 2.31 + i * 0.13, index: 5, indexEnd: 0 } }),
          env: pluck(1.6 - i * 0.2),
          start: i * 0.015,
          gain: 0.3,
          pan: (i - 2) * 0.3,
        }),
      ),
      { source: noise('white', 411), env: pluck(0.4), filter: hp(1500), gain: 0.6 },
      { source: noise('brown', 412), env: env(0.01, 2.5), filter: lp(250), gain: 0.8 },
      { source: sine(55, { freqEnd: 36 }), env: env(0.01, 3), gain: 0.6 },
    ]),
    { minGap: 2 },
    3,
    0.85,
  ),
  /** Dawn: bright bells in a major chord, and warmth. */
  dawn: sfx(
    spec(4, [
      ...bell(587.3, 0, 0.35, 0.6),
      ...bell(740, 0.18, 0.3, 0.55),
      ...bell(880, 0.36, 0.3, 0.5),
      ...[293.7, 370, 440].map(
        (f): Layer => ({
          source: osc('triangle', f),
          env: env(0.8, 2.5, 0, 0.3),
          filter: lp(1800),
          gain: 0.18,
        }),
      ),
    ]),
    { minGap: 2 },
    3,
    0.6,
  ),
  /** The warden falls: a low toll sinking away. */
  death: sfx(
    spec(4, [
      ...bell(110, 0, 0.9, 0.9, 0.4),
      { source: sine(110, { freqEnd: 52, glide: 3 }), env: env(0.05, 3.2), gain: 0.45 },
      { source: noise('brown', 421), env: env(0.02, 1.5), filter: lp(200), gain: 0.6 },
    ]),
    { minGap: 2 },
    3,
    0.8,
  ),

  // ---- warnings (the dead about to strike) ----------------------------------
  /**
   * A wraith draws back to lunge: a rising, breathy shriek through the 0.9 s windup. High and
   * thin, where little else in the fight sits, so it is heard under a full yard.
   */
  'warn.lunge': sfx(
    spec(0.95, [
      {
        source: noise('white', 471),
        env: env(0.7, 0.18),
        filter: bp(700, 5, 3400),
        gain: 0.8,
      },
      {
        source: sine(620, { freqEnd: 1560, vibrato: { rate: 11, depth: 40 } }),
        env: env(0.72, 0.15),
        gain: 0.3,
      },
      {
        source: osc('triangle', 930, { freqEnd: 2340 }),
        env: env(0.74, 0.12),
        gain: 0.12,
      },
      { source: noise('white', 472), env: pluck(0.03), start: 0.86, filter: hp(2500), gain: 0.5 },
    ]),
    { minGap: 0.4, burst: 2, window: 1.6 },
    3,
    0.5,
    1,
    3,
  ),
  /** A Grave Knight or the Bell-Eater winds up a heavy blow: iron dragged back, groaning up. */
  'warn.heavy': sfx(
    spec(1.15, [
      {
        source: osc('sawtooth', 61, { freqEnd: 92, vibrato: { rate: 15, depth: 60 } }),
        env: env(0.85, 0.2),
        filter: [lp(420, 1500), peak(700, 3, 9)],
        gain: 0.7,
      },
      {
        source: noise('pink', 473),
        env: env(0.8, 0.2),
        filter: bp(1100, 4, 2000),
        tremolo: { rate: 21, depth: 0.7 },
        gain: 0.4,
      },
      { source: osc('triangle', 122, { freqEnd: 184 }), env: env(0.85, 0.2), gain: 0.3 },
    ]),
    { minGap: 0.5 },
    3,
    0.55,
    0.5,
    2,
  ),
  /**
   * A Brute wrenches up a headstone and hurls it at where you will be (`STONE.time`, 1 s). Stone
   * grinding out of the earth, then a whistle falling toward you as it flies, and three bright
   * stone clacks counting down to the strike. Falling pitch: it comes from above.
   */
  'warn.stone': sfx(
    spec(1.02, [
      { source: crackle(110, 501, 0.006), env: env(0.04, 0.26), filter: bp(760, 1.2), gain: 0.7 },
      { source: noise('brown', 502), env: env(0.05, 0.25), filter: lp(520), gain: 0.5 },
      {
        source: noise('white', 503),
        env: env(0.62, 0.08),
        start: 0.3,
        filter: bp(2900, 9, 950),
        gain: 0.75,
      },
      {
        source: sine(1240, { freqEnd: 590 }),
        env: env(0.6, 0.08),
        start: 0.3,
        gain: 0.09,
      },
      ...[0.36, 0.62, 0.86].map(
        (start, i): Layer => ({
          source: noise('white', 504 + i),
          env: env(0.002, 0.03),
          filter: bp(2300 + 500 * i, 5),
          start,
          gain: 0.5 + 0.15 * i,
        }),
      ),
    ]),
    { minGap: 0.25, burst: 3, window: 1.2 },
    3,
    0.45,
    0.5,
    3,
  ),
  /**
   * The grasping earth: a patch of ground is about to open (`EARTH.windup`, 1 s). Knocking from
   * under the ground, four muffled blows coming closer, over a rumble rising out of the dirt and
   * a trickle of soil. Rising, low and dull: it comes from below.
   */
  'warn.earth': sfx(
    spec(1.02, [
      ...[0, 0.32, 0.6, 0.84].map(
        (start, i): Layer => ({
          source: sine(178 - 6 * i, { freqEnd: 112 }),
          env: pluck(0.07, 0.003),
          start,
          gain: 0.45 + 0.17 * i,
        }),
      ),
      ...[0, 0.32, 0.6, 0.84].map(
        (start, i): Layer => ({
          source: noise('pink', 511 + i),
          env: env(0.003, 0.05),
          filter: lp(720 + 160 * i),
          start,
          gain: 0.5 + 0.15 * i,
        }),
      ),
      { source: noise('brown', 515), env: env(0.85, 0.12), filter: lp(160, 520), gain: 0.5 },
      { source: crackle(45, 516, 0.004), env: env(0.8, 0.1), filter: hp(1600), gain: 0.25 },
    ]),
    { minGap: 0.25, burst: 3, window: 1.2 },
    3,
    0.5,
    0.4,
    3,
  ),
  /**
   * A Grave Knight braces to lunge down its lane (`KNIGHT.lungeWindup`, 1 s). Iron boots
   * stamping faster and faster, a blade dragged along the lane rising to a hiss, and a rush of
   * air as it drives. Struck armour, not a ring: no state's iron.
   */
  'warn.charge': sfx(
    spec(1.16, [
      ...[0, 0.3, 0.52, 0.68, 0.8, 0.89].map(
        (start, i): Layer => ({
          source: noise('white', 521 + i),
          env: pluck(0.045, 0.002),
          filter: [bp(1900, 2.5), hp(500)],
          start,
          gain: 0.4 + 0.08 * i,
        }),
      ),
      ...[0, 0.3, 0.52, 0.68, 0.8, 0.89].map(
        (start, i): Layer => ({
          source: sine(140 - 6 * i, { freqEnd: 84 }),
          env: pluck(0.08, 0.002),
          start,
          gain: 0.4 + 0.06 * i,
        }),
      ),
      {
        source: noise('white', 528),
        env: env(0.88, 0.06),
        filter: bp(800, 9, 3600),
        gain: 0.55,
      },
      {
        source: noise('pink', 529),
        env: env(0.02, 0.18),
        start: 0.96,
        filter: lp(2600),
        gain: 0.7,
      },
    ]),
    { minGap: 0.4, burst: 2, window: 1.6 },
    3,
    0.55,
    0.5,
    2,
  ),
  /** The Bell-Eater swings its bell back: the toll heard backwards, swelling to the strike. */
  'warn.toll': sfx(
    spec(1.1, [
      ...[110, 132, 165, 220, 330].map(
        (f, i): Layer => ({
          source: sine(f),
          env: env(0.9, 0.12),
          gain: [0.5, 0.3, 0.25, 0.4, 0.2][i] as number,
        }),
      ),
      { source: noise('pink', 474), env: env(0.9, 0.1), filter: bp(1800, 2), gain: 0.2 },
    ]),
    { minGap: 0.5 },
    3,
    0.55,
    0,
    2,
  ),
  /**
   * A set piece: a ring closing or a pack rushing in. Many graves breaking at once and a low
   * groan from every side.
   */
  horde: sfx(
    spec(2.4, [
      { source: crackle(120, 481, 0.012), env: env(0.3, 1.3), filter: bp(520, 0.8), gain: 0.7 },
      { source: noise('brown', 482), env: env(0.4, 1.4), filter: lp(240), gain: 0.6 },
      {
        source: osc('sawtooth', 73.4, { vibrato: { rate: 4.5, depth: 30 } }),
        env: env(0.5, 1, 0.3, 0.5),
        gate: 1.4,
        filter: [lp(380, 760), peak(480, 3, 8)],
        gain: 0.5,
        pan: -0.5,
      },
      {
        source: osc('sawtooth', 87.3, { vibrato: { rate: 5.2, depth: 35 } }),
        env: env(0.6, 1, 0.3, 0.5),
        gate: 1.4,
        filter: [lp(380, 760), peak(560, 3, 8)],
        gain: 0.4,
        pan: 0.5,
      },
    ]),
    { minGap: 3 },
    3,
    0.5,
    0.5,
    2,
  ),
  /** Life is low: two muffled knells, the second a semitone down. */
  'low.life': sfx(
    spec(1.3, [
      ...bell(196, 0, 0.8, 0.22, 0.3),
      ...bell(185, 0.26, 0.8, 0.3, 0.3),
      { source: noise('pink', 491), env: env(0.05, 0.5), filter: bp(420, 2), gain: 0.2 },
    ]),
    { minGap: 4 },
    3,
    0.6,
    0,
    1,
  ),
  /** Dusk: the night begins. One far bell and the wind coming up. */
  dusk: sfx(
    spec(3.6, [
      ...bell(110, 0, 0.8, 0.85, 0.5),
      { source: noise('pink', 492), env: env(0.8, 1.8), filter: bp(520, 1.5), gain: 0.3 },
      { source: osc('triangle', 110), env: env(0.3, 2.6), gain: 0.2 },
    ]),
    { minGap: 5 },
    3,
    0.5,
    0,
    1,
  ),

  // ---- the ground hazards landing (heard once each, where they land) -----------
  /** A thrown headstone strikes: a heavy stone thud, a crack and chips scattering. */
  'hazard.stone': sfx(
    spec(0.5, [
      { source: sine(92, { freqEnd: 48 }), env: pluck(0.2), gain: 0.8 },
      {
        source: osc('triangle', 196, { freqEnd: 120 }),
        env: pluck(0.1),
        filter: lp(900),
        gain: 0.5,
      },
      { source: noise('white', 531), env: pluck(0.07), filter: bp(1700, 1.1), gain: 0.8 },
      { source: crackle(220, 532, 0.003), env: env(0.005, 0.22), filter: bp(3200, 1), gain: 0.5 },
    ]),
    { minGap: 0.12, burst: 3, window: 1 },
    2,
    0.5,
    0.8,
    3,
  ),
  /**
   * The grasping earth erupts: soil bursting up, bony fingers clattering as they close, and a
   * low groan of the buried dead under it.
   */
  'hazard.earth': sfx(
    spec(0.85, [
      { source: noise('brown', 541), env: env(0.006, 0.35), filter: lp(1100, 300), gain: 0.75 },
      { source: crackle(170, 542, 0.005), env: env(0.02, 0.5), filter: bp(2100, 1.3), gain: 0.6 },
      {
        source: osc('sawtooth', 104, { freqEnd: 92, vibrato: { rate: 6, depth: 25 } }),
        env: env(0.06, 0.55),
        filter: [bp(480, 3), hp(120)],
        gain: 0.4,
      },
    ]),
    { minGap: 0.15, burst: 3, window: 1 },
    2,
    0.5,
    0.6,
    3,
  ),

  // ---- what your gear and the lantern do for you --------------------------
  /**
   * The Warding Nail turns a blow: a hard wooden tock, the blow glancing off with a short swish.
   * Its striker is Pinned, and Pinned's own tick says so; this is the blow that missed you.
   */
  'ward.nail': sfx(
    spec(0.36, [
      { source: noise('white', 551), env: pluck(0.02, 0.001), filter: bp(3100, 2), gain: 0.7 },
      { source: osc('triangle', 560, { freqEnd: 470 }), env: pluck(0.06), gain: 0.5 },
      { source: noise('pink', 552), env: env(0.01, 0.22), filter: bp(1500, 2, 520), gain: 0.5 },
    ]),
    GATE.event,
    3,
    0.5,
    0.5,
    2,
  ),
  /** The Veiled Helm: an elite's first blow passes through the veil, a cloth flutter and a slow beating tone. */
  'ward.helm': sfx(
    spec(0.6, [
      { source: noise('pink', 561), env: env(0.02, 0.4), filter: bp(760, 2, 380), gain: 0.35 },
      { source: sine(740), env: env(0.03, 0.5), gain: 0.3 },
      { source: sine(746), env: env(0.03, 0.5), gain: 0.3, pan: 0.3 },
    ]),
    GATE.event,
    3,
    0.45,
    0.3,
    2,
  ),
  /** The pallbearers' Honor Guard catches the blow on the coffin: two dull wooden knocks. */
  'ward.honor': sfx(
    spec(0.4, [
      {
        source: osc('triangle', 208, { freqEnd: 150 }),
        env: pluck(0.09),
        filter: lp(1200),
        gain: 0.6,
      },
      {
        source: osc('triangle', 196, { freqEnd: 140 }),
        env: pluck(0.08),
        start: 0.09,
        filter: lp(1100),
        gain: 0.45,
      },
      { source: noise('pink', 571), env: pluck(0.05), filter: bp(1000, 1.5), gain: 0.5 },
      {
        source: noise('pink', 572),
        env: pluck(0.05),
        start: 0.09,
        filter: bp(900, 1.5),
        gain: 0.4,
      },
    ]),
    GATE.event,
    3,
    0.5,
    0.4,
    2,
  ),
  /**
   * The Headsman's Axe finishes one of the Pinned: a short rising swish, then the blade biting
   * deep, a heavy low chop with a dry wooden crack. No ring: the iron tick is Pinned's alone.
   */
  'gear.axe': sfx(
    spec(0.42, [
      {
        source: noise('white', 581),
        env: env(0.05, 0.02),
        filter: bp(2400, 1.6, 4200),
        gain: 0.35,
      },
      {
        source: osc('triangle', 118, { freqEnd: 62 }),
        env: pluck(0.16),
        start: 0.055,
        filter: lp(900),
        gain: 0.75,
      },
      {
        source: noise('pink', 582),
        env: pluck(0.04),
        start: 0.055,
        filter: bp(1700, 1.8),
        gain: 0.6,
      },
      { source: noise('brown', 583), env: pluck(0.12), start: 0.06, filter: lp(400), gain: 0.5 },
    ]),
    // A payoff of gear, so it sits under the chain cues (it peaked level with the boss's warning
    // and 1-2 dB over every chain), and two chops a second at most: a third was a drum roll.
    { minGap: 0.35, burst: 2, window: 1 },
    2,
    0.4,
    0.5,
    2,
  ),
  /**
   * Mourning Plate lights a candle at your feet: a dull knock on the plate, then a wick catching,
   * a soft breathy flare that rises. Heard at your feet, never louder than the hurt that set it.
   */
  'gear.plate': sfx(
    spec(0.55, [
      {
        source: osc('triangle', 300, { freqEnd: 240 }),
        env: pluck(0.07),
        filter: lp(1400),
        gain: 0.4,
      },
      {
        source: noise('pink', 591),
        env: env(0.06, 0.35),
        start: 0.05,
        filter: bp(700, 1.4, 1500),
        gain: 0.45,
      },
      { source: sine(392, { freqEnd: 440 }), env: env(0.08, 0.32), start: 0.06, gain: 0.16 },
    ]),
    GATE.event,
    3,
    0.4,
    0.3,
    2,
  ),
  /**
   * The Grave Shroud: you sink into the earth. Soil pouring in and closing over, the world going
   * muffled (a filter falling away), a slow sinking tone.
   */
  'shroud.sink': sfx(
    spec(1.2, [
      { source: noise('brown', 581), env: env(0.05, 1.0), filter: lp(1800, 160), gain: 0.8 },
      { source: crackle(90, 582, 0.005), env: env(0.05, 0.7), filter: lp(2400, 500), gain: 0.4 },
      { source: sine(165, { freqEnd: 82 }), env: env(0.08, 1.0), gain: 0.35 },
    ]),
    { minGap: 1 },
    3,
    0.55,
    0,
    1,
  ),
  /** The Grave Shroud lets go: you break back up through the soil, and can be hurt again. */
  'shroud.rise': sfx(
    spec(0.7, [
      { source: noise('brown', 591), env: env(0.25, 0.35), filter: lp(240, 1900), gain: 0.7 },
      { source: crackle(140, 592, 0.004), env: env(0.2, 0.3), filter: bp(1800, 1), gain: 0.45 },
      {
        source: noise('white', 593),
        env: env(0.03, 0.2),
        start: 0.3,
        filter: bp(1100, 2),
        gain: 0.4,
      },
      { source: sine(82, { freqEnd: 165 }), env: env(0.25, 0.3), gain: 0.3 },
    ]),
    { minGap: 1 },
    3,
    0.5,
    0,
    1,
  ),
  /**
   * Shards mend a badly hurt hero (D-018): two soft glass sines lifting a fourth, E to A, short and
   * low in the mix, under the shards' own climb. Not the lantern's sigh, which settles a semitone.
   */
  'mend.shard': sfx(
    spec(0.75, [
      { source: sine(659.25, { freqEnd: 880 }), env: env(0.04, 0.6), gain: 0.32 },
      { source: sine(1318.5, { freqEnd: 1760 }), env: env(0.08, 0.45), gain: 0.08 },
      { source: noise('pink', 602), env: env(0.05, 0.4), filter: bp(2400, 3), gain: 0.07 },
    ]),
    { minGap: 2.5 },
    3,
    0.28,
    0,
    1,
  ),
  /**
   * The Lamplighter steps into candlelight hurt, and her lantern starts to mend her: a soft
   * glass hum settling up a semitone into C and G (a sigh that resolves), and a breath of air.
   * Sines, not Candlelight's warm triangles in D.
   */
  'mend.lantern': sfx(
    spec(1.3, [
      { source: sine(494, { freqEnd: 523.25 }), env: env(0.3, 0.9), gain: 0.4 },
      { source: sine(784), env: env(0.5, 0.75), gain: 0.2 },
      { source: sine(1046.5), env: env(0.45, 0.7), gain: 0.07 },
      { source: noise('pink', 601), env: env(0.3, 0.7), filter: bp(1700, 2), gain: 0.18 },
    ]),
    { minGap: 4 },
    3,
    0.35,
    0,
    1,
  ),

  // ---- the crowd (loops whose level follows how many blows land) --------------
  /** Blows landing on a crowd: a bed of thuds and cuts. Loops. */
  'crowd.fray': {
    spec: {
      duration: LOOP,
      loop: { crossfade: 0.5 },
      normalize: 0.7,
      layers: [
        {
          source: crackle(26, 601, 0.03),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(330, 0.9),
          pan: -0.35,
        },
        {
          source: crackle(20, 602, 0.03),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(520, 1),
          pan: 0.35,
          gain: 0.9,
        },
        {
          source: crackle(34, 603, 0.007),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(1900, 1.2),
          gain: 0.35,
        },
        {
          source: noise('pink', 604),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(700, 0.8),
          tremolo: { rate: 3.125, depth: 0.5 },
          gain: 0.1,
        },
      ],
    },
    bus: 'sfx',
    gate: { minGap: 0 },
    priority: 3,
    maxVoices: 1,
    vary: 0,
    gain: 0.36,
  },
  /** The dead falling apart by the dozen: dry bone clatter. Loops. */
  'crowd.bones': {
    spec: {
      duration: LOOP,
      loop: { crossfade: 0.5 },
      normalize: 0.7,
      layers: [
        {
          source: crackle(30, 611, 0.006),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(1700, 1.6),
          pan: -0.4,
          gain: 0.9,
        },
        {
          source: crackle(22, 612, 0.006),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(2600, 2),
          pan: 0.4,
          gain: 0.7,
        },
        {
          source: crackle(10, 613, 0.02),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(950, 3),
          gain: 0.5,
        },
      ],
    },
    bus: 'sfx',
    gate: { minGap: 0 },
    priority: 3,
    maxVoices: 1,
    vary: 0,
    gain: 0.3,
  },

  // ---- ambience one-shots (the music director scatters them) -----------------
  /** The creak of the dead rising: old wood under strain. */
  'amb.creak': sfx(
    spec(1.3, [
      {
        source: osc('sawtooth', 105, { freqEnd: 92, vibrato: { rate: 17, depth: 220 } }),
        env: env(0.25, 0.5, 0.3, 0.3),
        gate: 0.8,
        filter: [bp(950, 6), lp(2500)],
        gain: 0.6,
      },
      {
        source: noise('pink', 431),
        env: env(0.2, 0.6),
        filter: bp(1600, 3),
        tremolo: { rate: 17, depth: 0.8 },
        gain: 0.2,
      },
    ]),
    { minGap: 2 },
    0,
    0.22,
    3,
    2,
  ),
  /** A groan from under the earth, and soil breaking. */
  'amb.rise': sfx(
    spec(1.8, [
      {
        source: osc('sawtooth', 82, { freqEnd: 68, vibrato: { rate: 4, depth: 35 } }),
        env: env(0.45, 0.9, 0.2, 0.3),
        gate: 1.2,
        filter: [bp(420, 3), lp(900)],
        gain: 0.6,
      },
      { source: crackle(60, 441, 0.01), env: env(0.3, 1.2), filter: bp(600, 0.8), gain: 0.5 },
      { source: noise('brown', 442), env: env(0.3, 1.2), filter: lp(240), gain: 0.4 },
    ]),
    { minGap: 2 },
    0,
    0.25,
    3,
    2,
  ),
  /** A crow far off in the dark. */
  'amb.crow': sfx(
    spec(
      0.75,
      [...caw(0, 0.8, 560, 451), ...caw(0.32, 0.5, 520, 452)].map((l) => ({
        ...l,
        filter: [...(Array.isArray(l.filter) ? l.filter : []), lp(1500)],
      })),
    ),
    { minGap: 3 },
    0,
    0.12,
    2,
    2,
  ),
  /** Wind over the yard: two bands of noise breathing at their own pace. Loops. */
  'amb.wind': {
    spec: {
      duration: LOOP,
      loop: { crossfade: 1 },
      normalize: 0.7,
      layers: [
        {
          source: noise('pink', 461),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(480, 1.4),
          tremolo: { rate: 0.125, depth: 0.7 },
          pan: -0.6,
        },
        {
          source: noise('pink', 462),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(850, 2),
          tremolo: { rate: 0.25, depth: 0.6 },
          pan: 0.6,
          gain: 0.7,
        },
        {
          source: noise('brown', 463),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(240),
          tremolo: { rate: 0.375, depth: 0.4 },
          gain: 0.5,
        },
        {
          source: noise('white', 464),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(2600, 6),
          tremolo: { rate: 0.5, depth: 0.9 },
          gain: 0.08,
        },
      ],
    },
    bus: 'sfx',
    gate: { minGap: 0 },
    priority: 3,
    maxVoices: 1,
    vary: 0,
    gain: 0.3,
  },

  // ---- UI -------------------------------------------------------------------
  'ui.hover': {
    spec: spec(0.06, [
      { source: sine(2300), env: pluck(0.025), gain: 0.5 },
      { source: noise('white', 471), env: pluck(0.006), filter: hp(4000), gain: 0.3 },
    ]),
    bus: 'ui',
    gate: { minGap: 0.04 },
    priority: 0,
    maxVoices: 3,
    vary: 0.3,
    gain: 0.18,
  },
  'ui.pick': {
    // F5 then C6. (Not A5 then E6: those two notes are the Pinned stinger.)
    spec: spec(0.6, [chime(698.5, 0, 0.5, 0.45, 2), chime(1046.5, 0.07, 0.5, 0.5, 2)]),
    bus: 'ui',
    gate: GATE.ui,
    priority: 0,
    maxVoices: 2,
    vary: 0,
    gain: 0.4,
  },
  'ui.reroll': {
    spec: spec(0.32, [
      {
        source: noise('pink', 481),
        env: env(0.02, 0.22),
        filter: bp(1800, 1.5, 3200),
        tremolo: { rate: 26, depth: 0.8 },
        gain: 0.8,
      },
      { source: sine(660, { freqEnd: 990 }), env: pluck(0.12), start: 0.12, gain: 0.15 },
    ]),
    bus: 'ui',
    gate: GATE.ui,
    priority: 0,
    maxVoices: 2,
    vary: 0,
    gain: 0.35,
  },
  'ui.banish': {
    spec: spec(0.45, [
      {
        source: osc('sawtooth', 116, { freqEnd: 78 }),
        env: pluck(0.25),
        filter: lp(650),
        gain: 0.6,
      },
      { source: noise('white', 491), env: env(0.01, 0.3), filter: bp(1600, 1.2, 380), gain: 0.4 },
    ]),
    bus: 'ui',
    gate: GATE.ui,
    priority: 0,
    maxVoices: 2,
    vary: 0,
    gain: 0.4,
  },
  'ui.open': {
    spec: spec(0.45, [
      // Air through a band, over a low A. (Not a low-pass bloom over D4: that is Candlelight.)
      { source: noise('pink', 501), env: env(0.12, 0.25), filter: bp(700, 0.8, 1500), gain: 0.6 },
      { source: sine(220), env: env(0.1, 0.3), gain: 0.2 },
    ]),
    bus: 'ui',
    gate: GATE.ui,
    priority: 0,
    maxVoices: 2,
    vary: 0,
    gain: 0.35,
  },
  'ui.close': {
    spec: spec(0.3, [
      { source: noise('pink', 511), env: env(0.01, 0.2), filter: lp(1600, 300), gain: 0.6 },
      { source: sine(220), env: pluck(0.18), gain: 0.2 },
    ]),
    bus: 'ui',
    gate: GATE.ui,
    priority: 0,
    maxVoices: 2,
    vary: 0,
    gain: 0.32,
  },

  // ---- music: loops ---------------------------------------------------------
  /** The ground of the night: a low D and its fifth, breathing. */
  'mx.drone': {
    spec: {
      duration: LOOP,
      loop: { crossfade: 0.5 },
      normalize: 0.7,
      layers: [
        {
          source: sine(lf(73.42)),
          env: env(0.01, 0, 1, 0.01),
          gain: 0.4,
          tremolo: { rate: 0.125, depth: 0.25 },
        },
        {
          source: sine(lf(110)),
          env: env(0.01, 0, 1, 0.01),
          gain: 0.3,
          tremolo: { rate: 0.25, depth: 0.3 },
          pan: 0.3,
        },
        {
          source: osc('sawtooth', lf(73.42)),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(420),
          gain: 0.42,
          pan: -0.3,
        },
        {
          source: osc('triangle', lf(146.83)),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(600),
          gain: 0.22,
          tremolo: { rate: 0.375, depth: 0.5 },
        },
      ],
    },
    bus: 'music',
    gate: { minGap: 0 },
    priority: 3,
    maxVoices: 1,
    vary: 0,
    gain: 0.4,
  },
  /** Dread: a minor second and a tritone over the drone, rising with tension. */
  'mx.dread': {
    spec: {
      duration: LOOP,
      loop: { crossfade: 0.5 },
      normalize: 0.7,
      layers: [
        {
          source: osc('sawtooth', lf(146.83)),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(700),
          gain: 0.4,
          pan: -0.4,
          tremolo: { rate: 0.5, depth: 0.35 },
        },
        {
          source: osc('sawtooth', lf(155.56)),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(700),
          gain: 0.35,
          pan: 0.4,
          tremolo: { rate: 0.375, depth: 0.4 },
        },
        {
          source: osc('sawtooth', lf(207.65)),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(900),
          gain: 0.2,
          tremolo: { rate: 0.625, depth: 0.5 },
        },
        {
          source: noise('pink', 521),
          env: env(0.01, 0, 1, 0.01),
          filter: bp(300, 3),
          gain: 0.15,
          tremolo: { rate: 2, depth: 0.6 },
        },
      ],
    },
    bus: 'music',
    gate: { minGap: 0 },
    priority: 3,
    maxVoices: 1,
    vary: 0,
    gain: 0.3,
  },
  /** Dawn: a warm open D major with an added ninth. */
  'mx.dawn': {
    spec: {
      duration: LOOP,
      loop: { crossfade: 0.5 },
      normalize: 0.7,
      layers: [146.83, 220, 293.66, 369.99, 329.63].map(
        (f, i): Layer => ({
          source: osc('triangle', lf(f)),
          env: env(0.01, 0, 1, 0.01),
          filter: lp(1600),
          gain: [0.5, 0.35, 0.3, 0.25, 0.15][i] as number,
          pan: (i - 2) * 0.25,
          tremolo: { rate: [0.125, 0.25, 0.375, 0.25, 0.5][i] as number, depth: 0.3 },
        }),
      ),
    },
    bus: 'music',
    gate: { minGap: 0 },
    priority: 3,
    maxVoices: 1,
    vary: 0,
    gain: 0.3,
  },

  // ---- music: notes (transposed by playback rate) ---------------------------
  /** A small bronze bell; base A4. */
  'mn.bell': music(spec(2.6, bell(440, 0, 1, 0.5, 0.7), 0.8), 0.32),
  /** A far, large bell; base D3, darkened by distance. */
  'mn.toll': music(
    spec(
      4.4,
      bell(D3, 0, 1, 1).map((l) => ({ ...l, filter: lp(1400) })),
    ),
    0.4,
  ),
  /** A glass-like high note; base D6. */
  'mn.glass': music(
    spec(2.2, [
      { source: sine(1174.66), env: env(0.01, 1.8), gain: 0.6 },
      { source: sine(2349.3), env: env(0.005, 0.8), gain: 0.15 },
    ]),
    0.14,
  ),
  /** A low bowed string swell; base D3. */
  'mn.string': music(
    spec(3.6, [
      {
        source: osc('sawtooth', D3, { detune: -6, vibrato: { rate: 5, depth: 8 } }),
        env: env(0.9, 1.2, 0.5, 0.9),
        gate: 2.2,
        filter: lp(850),
        gain: 0.5,
        pan: -0.25,
      },
      {
        source: osc('sawtooth', D3, { detune: 7, vibrato: { rate: 5.4, depth: 9 } }),
        env: env(0.9, 1.2, 0.5, 0.9),
        gate: 2.2,
        filter: lp(850),
        gain: 0.5,
        pan: 0.25,
      },
    ]),
    0.22,
  ),
  /** A frame drum, low and soft-skinned. */
  'mn.drum': music(
    spec(0.8, [
      { source: sine(88, { freqEnd: 52 }), env: pluck(0.4), gain: 1 },
      { source: noise('brown', 531), env: pluck(0.1), filter: lp(320), gain: 0.5 },
      { source: noise('pink', 532), env: pluck(0.04), filter: bp(260, 1.5), gain: 0.4 },
    ]),
    0.4,
  ),
  /** A heartbeat: lub-dub. */
  'mn.heart': music(
    spec(0.55, [
      { source: sine(62, { freqEnd: 40 }), env: pluck(0.13), gain: 1 },
      { source: noise('brown', 541), env: pluck(0.06), filter: lp(180), gain: 0.4 },
      { source: sine(56, { freqEnd: 38 }), env: pluck(0.12), start: 0.17, gain: 0.75 },
    ]),
    0.5,
  ),
} satisfies Record<string, BankEntry>;

function music(s: SoundSpec, gain: number): BankEntry {
  return { spec: s, bus: 'music', gate: { minGap: 0 }, priority: 3, maxVoices: 8, vary: 0, gain };
}

// ---------------------------------------------------------------- mastering ----
// What the offline renders showed (docs/workstreams/audio.md, wave 3) and what was done about
// it, kept in one table so the sounds above stay readable:
// - `hp`: a high-pass on every layer. Sounds that glide below 40 Hz, or that open a low-pass
//   from near zero, carried DC and sub-bass no speaker plays: it only ate headroom.
// - `lp`: a low-pass on every layer. The sizzles put half their energy above 10 kHz.
// - `add`: a body an octave up. Sounds that lived only in 40 to 100 Hz vanish on laptop
//   speakers and pile into mud on anything bigger; the body is what a small speaker plays.

const body = (f: number, fEnd: number, decay: number, gain: number, start = 0): Layer => ({
  source: osc('triangle', f, { freqEnd: fEnd }),
  env: pluck(decay),
  filter: lp(900),
  gain,
  start,
});

const MASTER: Readonly<Record<string, { hp?: number; lp?: number; add?: Layer[] }>> = {
  'cast.arc': { hp: 40 },
  'cast.wheel': { hp: 40, add: [body(104, 88, 0.6, 0.25)] },
  'cast.candle': { hp: 60 },
  'cast.coffin': { hp: 36, add: [body(150, 96, 0.2, 0.6)] },
  'cast.plot': { hp: 45, add: [body(116, 116, 0.5, 0.35)] },
  'hit.arc': { hp: 36 },
  'hit.wheel': { hp: 40, add: [body(190, 120, 0.08, 0.45)] },
  'hit.coffin': {
    hp: 36,
    add: [
      body(164, 104, 0.12, 0.55),
      { source: noise('pink', 142), env: pluck(0.03), filter: bp(650, 1), gain: 0.35 },
    ],
  },
  'hit.candle': { lp: 7500 },
  'hit.words': { lp: 7500 },
  'hit.ravens': { lp: 7500 },
  'kill.brute': { hp: 36, add: [body(184, 96, 0.18, 0.5)] },
  'kill.knight': { hp: 34 },
  'state.grave': { hp: 40, add: [{ source: osc('triangle', D3), env: pluck(0.2), gain: 0.3 }] },
  'state.candle': { hp: 70 },
  'chain.grave': { hp: 36, add: [{ source: osc('triangle', D3), env: pluck(0.5), gain: 0.25 }] },
  'grave.sealed': { hp: 36, add: [body(132, 98, 0.4, 0.5)] },
  'shrine.pyre': { hp: 60 },
  'shrine.storm': { hp: 36 },
  'elite.rise': { hp: 36 },
  'boss.rise': { hp: 32 },
  'boss.rage': { hp: 36 },
  'boss.dead': { hp: 34, add: [body(110, 73.4, 1.5, 0.4)] },
  death: { hp: 36 },
  'ui.close': { hp: 60 },
  'mn.drum': { hp: 36, add: [body(176, 104, 0.22, 0.5)] },
  'mn.heart': { hp: 38, add: [body(124, 80, 0.1, 0.4), body(112, 76, 0.1, 0.3, 0.17)] },
};

for (const [name, m] of Object.entries(MASTER)) {
  const entry = (BANK as Record<string, BankEntry>)[name];
  if (!entry) continue;
  const extra: FilterSpec[] = [];
  if (m.hp !== undefined) extra.push(hp(m.hp));
  if (m.lp !== undefined) extra.push(lp(m.lp));
  const layers = [...entry.spec.layers, ...(m.add ?? [])].map(
    (l): Layer => ({
      ...l,
      filter: [...(Array.isArray(l.filter) ? l.filter : l.filter ? [l.filter] : []), ...extra],
    }),
  );
  entry.spec = { ...entry.spec, layers };
}

export type SoundName = keyof typeof BANK;
export const SOUND_NAMES = Object.keys(BANK) as SoundName[];
/** Index of each sound: the key the rate gate and the batch use. */
export const SOUND_INDEX: Readonly<Record<SoundName, number>> = Object.fromEntries(
  SOUND_NAMES.map((n, i) => [n, i]),
) as Record<SoundName, number>;
/** Every sound's playing length at rate 1, in seconds. */
export const SOUND_SECONDS: readonly number[] = SOUND_NAMES.map((n) => BANK[n].spec.duration);
/**
 * How much a sound matters to the player, least first. The class is the sound's rank in the
 * voice pool, its place in the queue each frame, and which budget of starts it spends
 * (`BUDGET_PER_SECOND` in `index.ts`). Who wins when the yard is full is decided here.
 */
export const TIER = {
  /** Shards and the yard's own noises: first to go. */
  shard: 0,
  /** States taking hold in the crowd. */
  state: 1,
  /** Blows landing in the crowd. */
  hit: 2,
  /** The dead falling. */
  kill: 3,
  /** The warden's own casts. */
  cast: 4,
  /** What a build pays out: chains, shrines, a sealed grave, the toll. */
  payoff: 5,
  /** What the player must never miss: hurt, warnings, low life, level up, the boss, the ends. */
  must: 6,
} as const;
export const TIER_COUNT = 7;

function tierOf(name: string): number {
  if (
    /^(hurt|warn\.|hazard\.|ward\.|gear\.plate|shroud\.|mend\.|low\.life|level|boss\.|elite\.rise|death|dawn|dusk|horde|union|vow)/.test(
      name,
    )
  )
    return TIER.must;
  if (/^chain\..*\.first$/.test(name) || name === 'kill.knight') return TIER.must;
  if (/^(chain\.|shrine\.|grave\.sealed|cast\.bell|gear\.axe)/.test(name)) return TIER.payoff;
  if (name.startsWith('cast.')) return TIER.cast;
  if (name.startsWith('kill.')) return TIER.kill;
  if (name.startsWith('hit.')) return TIER.hit;
  if (name.startsWith('state.')) return TIER.state;
  // Loops, music and UI never go through the pool; they are ranked so nothing can outrank them.
  if (/^(crowd\.|mx\.|mn\.|ui\.)/.test(name) || name === 'amb.wind') return TIER.must;
  return TIER.shard;
}
/** Every sound's tier, by index. */
export const SOUND_TIER: readonly number[] = SOUND_NAMES.map(tierOf);
/** Loops (started with `loop`, never `play`). */
export const LOOP_NAMES = SOUND_NAMES.filter((n) => BANK[n].spec.loop !== undefined);
/**
 * The four states in sound. Each state's tick and its three chain stingers are one family, and
 * `fm` is the FM ratio that family alone may use (null: the family is not FM).
 */
export const STATE_VOICE = {
  grave: {
    sounds: ['state.grave', 'chain.grave', 'chain.grave.first', 'chain.grave.small'],
    fm: null,
  },
  pinned: {
    sounds: ['state.pinned', 'chain.pinned', 'chain.pinned.first', 'chain.pinned.small'],
    fm: IRON,
  },
  candlelight: {
    sounds: ['state.candle', 'chain.candle', 'chain.candle.first', 'chain.candle.small'],
    fm: null,
  },
  named: {
    sounds: ['state.named', 'chain.named', 'chain.named.first', 'chain.named.small'],
    fm: GLINT,
  },
} as const satisfies Record<StateId, { sounds: readonly SoundName[]; fm: number | null }>;
/** Music notes: base MIDI note each is rendered at. */
export const NOTE_BASE = {
  'mn.bell': 69,
  'mn.toll': 50,
  'mn.glass': 86,
  'mn.string': 50,
  'mn.drum': 0,
  'mn.heart': 0,
} as const satisfies Partial<Record<SoundName, number>>;
export type NoteName = keyof typeof NOTE_BASE;
