/**
 * Each skill's look in one line (w14): its silhouette, how it moves and what it is made of. Shape
 * and motion carry who cast what; the tint only backs them up. A tint is a material of the yard
 * (palette.ts `TINT_HEX`), or a state the skill really leaves or uses. Shrines and their gifts
 * have one family look of their own (`SHRINE_SIGNATURE`) that no skill shares. drawActor reads
 * the tints from here, so the table is what is drawn (`signature.test.ts`).
 */
import type { SkillId, StateId } from '../rules/types';
import { NEUTRAL, STATE_RGB, TINT, type TintId } from './palette';

export type SigShape =
  | 'arc'
  | 'spike'
  | 'wheel'
  | 'spiked-wheel'
  | 'flame'
  | 'ripple'
  | 'epitaph'
  | 'coffin'
  | 'procession'
  | 'hands'
  | 'flock'
  | 'verdict'
  | 'pickets'
  | 'thurible'
  | 'hound'
  | 'choir'
  | 'pit'
  | 'swarm'
  | 'sigil-column';

export type SigMotion =
  | 'sweep'
  | 'travel'
  | 'roll'
  | 'flicker'
  | 'toll'
  | 'carve'
  | 'slam'
  | 'march'
  | 'grasp'
  | 'dive'
  | 'rise'
  | 'orbit'
  | 'run'
  | 'chant'
  | 'sink'
  | 'crawl'
  | 'pulse';

export type SigTint = TintId | StateId | 'yard';

export interface Signature {
  shape: SigShape;
  motion: SigMotion;
  tint: SigTint;
}

export const SIGNATURE: Record<SkillId, Signature> = {
  // An earth-coloured arc swept round the hero by the spade.
  'gravediggers-arc': { shape: 'arc', motion: 'sweep', tint: 'bone' },
  // Rust-iron spikes in flight, a short soot streak behind: no glowing trail.
  'coffin-nails': { shape: 'spike', motion: 'travel', tint: 'rust' },
  // A hoop of warm corpse-fire rolling out and back.
  'hearse-wheel': { shape: 'wheel', motion: 'roll', tint: 'corpse' },
  // Candles: the flame is Candlelight, which they leave.
  'vigil-candles': { shape: 'flame', motion: 'flicker', tint: 'candlelight' },
  // A bronze bell, and its toll: a double ripple, the bell's mouth and its echo, going out.
  'passing-bell': { shape: 'ripple', motion: 'toll', tint: 'bronze' },
  // Three crimson strokes and the epitaph: Named, which it leaves.
  'last-words': { shape: 'epitaph', motion: 'carve', tint: 'named' },
  // A coffin borne by four ash shades, slammed down in a ring of grave dust.
  pallbearers: { shape: 'coffin', motion: 'slam', tint: 'ash' },
  // Bony hands through broken earth, rimmed in Pinned, which they leave.
  'grasping-plot': { shape: 'hands', motion: 'grasp', tint: 'pinned' },
  // Soot-black birds circling and diving.
  'murder-of-ravens': { shape: 'flock', motion: 'dive', tint: 'soot' },
  // A row of wrought-iron pickets rising out of the ground.
  'fence-line': { shape: 'pickets', motion: 'rise', tint: 'iron' },
  // A thurible swung round on its chain, leaving smoke.
  censer: { shape: 'thurible', motion: 'orbit', tint: 'smoke' },
  // A bone hound running the dead down, in ash.
  'restless-hound': { shape: 'hound', motion: 'run', tint: 'ash' },
  // The coffin carried on, every step tolling in bronze.
  'funeral-march': { shape: 'procession', motion: 'march', tint: 'bronze' },
  // Hooded shades singing: a tallow thread from each mouth, a dotted verse going out.
  'ossuary-choir': { shape: 'choir', motion: 'chant', tint: 'tallow' },
  // The flock and the epitaph: it leaves Named.
  'carrion-verdict': { shape: 'verdict', motion: 'dive', tint: 'named' },
  // Bare iron wheel with rust points, flinging nails.
  'breaking-wheel': { shape: 'spiked-wheel', motion: 'roll', tint: 'rust' },
  // A pit of turned earth that opens and swallows.
  'unmarked-grave': { shape: 'pit', motion: 'sink', tint: 'earth' },
  // Soot-black beetles crawling on their quarry, ticking in old bone.
  deathwatch: { shape: 'swarm', motion: 'crawl', tint: 'bone' },
};

/** Every shrine, what it throws and its gift on the hero: the yard sigil and a column, in cyan. */
export const SHRINE_SIGNATURE: Signature = { shape: 'sigil-column', motion: 'pulse', tint: 'yard' };

/** A tint's linear colour. */
export function tintRgb(t: SigTint) {
  if (t === 'yard') return NEUTRAL.yard;
  if (t in STATE_RGB) return STATE_RGB[t as StateId];
  return TINT[t as TintId];
}

/** Linear colour per skill, looked up once. */
const BY_SKILL = new Map<SkillId, ReturnType<typeof tintRgb>>(
  (Object.keys(SIGNATURE) as SkillId[]).map((k) => [k, tintRgb(SIGNATURE[k].tint)]),
);

/** The skill's own material colour (linear). */
export function skillTint(skill: SkillId) {
  return BY_SKILL.get(skill) ?? TINT.bone;
}
