/**
 * Keepsakes: four passive slots, three ranks each (pitch "Keepsakes"). Each lifts every skill
 * with a matching trait and is the key to one Awakened Oath. The numbers here are the rules:
 * `computeModifiers` (rules/build) folds them into `Modifiers`.
 */
import type { KeepsakeId, SkillId, Trait } from '../rules/types';

export interface KeepsakeRankEffect {
  /** Damage multiplier per trait at this rank (absolute, not stacked on the rank below). */
  damage?: Partial<Record<Trait, number>>;
  extraProjectiles?: number;
  groundDuration?: number;
  extraSummons?: number;
}

export interface KeepsakeData {
  id: KeepsakeId;
  name: string;
  /** One line, the pitch's description. */
  blurb: string;
  /** The traits it lifts (the gold "this matches" line on its card). */
  traits: Trait[];
  /** Skills it lifts without a matching trait (the gold line names them too). */
  also: SkillId[];
  /** Copy for ranks 1..3 (index 0 is rank 1). */
  ranks: [string, string, string];
  /** Effect at ranks 1..3 (index 0 is rank 1). */
  effects: [KeepsakeRankEffect, KeepsakeRankEffect, KeepsakeRankEffect];
}

export const KEEPSAKE_MAX_RANK = 3;
export const KEEPSAKE_SLOTS = 4;

export const KEEPSAKES: Record<KeepsakeId, KeepsakeData> = {
  whetstone: {
    id: 'whetstone',
    name: 'Whetstone',
    blurb: 'Blades and swings hit harder.',
    traits: ['swing', 'mark'],
    also: [],
    ranks: [
      'Swings deal 25% more damage. Skills that mark an enemy deal 15% more.',
      'Swings deal 50% more damage. Skills that mark an enemy deal 30% more.',
      'Swings deal 75% more damage. Skills that mark an enemy deal 45% more.',
    ],
    effects: [
      { damage: { swing: 1.25, mark: 1.15 } },
      { damage: { swing: 1.5, mark: 1.3 } },
      { damage: { swing: 1.75, mark: 1.45 } },
    ],
  },
  'spare-nails': {
    id: 'spare-nails',
    name: 'Spare Nails',
    blurb: 'One more projectile on everything thrown.',
    traits: ['thrown'],
    also: [],
    ranks: [
      'One more projectile on everything thrown.',
      'Two more projectiles on everything thrown.',
      'Three more projectiles on everything thrown.',
    ],
    effects: [{ extraProjectiles: 1 }, { extraProjectiles: 2 }, { extraProjectiles: 3 }],
  },
  tallow: {
    id: 'tallow',
    name: 'Tallow',
    blurb: 'Anything left on the ground lasts longer: fresh graves, candles and plots.',
    traits: ['ground'],
    // The Arc is a swing, but the fresh graves it leaves lie on the ground.
    also: ['gravediggers-arc'],
    ranks: [
      'Anything left on the ground lasts 25% longer.',
      'Anything left on the ground lasts 50% longer.',
      'Anything left on the ground lasts 75% longer.',
    ],
    effects: [{ groundDuration: 1.25 }, { groundDuration: 1.5 }, { groundDuration: 1.75 }],
  },
  'black-ribbon': {
    id: 'black-ribbon',
    name: 'Black Ribbon',
    blurb: 'One more spirit or beast per summon.',
    traits: ['summon'],
    also: [],
    ranks: [
      'One more spirit or beast per summon.',
      'Two more spirits or beasts per summon.',
      'Three more spirits or beasts per summon.',
    ],
    effects: [{ extraSummons: 1 }, { extraSummons: 2 }, { extraSummons: 3 }],
  },
};

/** The four keepsakes that can be dealt, in a stable order. */
export const DEALT_KEEPSAKES: readonly KeepsakeId[] = [
  'whetstone',
  'spare-nails',
  'tallow',
  'black-ribbon',
];
