/**
 * The skill-actor table: which renderer draws a `SkillActor`, keyed by `skill` and `part`. These
 * are the strings the rules really emit (rules/skills/*.ts); nothing else is accepted. An unknown
 * pair draws the default glow, so a new part shows up on screen as a plain star until fx learns it.
 * Pure: no engine imports.
 */
import type { SkillId } from '../rules/types';

export type ActorDraw =
  | 'spade'
  | 'nail'
  | 'wheel'
  | 'bell'
  | 'toll'
  | 'carve'
  | 'coffin'
  | 'bearer'
  | 'slam'
  | 'raven'
  | 'chorister'
  | 'fence'
  | 'censer'
  | 'smoke'
  | 'hound'
  | 'pit'
  | 'swarm'
  | 'default';

/**
 * Every part the rules emit, by skill, and what each field means.
 */
export const EXPECTED_PARTS: Record<SkillId, Record<string, ActorDraw>> = {
  // x,z = the hero, y = 1, yaw = swing centre, t = 0..1 over 0.22 s (the blow itself lands at
  // t = 0 on the whole sector), scale = reach / 3.2 m. 'swing' is 60 degrees each side,
  // 'swing-half' 90 (rank 3+). Graves and trenches are GroundEffects.
  'gravediggers-arc': { swing: 'spade', 'swing-half': 'spade' },
  // x,y,z in flight (y = 1), yaw = heading, t = distance / range.
  'coffin-nails': { nail: 'nail' },
  // x,z = the hub over the ground, y = the wheel's radius (m), yaw = heading, t = 0..0.5 out and
  // 0.5..1 back, scale = 1 or the rank-5 size. 'wheel-leap': the wheel jumping to a pinned enemy.
  'hearse-wheel': { wheel: 'wheel', 'wheel-leap': 'wheel' },
  // No actors: candles and fire walls are GroundEffects ('candle', 'fire-wall').
  'vigil-candles': {},
  // 'bell': over the hero (y = 3), t = 0..1 over 0.6 s. 'ring' (the toll) and 'echo' (a toll from
  // a Named enemy): x,z = centre, t = radius / max radius, scale = the current radius (m).
  'passing-bell': { bell: 'bell', ring: 'toll', echo: 'toll' },
  // x,z = the target, y = the epitaph's height (2.2 m, 3.6 over an elite), t = 0..1 of the carving.
  'last-words': { epitaph: 'carve' },
  // 'coffin': x,y,z (y rises with the lift), yaw, t = lift 0..1, scale 1. 'bearer': one of four
  // round it, y = 0. 'slam': x,z, t = 0..1 over 0.3 s, scale = the slam's radius (m).
  pallbearers: { coffin: 'coffin', bearer: 'bearer', slam: 'slam' },
  // No actors: the plot is GroundEffect 'plot'.
  'grasping-plot': {},
  // x,y,z = the bird, yaw = heading, t: 0 circling, 0.5 diving, 1 flying back.
  'murder-of-ravens': { raven: 'raven' },
  // The pallbearers' parts (coffin scale 1.15), and every slam tolls ('ring', 'echo').
  'funeral-march': {
    coffin: 'coffin',
    bearer: 'bearer',
    slam: 'slam',
    ring: 'toll',
    echo: 'toll',
  },
  // 'chorister': x,z, y = 0, yaw toward the hero, t = 0..1 of a verse; its verse is a 'ring'.
  'ossuary-choir': { chorister: 'chorister', ring: 'toll' },
  // 'row': one standing row of pickets. x,z = its middle, y = how many pickets, yaw = the way the
  // row runs, t = 0..1 of its standing time, scale = half its length (m).
  'fence-line': { row: 'fence' },
  // 'censer': x,y,z = the bowl, yaw = the way it flies, t = 0..1 round the circle, scale = the
  // chain's length (m). 'smoke' / 'smoke-lit' (burning in candlelight): x,z, t = 0..1 of its
  // life, scale = its radius (m).
  censer: { censer: 'censer', smoke: 'smoke', 'smoke-lit': 'smoke' },
  // 'hound': x,z, yaw = heading, scale = 0..1 as it claws out or crumbles, t: 0 at heel,
  // 0.2 trotting, 0.4 running prey down, 0.6 dragging, 0.8 clawing out, 1 crumbling.
  'restless-hound': { hound: 'hound' },
  // The union of Last Words and the ravens: 'raven' as the flock draws it (6 or more), 'epitaph'
  // as Last Words draws its carve when the verdict names the next.
  'carrion-verdict': { raven: 'raven', epitaph: 'carve' },
  // The union of Coffin Nails and Hearse Wheel: 'wheel' as Hearse Wheel (scale 1.25), 'nail' as
  // Coffin Nails (flung sideways, t = distance / 6 m).
  'breaking-wheel': { wheel: 'wheel', nail: 'nail' },
  // x,z = the pit's mouth, y = 0.02, t = 0..1 over its life (the rim before 0.27, open after),
  // scale = its radius (m).
  'unmarked-grave': { pit: 'pit' },
  // x,y,z = the swarm, yaw = heading, t = the clock's phase (0 at a bite), scale = how weak the
  // hunted elite is (0 fresh .. 1 nearly dead; 0 when it is not on an elite).
  deathwatch: { swarm: 'swarm' },
};

const BY_SKILL = new Map<SkillId, Map<string, ActorDraw>>();
for (const skill of Object.keys(EXPECTED_PARTS) as SkillId[]) {
  BY_SKILL.set(skill, new Map(Object.entries(EXPECTED_PARTS[skill])));
}

/** The renderer for an actor. Never throws: an unknown pair gets the default glow. */
export function actorDraw(skill: SkillId, part: string): ActorDraw {
  return BY_SKILL.get(skill)?.get(part) ?? 'default';
}
