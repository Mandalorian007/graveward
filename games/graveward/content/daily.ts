/**
 * The daily night's special rules: one is drawn for each date (rules/daily.ts), the same for
 * everyone that day. Each is a name the setup screen shows, one plain line of what changes, and
 * the numbers the rules read (`rules/run.ts`, `rules/director.ts`, `rules/shrines.ts`).
 */
import type { NightRuleId } from '../rules/types';

/** The numbers a rule changes. Anything left out stays as the plain night has it. */
export interface NightRuleParams {
  /** Multiplier on what a font heals. 0: the fonts stay dry all night. */
  fontHeal?: number;
  /** Multiplier on how fast the common dead walk. */
  deadSpeed?: number;
  /** Reliquaries each Grave Knight leaves. */
  reliquaries?: number;
  /** Multiplier on how many of the dead the night keeps up (and so on the shards). */
  crowd?: number;
  /** Seconds into the night the first Grave Knight rises. */
  firstKnight?: number;
}

export interface NightRule {
  id: NightRuleId;
  /** Sentence case, short: "The fonts are dry". */
  name: string;
  /** Exactly what changes, in one plain line. */
  text: string;
  params: NightRuleParams;
}

export const NIGHT_RULES: Record<NightRuleId, NightRule> = {
  'dry-fonts': {
    id: 'dry-fonts',
    name: 'The fonts are dry',
    text: 'The two fonts will not heal you tonight.',
    params: { fontHeal: 0 },
  },
  'quick-dead': {
    id: 'quick-dead',
    name: 'The dead are quicker',
    text: 'The common dead walk a fifth faster all night.',
    params: { deadSpeed: 1.2 },
  },
  'two-reliquaries': {
    id: 'two-reliquaries',
    name: 'Two reliquaries',
    text: 'Every Grave Knight you kill leaves two reliquaries.',
    params: { reliquaries: 2 },
  },
  crowded: {
    id: 'crowded',
    name: 'A crowded yard',
    text: 'A quarter more of the dead rise, each with its shard.',
    params: { crowd: 1.25 },
  },
  'early-knight': {
    id: 'early-knight',
    name: 'The knight comes early',
    text: 'The first Grave Knight rises at 1:30, not 2:30.',
    params: { firstKnight: 90 },
  },
};

/** The order rules are drawn from (adding one changes which rule later dates draw). */
export const DAILY_RULES: readonly NightRuleId[] = [
  'dry-fonts',
  'quick-dead',
  'two-reliquaries',
  'crowded',
  'early-knight',
];
