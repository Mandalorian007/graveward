/**
 * The skill-actor table: which renderer draws a `SkillActor`, keyed by `skill` and `part`.
 * Lookup order: exact `skill` + `part`, then `part` alone (so a union reusing 'coffin' or 'ring'
 * draws), then the default glow. Pure: no engine imports.
 */
import type { SkillId } from '../rules/types';

export type ActorDraw =
  | 'spade'
  | 'nail'
  | 'wheel'
  | 'candle'
  | 'bell'
  | 'toll'
  | 'carve'
  | 'coffin'
  | 'bearer'
  | 'slam'
  | 'hand'
  | 'raven'
  | 'chorister'
  | 'default';

/**
 * The parts fx expects from rules-core, by skill, and what each field means for it. The
 * renderer also accepts any of these part names under any skill.
 */
export const EXPECTED_PARTS: Record<SkillId, Record<string, ActorDraw>> = {
  // x,z = pivot (the hero), yaw = swing centre, t = 0..1 through the swing, scale = reach (m).
  'gravediggers-arc': { swing: 'spade' },
  // x,y,z = the nail in flight, yaw = heading, scale = length multiplier.
  'coffin-nails': { nail: 'nail' },
  // x,z = the wheel's contact point, yaw = heading, t = 0..1 out and back, scale = size.
  'hearse-wheel': { wheel: 'wheel' },
  // Candles are GroundEffect 'candle'; an actor 'candle' (e.g. one being set down) also draws.
  'vigil-candles': { candle: 'candle' },
  // 'ring': x,z = centre, t = 0..1 of the spread, scale = final radius. 'bell': x,y,z, t = swing.
  'passing-bell': { ring: 'toll', bell: 'bell' },
  // x,z = the target, t = 0..1 of the carving, scale = the target's size.
  'last-words': { carve: 'carve' },
  // 'coffin': x,y,z, yaw; 'bearer': x,y,z (one of four); 'slam': x,z, t = 0..1 of the impact,
  // scale = radius.
  pallbearers: { coffin: 'coffin', bearer: 'bearer', slam: 'slam' },
  // x,z = one hand, t = 0..1 of its grab, scale = size. The plot itself is GroundEffect 'plot'.
  'grasping-plot': { hand: 'hand' },
  // x,y,z = the bird, yaw = heading, t: < 0.5 circling, >= 0.5 diving.
  'murder-of-ravens': { raven: 'raven', dive: 'raven' },
  // The coffin carries the bell; every slam tolls.
  'funeral-march': {
    coffin: 'coffin',
    bearer: 'bearer',
    bell: 'bell',
    slam: 'slam',
    ring: 'toll',
  },
  // Skeletal choristers who repeat Candle skills: x,y,z, t = 0..1 of a verse.
  'ossuary-choir': { chorister: 'chorister' },
};

const BY_PART = new Map<string, ActorDraw>();
const BY_SKILL = new Map<SkillId, Map<string, ActorDraw>>();
for (const skill of Object.keys(EXPECTED_PARTS) as SkillId[]) {
  const m = new Map<string, ActorDraw>();
  for (const [part, draw] of Object.entries(EXPECTED_PARTS[skill])) {
    m.set(part, draw);
    if (!BY_PART.has(part)) BY_PART.set(part, draw);
  }
  BY_SKILL.set(skill, m);
}

/** The renderer for an actor. Never throws: an unknown part gets the default glow. */
export function actorDraw(skill: SkillId, part: string): ActorDraw {
  return BY_SKILL.get(skill)?.get(part) ?? BY_PART.get(part) ?? 'default';
}
