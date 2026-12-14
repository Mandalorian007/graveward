/**
 * Rites: rule cards that bend the whole night (pitch "Rites"). The first build offers Salt,
 * Open Gate and Mourning at dusk. Each raises one flag (`rite:<id>`) in `Modifiers.flags`.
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
  mods: { groundRadius?: number; groundDuration?: number };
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
};

export const DEALT_RITES: readonly RiteId[] = ['salt', 'open-gate', 'mourning'];
