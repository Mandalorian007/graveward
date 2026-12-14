/** The skill registry: one runtime factory per skill id. */
import type { SkillId } from '../types';
import { createArc } from './arc';
import { createBell } from './bell';
import { createCandles } from './candles';
import { createCenser } from './censer';
import { createChoir } from './choir';
import type { SkillRuntime } from './common';
import { createFence } from './fence';
import { createHound } from './hound';
import { createLastWords } from './lastwords';
import { createNails } from './nails';
import { createFuneralMarch, createPallbearers } from './pallbearers';
import { createPlot } from './plot';
import { createRavens } from './ravens';
import { createWheel } from './wheel';

export type { SkillRuntime } from './common';

const FACTORY: Record<SkillId, () => SkillRuntime> = {
  'gravediggers-arc': createArc,
  'coffin-nails': createNails,
  'hearse-wheel': createWheel,
  'vigil-candles': createCandles,
  'passing-bell': createBell,
  'last-words': createLastWords,
  pallbearers: createPallbearers,
  'grasping-plot': createPlot,
  'murder-of-ravens': createRavens,
  'funeral-march': createFuneralMarch,
  'ossuary-choir': createChoir,
  'fence-line': createFence,
  censer: createCenser,
  'restless-hound': createHound,
};

export function createSkill(id: SkillId): SkillRuntime {
  return FACTORY[id]();
}
