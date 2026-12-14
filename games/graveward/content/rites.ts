/**
 * Rites: rule cards that bend the whole night (pitch "Rites"). Three of the five are offered at
 * dusk, and three of the four you did not take after the first Grave Knight falls (the midnight
 * rite, `MIDNIGHT_RITE`). Each raises one flag (`rite:<id>`) in `Modifiers.flags`.
 * Salt is pure numbers and `computeModifiers` applies it (once: nothing else may); Open Gate and
 * Mourning are read by the sim (the director and the elite kill) from the flag and `params`.
 */
import type { RiteId } from '../rules/types';

export interface RiteData {
  id: RiteId;
  name: string;
  /** The pitch's rule, one line: the card's headline. */
  rule: string;
  /** Exactly what changes, in plain numbers. */
  detail: string;
  flag: string;
  mods: { groundRadius?: number; groundDuration?: number; cooldown?: number };
  params: Record<string, number>;
}

export const RITES: Record<RiteId, RiteData> = {
  salt: {
    id: 'salt',
    name: 'Rite of Salt',
    rule: 'Ground effects are twice as large and last half as long.',
    detail: 'Graves, candles and plots cover twice the ground but fade in half the time.',
    flag: 'rite:salt',
    mods: { groundRadius: 2, groundDuration: 0.5 },
    params: {},
  },
  'open-gate': {
    id: 'open-gate',
    name: 'Rite of the Open Gate',
    rule: 'Twice the dead, twice the shards.',
    detail:
      'Twice as many of the dead rise all night. Each still leaves its one shard, so there are twice as many to gather.',
    flag: 'rite:open-gate',
    mods: {},
    params: { spawn: 2 },
  },
  mourning: {
    id: 'mourning',
    name: 'Rite of Mourning',
    rule: 'Every elite you kill makes you permanently stronger tonight.',
    detail: 'Each elite you kill gives every skill 10% more damage and you 10% more life.',
    flag: 'rite:mourning',
    mods: {},
    params: { damagePerElite: 0.1, lifePerElite: 0.1 },
  },
  'quiet-hour': {
    id: 'quiet-hour',
    name: 'Rite of the Quiet Hour',
    rule: 'Skills come round much faster, but shards fade if you leave them.',
    detail:
      'Every skill waits 30% less between casts. A shard left lying for 8 seconds fades away.',
    flag: 'rite:quiet-hour',
    mods: { cooldown: 0.7 },
    params: { fadeAfter: 8 },
  },
  'bound-dead': {
    id: 'bound-dead',
    name: 'Rite of the Bound Dead',
    rule: 'The marked dead break easily. The unmarked are harder to kill.',
    detail:
      'The Pinned, the Named and the dead in candlelight take 40% more damage. Every other enemy takes 15% less.',
    flag: 'rite:bound-dead',
    mods: {},
    params: { marked: 1.4, unmarked: 0.85 },
  },
};

/** Every rite. Three are offered at dusk; three of those you did not take, at midnight. */
export const DEALT_RITES: readonly RiteId[] = [
  'salt',
  'open-gate',
  'mourning',
  'quiet-hour',
  'bound-dead',
];

/** Rites on the table at each pick. */
export const RITES_OFFERED = 3;

/**
 * The midnight rite: the second pick opens at `at` seconds once an elite has fallen, or at
 * `latest` whatever happened.
 */
export const MIDNIGHT_RITE = { at: 300, latest: 360 } as const;

/**
 * The rite always on the table at dusk: Mourning, the plain first-night pick. The other two
 * dusk cards are drawn from the rest, so every first night can be the night the game was tuned on.
 */
export const DUSK_RITE: RiteId = 'mourning';
