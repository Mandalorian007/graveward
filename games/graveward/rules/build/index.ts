/**
 * C13: the build rules (cards, ranks, oaths, keepsakes, gear, rites, unions, vows, modifiers).
 * Owned by the rules-build lane. rules-core's `createRun` calls these and nothing else from here.
 *
 * The contract functions keep their M0 signatures. Extra exports (reroll, banish, salvage,
 * rites, the allocation-free modifiers fold, helpers) sit beside them.
 * docs/design/build-design.md has every number and flag.
 */
import { CLASSES } from '../../content/classes';
import type { Random } from '../rng';
import type { BuildState, ClassId, SkillId } from '../types';
import { START_BANISHES, START_REROLLS } from './deal';

export {
  advances,
  applyCard,
  banishCard,
  canBanish,
  candidates,
  canReroll,
  cardFamily,
  dealCards,
  fillHand,
  HAND_SIZE,
  keepsakeChainsWith,
  rerollCards,
  SKILL_SLOTS,
  START_BANISHES,
  START_REROLLS,
  skillChainsWith,
  skillSlotsUsed,
  towardUnion,
  towardVow,
  unionAim,
  VOW_SKILL,
  vowSkill,
  WEIGHT,
} from './deal';
export {
  BASE_PICKUP_RADIUS,
  computeModifiers,
  computeModifiersInto,
  emptyModifiers,
  endlessMultiplier,
  hasFlag,
} from './modifiers';
export {
  applyGear,
  applyRite,
  applyUnion,
  availableUnion,
  DEATHWATCH_NEAR,
  DEATHWATCH_SECONDS,
  dealRites,
  earnVow,
  gearMatches,
  gearUsable,
  heldVow,
  mergedAway,
  openVows,
  RELIC_WEIGHT,
  rollReliquary,
  SALVAGE_REROLLS,
  UNMARKED_SEALS,
  unionReady,
  VOW_BONE_SKILLS,
  vowEarned,
  vowReady,
} from './reliquary';

/** The Warden starts with one random Iron skill (content/classes.ts holds each class's list). */
export const IRON_STARTERS: readonly SkillId[] = CLASSES.warden.starters;

/** C13: a fresh build for the night: one starting skill, no gear, two rerolls, one banish. */
export function createBuild(classId: ClassId, rng: Random): BuildState {
  const start = rng.pick(CLASSES[classId].starters);
  return {
    classId,
    skills: [{ id: start, rank: 1, oath: null, endless: 0 }],
    keepsakes: [],
    gear: {},
    rites: [],
    rerolls: START_REROLLS,
    banishes: START_BANISHES,
    banished: [],
  };
}
