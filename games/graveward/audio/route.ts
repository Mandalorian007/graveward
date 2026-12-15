/**
 * Which sound each run event makes. Pure (no WebAudio), so the mapping is tested in Node, and
 * allocation-free: `routeEvent` writes into cues the caller owns.
 */
import { SKILLS } from '../content/skills';
import { LUNGE } from '../rules/lunge';
import type {
  EnemyKind,
  GearProc,
  RunEvent,
  Shrine,
  SkillId,
  StateId,
  Telegraph,
  WardBy,
} from '../rules/types';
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
  /**
   * With `spatial`: the position only pans the sound, it never makes it quieter. For what
   * happens to the hero (a blow from the left is heard on the left, at full level).
   */
  full: boolean;
}

export const newCues = (n = 3): Cue[] =>
  Array.from({ length: n }, () => ({
    name: 'hit.generic' as SoundName,
    gain: 1,
    rate: 1,
    x: 0,
    z: 0,
    spatial: false,
    full: false,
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
  'carrion-verdict': { cast: 'cast.verdict', hit: 'hit.ravens' },
  'breaking-wheel': { cast: 'cast.breaking', hit: 'hit.wheel' },
  'unmarked-grave': { cast: 'cast.pit', hit: 'hit.plot' },
  // Each bite is a cast: the deathwatch's tick, faster as its elite weakens.
  deathwatch: { cast: 'cast.deathwatch', hit: 'hit.nails' },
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

/**
 * How big a chain is, as `fx` draws it: the first time a chain fires tonight is the big one; a
 * chain not seen for a while is news again; a repeat within seconds is routine.
 */
export const CHAIN_SMALL = 0;
export const CHAIN_FRESH = 1;
export const CHAIN_FIRST = 2;
export type ChainSize = typeof CHAIN_SMALL | typeof CHAIN_FRESH | typeof CHAIN_FIRST;

/** Each state's stingers, by `ChainSize`. */
const CHAIN_SOUND: Readonly<Record<StateId, readonly [SoundName, SoundName, SoundName]>> = {
  grave: ['chain.grave.small', 'chain.grave', 'chain.grave.first'],
  pinned: ['chain.pinned.small', 'chain.pinned', 'chain.pinned.first'],
  candlelight: ['chain.candle.small', 'chain.candle', 'chain.candle.first'],
  named: ['chain.named.small', 'chain.named', 'chain.named.first'],
};

/** Game seconds a chain must be unseen to be news again (`fx` uses the same number). */
export const CHAIN_FRESH_AFTER = 8;

/**
 * Remembers when each chain last fired, to size the next one. Chains are few (pairs of
 * skills), so the map stops growing within a night; `clear` for a new night.
 */
export class ChainSizer {
  private readonly seen = new Map<string, number>();

  size(chainId: string, first: boolean, now: number): ChainSize {
    const last = this.seen.get(chainId);
    this.seen.set(chainId, now);
    if (first) return CHAIN_FIRST;
    return last === undefined || now - last > CHAIN_FRESH_AFTER || now < last
      ? CHAIN_FRESH
      : CHAIN_SMALL;
  }

  clear(): void {
    this.seen.clear();
  }
}

/** The warning each windup gives. `rise` has none: the elite's own rising is its sound. */
export const TELEGRAPH_SOUND: Readonly<Record<Telegraph['kind'], SoundName | null>> = {
  cleave: 'warn.heavy',
  slam: 'warn.heavy',
  charge: 'warn.heavy',
  toll: 'warn.toll',
  rise: null,
  stone: 'warn.stone',
  earth: 'warn.earth',
};

/**
 * What a windup sounds like when it lands, for the ground hazards (the stone striking, the hands
 * coming up). The others land on the hero, and `hurt` is their sound.
 */
export const LANDING_SOUND: Readonly<Record<Telegraph['kind'], SoundName | null>> = {
  cleave: null,
  slam: null,
  charge: null,
  toll: null,
  rise: null,
  stone: 'hazard.stone',
  earth: 'hazard.earth',
};

/** What turned a blow, in sound. */
export const WARD_SOUND: Readonly<Record<WardBy, SoundName>> = {
  'warding-nail': 'ward.nail',
  'veiled-helm': 'ward.helm',
  'honor-guard': 'ward.honor',
};

/** Gear at work, in sound. */
export const GEAR_SOUND: Readonly<Record<GearProc, SoundName>> = {
  'headsmans-axe': 'gear.axe',
  'mourning-plate': 'gear.plate',
};

/**
 * The sound of a windup that has just begun, or null. `by` is the kind of the one winding it up
 * when it is known. A Grave Knight's charge is its lunge; a wraith's lunge is a `charge` of the
 * lunge's own length (`rules/lunge.ts`); the Bell-Eater's charge is a heavy one.
 */
export function telegraphSound(t: Telegraph, by: EnemyKind | null = null): SoundName | null {
  if (t.kind === 'charge') {
    if (by === 'grave-knight') return 'warn.charge';
    if (by === 'wraith' || (by === null && t.len === LUNGE.len && t.r === LUNGE.halfWidth)) {
      return 'warn.lunge';
    }
  }
  return TELEGRAPH_SOUND[t.kind];
}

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
  c.full = false;
}

/**
 * Fill `out` with the sounds `e` makes and return how many (0..3). `out` needs 3 cues.
 * `shardStreak` is how many shards were picked up in a row (it lifts the shard's pitch);
 * `chainSize` is which of a chain's three stingers to play (default: from `first` alone).
 */
export function routeEvent(
  e: RunEvent,
  out: Cue[],
  shardStreak = 0,
  chainSize: ChainSize | -1 = -1,
): number {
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
      const size: number = chainSize >= 0 ? chainSize : e.first ? CHAIN_FIRST : CHAIN_FRESH;
      set(a, CHAIN_SOUND[chainState(e.from, e.to)][size] as SoundName, 1, 1, e.x, e.z, true);
      return 1;
    }
    case 'hurt':
      // Heard from the side the blow came from, never quieter for it.
      set(a, 'hurt', Math.min(1, 0.6 + e.amount / 40), 1, e.x, e.z, true);
      a.full = true;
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
    case 'vow-earned':
      // A quieter, higher promise: the vow itself comes with the next level.
      set(a, 'vow', 0.6, 1.5, 0, 0, false);
      return 1;
    case 'boss':
      set(
        a,
        e.phase === 'dead' ? 'boss.dead' : e.phase === 'rage' ? 'boss.rage' : 'boss.rise',
        1,
        1,
        0,
        0,
        false,
      );
      return 1;
    case 'dawn':
      set(a, 'dawn', 1, 1, 0, 0, false);
      return 1;
    case 'death':
      set(a, 'death', 1, 1, 0, 0, false);
      return 1;
    case 'ward':
      // It happened to the hero: heard from the striker's side, at full level.
      set(a, WARD_SOUND[e.by], 1, 1, e.x, e.z, true);
      a.full = true;
      return 1;
    case 'gear':
      // The axe falls in the crowd, where it struck; the plate is at the hero's feet, full level.
      set(a, GEAR_SOUND[e.gear], 1, 1, e.x, e.z, true);
      a.full = e.gear === 'mourning-plate';
      return 1;
    default: {
      // Compile-time proof that every `RunEvent` is routed: a new variant fails to typecheck here.
      const never: never = e;
      return never;
    }
  }
}
