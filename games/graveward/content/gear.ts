/**
 * Gear: five slots, ten items, two per slot (pitch "Gear"). Elites drop a reliquary of two.
 *
 * Gear is where the rule-breaking lives. Each item raises one flag (its id) in
 * `Modifiers.flags`; rules-core reads the flag and the numbers in `params` to implement it.
 * Plain numeric effects (life, speed) go in `mods` and `computeModifiers` folds them in.
 * docs/design/build-design.md lists every flag, its meaning and the code that reads it.
 */
import type { GearSlot, SkillId } from '../rules/types';

export type GearItemId =
  | 'long-spade'
  | 'nailers-hammer'
  | 'veiled-helm'
  | 'epitaph-mask'
  | 'mourning-plate'
  | 'grave-shroud'
  | 'pallbearers-tread'
  | 'restless-boots'
  | 'bell-ringers-rope'
  | 'rosary-of-teeth';

export interface GearData {
  id: GearItemId;
  slot: GearSlot;
  name: string;
  /** One or two plain sentences: exactly what it does. */
  text: string;
  /** The flag it raises in `Modifiers.flags` (equal to its id). */
  flag: string;
  /** Plain multipliers folded into `Modifiers` (product with everything else). */
  mods: { maxLife?: number; moveSpeed?: number; cooldown?: number; pickupRadius?: number };
  /** Numbers the flag's consumer reads. Keys are documented in build-design.md. */
  params: Record<string, number>;
  /** Skills it changes or works with (the reliquary prefers items that touch your skills). */
  touches: SkillId[];
  /** The item does nothing unless you own one of these. Empty means it always works. */
  requires: SkillId[];
}

export const GEAR_SLOTS: readonly GearSlot[] = ['weapon', 'helm', 'armor', 'boots', 'relic'];

export const SLOT_NAME: Record<GearSlot, string> = {
  weapon: 'Weapon',
  helm: 'Helm',
  armor: 'Armor',
  boots: 'Boots',
  relic: 'Relic',
};

export const GEAR: Record<GearItemId, GearData> = {
  'long-spade': {
    id: 'long-spade',
    slot: 'weapon',
    name: 'The Long Spade',
    text: "Gravedigger's Arc reaches twice as far and swings 35% slower.",
    flag: 'long-spade',
    mods: {},
    params: { reach: 2, cooldown: 1.35 },
    touches: ['gravediggers-arc'],
    requires: ['gravediggers-arc'],
  },
  'nailers-hammer': {
    id: 'nailers-hammer',
    slot: 'weapon',
    name: "Nailer's Hammer",
    text: 'Coffin Nails fly in one tight line instead of a fan, and every nail passes through everything in its way.',
    flag: 'nailers-hammer',
    mods: {},
    params: { spacing: 0.35 },
    touches: ['coffin-nails'],
    requires: ['coffin-nails'],
  },
  'veiled-helm': {
    id: 'veiled-helm',
    slot: 'helm',
    name: 'Veiled Helm',
    text: 'You see elites three seconds before they rise, and the first hit from each one misses.',
    flag: 'veiled-helm',
    mods: {},
    params: { warn: 3 },
    touches: [],
    requires: [],
  },
  'epitaph-mask': {
    id: 'epitaph-mask',
    slot: 'helm',
    name: 'Epitaph Mask',
    text: 'Last Words names an elite first whenever one is near, and every Named enemy drops three extra shards.',
    flag: 'epitaph-mask',
    mods: {},
    params: { range: 20, shards: 3 },
    touches: ['last-words'],
    requires: ['last-words'],
  },
  'mourning-plate': {
    id: 'mourning-plate',
    slot: 'armor',
    name: 'Mourning Plate',
    text: '30% more life. Taking a hit lights a Vigil Candle at your feet, at most once every two seconds.',
    flag: 'mourning-plate',
    mods: { maxLife: 1.3 },
    params: { every: 2 },
    touches: ['vigil-candles', 'passing-bell', 'pallbearers'],
    requires: [],
  },
  'grave-shroud': {
    id: 'grave-shroud',
    slot: 'armor',
    name: 'Grave Shroud',
    text: 'When your life falls below 30%, you sink into the earth for two seconds where nothing can touch you, and leave a fresh grave. Once a minute.',
    flag: 'grave-shroud',
    mods: {},
    params: { below: 0.3, duration: 2, every: 60 },
    touches: ['vigil-candles', 'grasping-plot'],
    requires: [],
  },
  'pallbearers-tread': {
    id: 'pallbearers-tread',
    slot: 'boots',
    name: "Pallbearer's Tread",
    text: 'You move 12% slower, but nothing can push or pin you.',
    flag: 'pallbearers-tread',
    mods: { moveSpeed: 0.88 },
    params: {},
    touches: [],
    requires: [],
  },
  'restless-boots': {
    id: 'restless-boots',
    slot: 'boots',
    name: 'Restless Boots',
    text: 'Skills come round 20% faster while you move and 25% slower while you stand still.',
    flag: 'restless-boots',
    mods: {},
    params: { moving: 0.8, still: 1.25 },
    touches: [],
    requires: [],
  },
  'bell-ringers-rope': {
    id: 'bell-ringers-rope',
    slot: 'relic',
    name: "Bell-Ringer's Rope",
    text: 'Passing Bell and Funeral March toll a second time, a moment after the first.',
    flag: 'bell-ringers-rope',
    mods: {},
    params: { delay: 0.8 },
    touches: ['passing-bell', 'funeral-march'],
    requires: ['passing-bell', 'funeral-march'],
  },
  'rosary-of-teeth': {
    id: 'rosary-of-teeth',
    slot: 'relic',
    name: 'Rosary of Teeth',
    text: 'Every chain that fires heals you 1 life, up to 5 a second.',
    flag: 'rosary-of-teeth',
    mods: {},
    params: { heal: 1, perSecond: 5 },
    touches: [],
    requires: [],
  },
};

export const GEAR_IDS: readonly GearItemId[] = Object.keys(GEAR) as GearItemId[];

/** Narrowing guard: `GearId` in the contract is a plain string. */
export function isGearId(id: string): id is GearItemId {
  return Object.hasOwn(GEAR, id);
}
