/**
 * Gear: five slots, twenty items, four per slot (pitch "Gear"). Elites drop a reliquary of two.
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
  | 'sextons-flail'
  | 'headsmans-axe'
  | 'veiled-helm'
  | 'epitaph-mask'
  | 'deathwatch-helm'
  | 'crown-of-tapers'
  | 'mourning-plate'
  | 'grave-shroud'
  | 'coffin-lid-plate'
  | 'tallow-mail'
  | 'pallbearers-tread'
  | 'restless-boots'
  | 'lamplighters-boots'
  | 'sextons-boots'
  | 'bell-ringers-rope'
  | 'rosary-of-teeth'
  | 'warding-nail'
  | 'sextons-ledger';

export interface GearData {
  id: GearItemId;
  slot: GearSlot;
  name: string;
  /** One or two plain sentences: exactly what it does for you. */
  text: string;
  /**
   * What wearing it takes from you, one plain sentence (the casket's "You give up" line). Absent
   * only where the piece's price is in its terms (a skill it needs, a wait before it is ready).
   */
  cost?: string;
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
  /**
   * Worn gear that stands in for `requires`: the item also works when you wear one of these
   * (another piece that makes the state it uses). Absent means only the skills count.
   */
  orGear?: GearItemId[];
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
    text: "Gravedigger's Arc reaches twice as far.",
    cost: 'It swings 35% slower.',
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
  'sextons-flail': {
    id: 'sextons-flail',
    slot: 'weapon',
    name: "Sexton's Flail",
    text: 'Hearse Wheel pins what it rolls over on the way out, and breaks them on the way back.',
    flag: 'sextons-flail',
    mods: {},
    params: { pin: 2.5 },
    touches: ['hearse-wheel'],
    requires: ['hearse-wheel'],
  },
  'headsmans-axe': {
    id: 'headsmans-axe',
    slot: 'weapon',
    name: "Headsman's Axe",
    text: 'Any blow that leaves a Pinned enemy under a third of its life kills it. Elites are spared.',
    cost: 'Your skills come round 10% slower.',
    flag: 'headsmans-axe',
    mods: { cooldown: 1.1 },
    params: { under: 0.34 },
    touches: ['coffin-nails', 'grasping-plot'],
    requires: ['coffin-nails', 'grasping-plot'],
    orGear: ['warding-nail', 'sextons-boots'],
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
  'deathwatch-helm': {
    id: 'deathwatch-helm',
    slot: 'helm',
    name: 'Deathwatch Helm',
    text: 'Whatever hurts you is Named until it dies. The Named take more damage from everything.',
    cost: 'The Named hit you a quarter harder.',
    flag: 'deathwatch-helm',
    mods: {},
    params: { harder: 1.25 },
    touches: ['last-words', 'passing-bell', 'murder-of-ravens'],
    requires: [],
  },
  'crown-of-tapers': {
    id: 'crown-of-tapers',
    slot: 'helm',
    name: 'Crown of Tapers',
    text: 'While you stand in candlelight, your skills come round 25% faster.',
    flag: 'crown-of-tapers',
    mods: {},
    params: { lit: 0.75 },
    touches: ['vigil-candles'],
    requires: ['vigil-candles'],
    orGear: ['lamplighters-boots', 'mourning-plate', 'sextons-ledger'],
  },
  'mourning-plate': {
    id: 'mourning-plate',
    slot: 'armor',
    name: 'Mourning Plate',
    text: '30% more life. Taking a hit lights a Vigil Candle at your feet, at most once a second.',
    flag: 'mourning-plate',
    mods: { maxLife: 1.3 },
    params: { every: 1 },
    touches: ['vigil-candles', 'passing-bell', 'pallbearers'],
    requires: [],
  },
  'grave-shroud': {
    id: 'grave-shroud',
    slot: 'armor',
    name: 'Grave Shroud',
    text: 'When your life falls below 30%, you sink into the earth for two seconds where nothing can touch you, and leave a fresh grave. Once every 40 seconds.',
    flag: 'grave-shroud',
    mods: {},
    params: { below: 0.3, duration: 2, every: 40 },
    touches: ['vigil-candles', 'grasping-plot'],
    requires: [],
  },
  'coffin-lid-plate': {
    id: 'coffin-lid-plate',
    slot: 'armor',
    name: 'Coffin-Lid Plate',
    text: 'No single blow can take more than 10 of your life.',
    cost: 'You have 15% less life.',
    flag: 'coffin-lid-plate',
    mods: { maxLife: 0.85 },
    params: { most: 10 },
    touches: [],
    requires: [],
  },
  'tallow-mail': {
    id: 'tallow-mail',
    slot: 'armor',
    name: 'Tallow Mail',
    text: 'The dead standing in candlelight hurt you half as much.',
    cost: 'The dead out of the light hurt you a quarter more.',
    flag: 'tallow-mail',
    mods: {},
    params: { share: 0.5, dark: 1.25 },
    touches: ['vigil-candles'],
    requires: ['vigil-candles'],
    orGear: ['lamplighters-boots', 'sextons-ledger'],
  },
  'pallbearers-tread': {
    id: 'pallbearers-tread',
    slot: 'boots',
    name: "Pallbearer's Tread",
    text: 'Nothing can push you.',
    cost: 'You move 12% slower.',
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
    text: 'Skills come round 15% faster while you move.',
    cost: 'Skills come round 25% slower while you stand still.',
    flag: 'restless-boots',
    mods: {},
    params: { moving: 0.85, still: 1.25 },
    touches: [],
    requires: [],
  },
  'lamplighters-boots': {
    id: 'lamplighters-boots',
    slot: 'boots',
    name: "Lamplighter's Boots",
    text: 'Every ten metres you walk leaves a lit candle behind you.',
    cost: 'Shards must come 40% nearer before you gather them.',
    flag: 'lamplighters-boots',
    mods: { pickupRadius: 0.6 },
    params: { metres: 10 },
    touches: ['vigil-candles', 'passing-bell', 'pallbearers'],
    requires: [],
  },
  'sextons-boots': {
    id: 'sextons-boots',
    slot: 'boots',
    name: "Sexton's Boots",
    text: 'Step on a fresh grave and everything within 3 metres of it is Pinned for 2 seconds.',
    flag: 'sextons-boots',
    mods: {},
    params: { within: 3, hold: 2 },
    touches: ['gravediggers-arc', 'hearse-wheel', 'pallbearers', 'murder-of-ravens'],
    requires: ['gravediggers-arc'],
    orGear: ['grave-shroud', 'sextons-ledger'],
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
    text: 'Every chain that fires heals you 2 life, up to 20 a second.',
    flag: 'rosary-of-teeth',
    mods: {},
    params: { heal: 2, perSecond: 10 },
    touches: [
      'grasping-plot',
      'hearse-wheel',
      'murder-of-ravens',
      'pallbearers',
      'passing-bell',
      'vigil-candles',
    ],
    requires: [],
  },
  'warding-nail': {
    id: 'warding-nail',
    slot: 'relic',
    name: 'Warding Nail',
    text: 'The first enemy to strike you is Pinned for 3.5 seconds and its blow misses. Ready again after 8 seconds.',
    flag: 'warding-nail',
    mods: {},
    params: { seconds: 3.5, ready: 8 },
    touches: ['hearse-wheel', 'pallbearers', 'murder-of-ravens'],
    requires: [],
  },
  'sextons-ledger': {
    id: 'sextons-ledger',
    slot: 'relic',
    name: "Sexton's Ledger",
    text: 'Where a Named enemy dies it leaves a fresh grave and a lit candle.',
    cost: 'The Named drop no shard of their own.',
    flag: 'sextons-ledger',
    mods: {},
    params: {},
    touches: ['last-words', 'vigil-candles', 'grasping-plot', 'passing-bell'],
    requires: ['last-words'],
    orGear: ['deathwatch-helm'],
  },
};

export const GEAR_IDS: readonly GearItemId[] = Object.keys(GEAR) as GearItemId[];

/** Narrowing guard: `GearId` in the contract is a plain string. */
export function isGearId(id: string): id is GearItemId {
  return Object.hasOwn(GEAR, id);
}
