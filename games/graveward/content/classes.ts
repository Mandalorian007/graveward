/**
 * The classes: who walks the night. A class sets the starting skill (one of `starters`, picked
 * by the night's seed), the body's life and pace, and one passive. Data only.
 *
 * The Warden's numbers are the ones every night had before there was a second class; his night
 * must not change (rules/class.test.ts holds a trace of it).
 */
import type { ClassId, School, SkillId } from '../rules/types';
import { SKILLS } from './skills';

export interface ClassData {
  id: ClassId;
  name: string;
  /** The school the class starts in. */
  school: School;
  /** One line: how the class plays. */
  feel: string;
  /** The passive, by name and in a sentence that is true of the rules. */
  passive: { name: string; text: string };
  /** The night starts with one of these, picked by the seed. */
  starters: readonly SkillId[];
  /** Full life before the build's share. */
  life: number;
  /** Metres per second before the build's share. */
  speed: number;
  /**
   * The lantern: the dead within `reach` metres walk `slow` (0..1) slower, and candlelight the
   * hero stands in mends `mend` life per second. Null for a class that carries none.
   */
  lantern: { reach: number; slow: number; mend: number } | null;
  /**
   * The Gravekeeper: of the dead that fall within `reach` metres, every `every`th leaves a fresh
   * grave where it fell, and a fresh grave the hero stands on mends `mend` life per second. Null
   * for a class that keeps no graves.
   */
  gravekeeper: { reach: number; every: number; mend: number } | null;
}

/** Candle skills that stand on their own from the first second, in the order they are picked. */
const CANDLE_STARTERS: readonly string[] = ['vigil-candles', 'passing-bell', 'censer'];

/** Bone skills that stand on their own from the first second, in the order they are picked. */
const BONE_STARTERS: readonly string[] = [
  'pallbearers',
  'murder-of-ravens',
  'grasping-plot',
  'restless-hound',
];

/** Only what the skill table holds: a starter joins when its skill is in the game. */
const inGame = (ids: readonly string[], school: School): SkillId[] =>
  ids.filter((id): id is SkillId => id in SKILLS && SKILLS[id as SkillId].school === school);

export const CLASSES: Record<ClassId, ClassData> = {
  warden: {
    id: 'warden',
    name: 'The Warden',
    school: 'iron',
    feel: 'Stands in the thick of the dead and cuts a way out.',
    passive: {
      name: 'Guard',
      text: 'Iron skills grant Guard: the more of the dead stand close, the less each hit hurts.',
    },
    starters: ['gravediggers-arc', 'coffin-nails', 'hearse-wheel'],
    life: 100,
    speed: 5,
    lantern: null,
    gravekeeper: null,
  },
  lamplighter: {
    id: 'lamplighter',
    name: 'The Lamplighter',
    school: 'candle',
    feel: 'Frail and quick. Lays light on the ground and leads the dead through it.',
    passive: {
      name: 'Lantern',
      text: 'The dead inside your lantern light walk a little slower. Candlelight you stand in mends you.',
    },
    starters: inGame(CANDLE_STARTERS, 'candle'),
    life: 80,
    speed: 5.4,
    lantern: { reach: 3.4, slow: 0.25, mend: 1.5 },
    gravekeeper: null,
  },
  ossuarist: {
    id: 'ossuarist',
    name: 'The Ossuarist',
    school: 'bone',
    feel: 'Slow and hard to kill. Buries the dead around him and fights from their graves.',
    passive: {
      name: 'Gravekeeper',
      text: 'Every third of the dead to fall inside your ring leaves a fresh grave. A grave you stand on mends you.',
    },
    starters: inGame(BONE_STARTERS, 'bone'),
    life: 105,
    speed: 4.8,
    lantern: null,
    gravekeeper: { reach: 3.2, every: 3, mend: 4 },
  },
};

export const CLASS_ORDER: readonly ClassId[] = ['warden', 'lamplighter', 'ossuarist'];

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && Object.hasOwn(CLASSES, v);
}
