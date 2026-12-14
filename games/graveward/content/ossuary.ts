/**
 * The Ossuary: what remembrance buys between nights (docs/design/ossuary.md). Data only.
 * `rules/ossuary.ts` reads it (what you may buy, what the night is sent); `ui/ossuary.ts` shows it.
 *
 * Most niches add a choice (which skill you start with, a keepsake to carry, a reroll). The few
 * that add numbers are small and capped (`UNLOCK_CAPS` in rules/ossuary.ts).
 */
import type { KeepsakeId, School } from '../rules/types';

/** The currency's name, lower case, as it reads mid-sentence. */
export const REMEMBRANCE = 'remembrance';

/** What a night pays. Every number here is shown on the end screen's one line. */
export const EARN = {
  /** One remembrance for each this-many seconds survived, up to dawn. */
  secondsEach: 20,
  /** For each Grave Knight put down. */
  elite: 3,
  /** For the Bell-Eater. */
  boss: 25,
  /** For leaving at dawn or after (a won night). */
  dawn: 15,
  /** For each exit reached past dawn. */
  exit: 20,
} as const;

export type OssuaryTier = 1 | 2 | 3 | 4;

/** How many niches you must hold before each tier opens (index 0 is tier 1). */
export const TIER_NEEDS: readonly [number, number, number, number] = [0, 3, 7, 12];

export const TIER_NAME: Record<OssuaryTier, string> = {
  1: 'The first shelf',
  2: 'The second shelf',
  3: 'The deep shelf',
  4: 'The last shelf',
};

export type OssuaryGrant =
  /** You may choose your starting skill from this school. */
  | { kind: 'start-school'; school: School }
  /** You may start the night carrying this keepsake. */
  | { kind: 'start-keepsake'; id: KeepsakeId }
  | { kind: 'reroll' }
  | { kind: 'banish' }
  /** Extra full life, in points. */
  | { kind: 'life'; points: number }
  /** Extra shard reach, in metres. */
  | { kind: 'reach'; metres: number }
  /** After a lost night, the next one starts with a card in hand. */
  | { kind: 'ember' }
  /** A reliquary waits at dusk. */
  | { kind: 'casket' };

export interface OssuaryEntry {
  id: string;
  tier: OssuaryTier;
  name: string;
  cost: number;
  /** Plain words: what changes in the night. */
  effect: string;
  grant: OssuaryGrant;
  /** Another niche that must be held first (the rank below). */
  needs?: string;
}

export const OSSUARY: readonly OssuaryEntry[] = [
  // ---- the first shelf: the first night or two pays for one of these -------------------------
  {
    id: 'iron-hand',
    tier: 1,
    name: "The Warden's hand",
    cost: 20,
    effect: 'Choose which Iron skill you start the night with.',
    grant: { kind: 'start-school', school: 'iron' },
  },
  {
    id: 'reroll-1',
    tier: 1,
    name: 'A second look',
    cost: 30,
    effect: 'One more reroll each night.',
    grant: { kind: 'reroll' },
  },
  {
    id: 'reach-1',
    tier: 1,
    name: 'Long fingers',
    cost: 30,
    effect: 'Shards come to you from a little further away.',
    grant: { kind: 'reach', metres: 0.25 },
  },
  {
    id: 'ember',
    tier: 1,
    name: 'Ember of the last night',
    cost: 40,
    effect: 'After a night you lose, the next one starts with a card already in your hand.',
    grant: { kind: 'ember' },
  },
  // ---- the second shelf ----------------------------------------------------------------------
  {
    id: 'banish-1',
    tier: 2,
    name: 'A turned stone',
    cost: 50,
    effect: 'One more banish each night.',
    grant: { kind: 'banish' },
  },
  {
    id: 'life-1',
    tier: 2,
    name: 'A thicker coat',
    cost: 45,
    effect: '5 more life.',
    grant: { kind: 'life', points: 5 },
  },
  {
    id: 'keep-whetstone',
    tier: 2,
    name: 'A whetstone in the pocket',
    cost: 70,
    effect: 'You may start the night carrying the Whetstone.',
    grant: { kind: 'start-keepsake', id: 'whetstone' },
  },
  {
    id: 'keep-spare-nails',
    tier: 2,
    name: 'A pouch of nails',
    cost: 70,
    effect: 'You may start the night carrying Spare Nails.',
    grant: { kind: 'start-keepsake', id: 'spare-nails' },
  },
  {
    id: 'keep-tallow',
    tier: 2,
    name: 'A stub of tallow',
    cost: 70,
    effect: 'You may start the night carrying Tallow.',
    grant: { kind: 'start-keepsake', id: 'tallow' },
  },
  {
    id: 'keep-black-ribbon',
    tier: 2,
    name: 'A ribbon at the wrist',
    cost: 70,
    effect: 'You may start the night carrying the Black Ribbon.',
    grant: { kind: 'start-keepsake', id: 'black-ribbon' },
  },
  {
    id: 'reroll-2',
    tier: 2,
    name: 'A third look',
    cost: 80,
    effect: 'One more reroll each night.',
    grant: { kind: 'reroll' },
    needs: 'reroll-1',
  },
  // ---- the deep shelf --------------------------------------------------------------------------
  {
    id: 'candle-hand',
    tier: 3,
    name: "The chandler's hand",
    cost: 110,
    effect: 'You may start the night with a Candle skill instead of an Iron one.',
    grant: { kind: 'start-school', school: 'candle' },
  },
  {
    id: 'bone-hand',
    tier: 3,
    name: "The sexton's hand",
    cost: 110,
    effect: 'You may start the night with a Bone skill instead of an Iron one.',
    grant: { kind: 'start-school', school: 'bone' },
  },
  {
    id: 'life-2',
    tier: 3,
    name: 'A stitched lining',
    cost: 90,
    effect: '5 more life.',
    grant: { kind: 'life', points: 5 },
    needs: 'life-1',
  },
  {
    id: 'reach-2',
    tier: 3,
    name: 'A longer reach',
    cost: 90,
    effect: 'Shards come to you from further away again.',
    grant: { kind: 'reach', metres: 0.25 },
    needs: 'reach-1',
  },
  {
    id: 'banish-2',
    tier: 3,
    name: 'Another turned stone',
    cost: 120,
    effect: 'One more banish each night.',
    grant: { kind: 'banish' },
    needs: 'banish-1',
  },
  // ---- the last shelf --------------------------------------------------------------------------
  {
    id: 'reroll-3',
    tier: 4,
    name: 'A last look',
    cost: 160,
    effect: 'One more reroll each night.',
    grant: { kind: 'reroll' },
    needs: 'reroll-2',
  },
  {
    id: 'life-3',
    tier: 4,
    name: 'Old scars',
    cost: 150,
    effect: '5 more life.',
    grant: { kind: 'life', points: 5 },
    needs: 'life-2',
  },
  {
    id: 'casket',
    tier: 4,
    name: 'A casket at the gate',
    cost: 260,
    effect: 'A reliquary is waiting for you at dusk, every night.',
    grant: { kind: 'casket' },
  },
];
