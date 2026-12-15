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

/** Copy that reads its numbers from the item's own `params` and `mods`. */
type Words = string | ((p: GearData['params'], m: GearData['mods']) => string);
type GearSource = Omit<GearData, 'text' | 'cost'> & { text: Words; cost?: Words };

/** "35%": a share as a whole percent. */
export const pct = (x: number): string => `${Math.round(x * 100)}%`;
/** "half", "a third", "a quarter", "three quarters", else a percent. */
export function share(x: number): string {
  const near = (v: number) => Math.abs(x - v) < 0.011;
  if (near(0.5)) return 'half';
  if (near(1 / 3)) return 'a third';
  if (near(0.25)) return 'a quarter';
  if (near(0.75)) return 'three quarters';
  return pct(x);
}
const WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];
/** "three" for a small whole number, else the digits. */
export const word = (n: number): string => (Number.isInteger(n) && WORDS[n]) || String(n);
/** "twice", "three times". */
export const times = (n: number): string => (n === 2 ? 'twice' : `${word(n)} times`);
/** "a second", "every 2 seconds" (after "once"). */
const every = (s: number): string => (s === 1 ? 'a second' : `every ${s} seconds`);

const SOURCE: Record<GearItemId, GearSource> = {
  'long-spade': {
    id: 'long-spade',
    slot: 'weapon',
    name: 'The Long Spade',
    text: (p) => `Gravedigger's Arc reaches ${times(p.reach!)} as far.`,
    cost: (p) => `It swings ${pct(p.cooldown! - 1)} slower.`,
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
    text: (p) =>
      `Any blow that leaves a Pinned enemy under ${share(p.under!)} of its life kills it. Elites are spared.`,
    cost: (_, m) => `Your skills come round ${pct(m.cooldown! - 1)} slower.`,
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
    text: (p) =>
      `You see elites ${word(p.warn!)} seconds before they rise, and the first hit from each one misses.`,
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
    text: (p) =>
      `Last Words names an elite first whenever one is near, and every Named enemy drops ${word(p.shards!)} extra shards.`,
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
    cost: (p) => `The Named hit you ${share(p.harder! - 1)} harder.`,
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
    text: (p) =>
      `While you stand in candlelight, your skills come round ${pct(1 - p.lit!)} faster.`,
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
    text: (p, m) =>
      `${pct(m.maxLife! - 1)} more life. Taking a hit lights a Vigil Candle at your feet, at most once ${every(p.every!)}.`,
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
    text: (p) =>
      `When your life falls below ${pct(p.below!)}, you sink into the earth for ${word(p.duration!)} seconds where nothing can touch you, and leave a fresh grave. Once every ${p.every} seconds.`,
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
    text: (p) => `No single blow can take more than ${p.most} of your life.`,
    cost: (_, m) => `You have ${pct(1 - m.maxLife!)} less life.`,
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
    text: (p) => `The dead standing in candlelight hurt you ${share(p.share!)} as much.`,
    cost: (p) => `The dead out of the light hurt you ${share(p.dark! - 1)} more.`,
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
    cost: (_, m) => `You move ${pct(1 - m.moveSpeed!)} slower.`,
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
    text: (p) => `Skills come round ${pct(1 - p.moving!)} faster while you move.`,
    cost: (p) => `Skills come round ${pct(p.still! - 1)} slower while you stand still.`,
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
    text: (p) => `Every ${word(p.metres!)} metres you walk leaves a lit candle behind you.`,
    cost: (_, m) => `Shards must come ${pct(1 - m.pickupRadius!)} nearer before you gather them.`,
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
    text: (p) =>
      `Step on a fresh grave and everything within ${p.within} metres of it is Pinned for ${p.hold} seconds.`,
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
    text: (p) =>
      `Every chain that fires heals you ${p.heal} life, up to ${p.heal! * p.perSecond!} a second.`,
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
    text: (p) =>
      `The first enemy to strike you is Pinned for ${p.seconds} seconds and its blow misses. Ready again after ${p.ready} seconds.`,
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

const say = (w: Words, g: GearSource): string => (typeof w === 'string' ? w : w(g.params, g.mods));

/** Every piece, its copy written from its own numbers so the words cannot drift from the rules. */
export const GEAR = Object.fromEntries(
  Object.entries(SOURCE).map(([id, g]) => [
    id,
    { ...g, text: say(g.text, g), ...(g.cost ? { cost: say(g.cost, g) } : {}) },
  ]),
) as Record<GearItemId, GearData>;

export const GEAR_IDS: readonly GearItemId[] = Object.keys(GEAR) as GearItemId[];

/** Narrowing guard: `GearId` in the contract is a plain string. */
export function isGearId(id: string): id is GearItemId {
  return Object.hasOwn(GEAR, id);
}
