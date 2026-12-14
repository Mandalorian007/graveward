/**
 * Which sound each run event makes. Pure (no WebAudio), so the mapping is tested in Node, and
 * allocation-free: `routeEvent` writes into cues the caller owns.
 */
import { SKILLS } from '../content/skills';
import type { EnemyKind, RunEvent, Shrine, SkillId, StateId } from '../rules/types';
import type { SoundName } from './bank';

export interface Cue {
  name: SoundName;
  /** Mix level on top of the bank's, 0..1+. */
  gain: number;
  /** Playback rate on top of the bank's jitter. */
  rate: number;
  /** World position, when the sound has one (`spatial`). */
  x: number;
  z: number;
  spatial: boolean;
}

export const newCues = (n = 3): Cue[] =>
  Array.from({ length: n }, () => ({
    name: 'hit.generic' as SoundName,
    gain: 1,
    rate: 1,
    x: 0,
    z: 0,
    spatial: false,
  }));

/** Each skill's voice: cast and hit sounds share the stem. */
export const SKILL_SOUND: Readonly<Record<SkillId, { cast: SoundName; hit: SoundName }>> = {
  'gravediggers-arc': { cast: 'cast.arc', hit: 'hit.arc' },
  'coffin-nails': { cast: 'cast.nails', hit: 'hit.nails' },
  'hearse-wheel': { cast: 'cast.wheel', hit: 'hit.wheel' },
  'vigil-candles': { cast: 'cast.candle', hit: 'hit.candle' },
  'passing-bell': { cast: 'cast.bell', hit: 'hit.bell' },
  'last-words': { cast: 'cast.words', hit: 'hit.words' },
  pallbearers: { cast: 'cast.coffin', hit: 'hit.coffin' },
  'grasping-plot': { cast: 'cast.plot', hit: 'hit.plot' },
  'murder-of-ravens': { cast: 'cast.ravens', hit: 'hit.ravens' },
  // The coffin carries the bell: every slam tolls (the toll is added in `routeEvent`).
  'funeral-march': { cast: 'cast.coffin', hit: 'hit.coffin' },
  'ossuary-choir': { cast: 'cast.choir', hit: 'hit.candle' },
  'fence-line': { cast: 'cast.fence', hit: 'hit.fence' },
  censer: { cast: 'cast.censer', hit: 'hit.censer' },
  'restless-hound': { cast: 'cast.hound', hit: 'hit.hound' },
};

export const KILL_SOUND: Readonly<Record<EnemyKind, SoundName>> = {
  shambler: 'kill.bones',
  wraith: 'kill.wraith',
  brute: 'kill.brute',
  'grave-knight': 'kill.knight',
  'bell-eater': 'kill.knight',
};

export const STATE_SOUND: Readonly<Record<StateId, SoundName>> = {
  grave: 'state.grave',
  pinned: 'state.pinned',
  candlelight: 'state.candle',
  named: 'state.named',
};

export const SHRINE_SOUND: Readonly<Record<Shrine['kind'], SoundName>> = {
  font: 'shrine.font',
  pyre: 'shrine.pyre',
  storm: 'shrine.storm',
};

/** Semitones a streak of shards climbs: a pentatonic scale, an octave at most. */
const SHARD_STEPS: readonly number[] = [0, 2, 4, 7, 9, 12];

const CHAIN_SOUND: Readonly<Record<StateId, [SoundName, SoundName]>> = {
  grave: ['chain.grave', 'chain.grave.first'],
  pinned: ['chain.pinned', 'chain.pinned.first'],
  candlelight: ['chain.candle', 'chain.candle.first'],
  named: ['chain.named', 'chain.named.first'],
};

/**
 * The state a chain runs through: what `from` leaves that `to` uses. (A chain with no such
 * state would be a rules bug; it falls back to whichever state either skill touches.)
 */
export function chainState(from: SkillId, to: SkillId): StateId {
  const leaves = SKILLS[from].leaves;
  const uses = SKILLS[to].uses;
  for (let i = 0; i < leaves.length; i++) {
    const s = leaves[i] as StateId;
    if (uses.indexOf(s) >= 0) return s;
  }
  return leaves[0] ?? uses[0] ?? 'named';
}

function set(
  c: Cue,
  name: SoundName,
  gain: number,
  rate: number,
  x: number,
  z: number,
  sp: boolean,
) {
  c.name = name;
  c.gain = gain;
  c.rate = rate;
  c.x = x;
  c.z = z;
  c.spatial = sp;
}

/**
 * Fill `out` with the sounds `e` makes and return how many (0..3). `out` needs 3 cues.
 * `shardStreak` is how many shards were picked up in a row (it lifts the shard's pitch).
 */
export function routeEvent(e: RunEvent, out: Cue[], shardStreak = 0): number {
  const a = out[0] as Cue;
  const b = out[1] as Cue;
  switch (e.type) {
    case 'cast': {
      set(a, SKILL_SOUND[e.skill].cast, 1, 1, e.x, e.z, true);
      if (e.skill === 'funeral-march') {
        set(b, 'cast.bell', 0.7, 1, e.x, e.z, true);
        return 2;
      }
      return 1;
    }
    case 'hit': {
      const name = e.skill ? SKILL_SOUND[e.skill].hit : 'hit.generic';
      set(a, name, 1, 1, e.x, e.z, true);
      if (e.crit) {
        set(b, 'hit.crit', 1, 1, e.x, e.z, true);
        return 2;
      }
      return 1;
    }
    case 'kill':
      set(a, KILL_SOUND[e.kind], 1, 1, e.x, e.z, true);
      return 1;
    case 'state':
      set(a, STATE_SOUND[e.state], 1, 1, e.x, e.z, true);
      return 1;
    case 'chain': {
      const pair = CHAIN_SOUND[chainState(e.from, e.to)];
      set(a, e.first ? pair[1] : pair[0], 1, 1, e.x, e.z, true);
      return 1;
    }
    case 'hurt':
      set(a, 'hurt', Math.min(1, 0.6 + e.amount / 40), 1, 0, 0, false);
      return 1;
    case 'shard': {
      // A pentatonic climb, an octave at most, so a sweep of shards sings.
      const step = SHARD_STEPS[Math.min(5, Math.floor(shardStreak / 3))] as number;
      set(a, 'shard', 1, 2 ** (step / 12), 0, 0, false);
      return 1;
    }
    case 'level':
      set(a, 'level', 1, 1, 0, 0, false);
      return 1;
    case 'elite-rise':
      set(a, 'elite.rise', 1, 1, e.x, e.z, true);
      return 1;
    case 'shrine':
      set(a, SHRINE_SOUND[e.kind], 1, 1, e.x, e.z, true);
      return 1;
    case 'grave-sealed':
      set(a, 'grave.sealed', 1, 1, e.x, e.z, true);
      return 1;
    case 'union':
      set(a, 'union', 1, 1, 0, 0, false);
      return 1;
    case 'vow':
      set(a, 'vow', 1, 1, 0, 0, false);
      return 1;
    case 'boss':
      // The rage has no cue of its own yet: it borrows the rising, pitched up.
      if (e.phase === 'dead') set(a, 'boss.dead', 1, 1, 0, 0, false);
      else set(a, 'boss.rise', 1, e.phase === 'rage' ? 1.25 : 1, 0, 0, false);
      return 1;
    case 'dawn':
      set(a, 'dawn', 1, 1, 0, 0, false);
      return 1;
    case 'death':
      set(a, 'death', 1, 1, 0, 0, false);
      return 1;
    default: {
      // Compile-time proof that every `RunEvent` is routed: a new variant fails to typecheck here.
      const never: never = e;
      return never;
    }
  }
}
