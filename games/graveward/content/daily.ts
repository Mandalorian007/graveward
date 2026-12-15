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

/**
 * When the first Grave Knight rises on a plain night, in seconds: the rule text says what it
 * changes from. Held equal to the director's own number by ui/codex-coverage.test.ts.
 */
export const PLAIN_FIRST_KNIGHT = 150;

/** "a fifth", "a quarter", "a third", "half", else a whole percent. */
function share(x: number): string {
  const near = (v: number) => Math.abs(x - v) < 0.011;
  if (near(0.2)) return 'a fifth';
  if (near(0.25)) return 'a quarter';
  if (near(1 / 3)) return 'a third';
  if (near(0.5)) return 'half';
  return `${Math.round(x * 100)}%`;
}
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
/** "two" for a small whole number, else the digits. */
const word = (n: number): string => (Number.isInteger(n) && WORDS[n]) || String(n);
/** "1:30" for 90 seconds. */
function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const r = s % 60;
  return `${Math.floor(s / 60)}:${r < 10 ? '0' : ''}${r}`;
}
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A rule whose line is written from its own params, so the words and the numbers agree. */
type RuleSource = Omit<NightRule, 'text'> & { text: (p: NightRuleParams) => string };

const SOURCE: Record<NightRuleId, RuleSource> = {
  'dry-fonts': {
    id: 'dry-fonts',
    name: 'The fonts are dry',
    text: (p) =>
      p.fontHeal === 0
        ? 'The fonts will not heal you tonight.'
        : `The fonts heal ${share(1 - (p.fontHeal ?? 1))} less tonight.`,
    params: { fontHeal: 0 },
  },
  'quick-dead': {
    id: 'quick-dead',
    name: 'The dead are quicker',
    text: (p) => `The common dead walk ${share((p.deadSpeed ?? 1) - 1)} faster all night.`,
    params: { deadSpeed: 1.2 },
  },
  'two-reliquaries': {
    id: 'two-reliquaries',
    name: 'Two reliquaries',
    text: (p) => `Every Grave Knight you kill leaves ${word(p.reliquaries ?? 1)} reliquaries.`,
    params: { reliquaries: 2 },
  },
  crowded: {
    id: 'crowded',
    name: 'A crowded yard',
    text: (p) => `${upper(share((p.crowd ?? 1) - 1))} more of the dead rise, each with its shard.`,
    params: { crowd: 1.25 },
  },
  'early-knight': {
    id: 'early-knight',
    name: 'The knight comes early',
    text: (p) =>
      `The first Grave Knight rises at ${clock(p.firstKnight ?? PLAIN_FIRST_KNIGHT)}, not ${clock(PLAIN_FIRST_KNIGHT)}.`,
    params: { firstKnight: 90 },
  },
};

export const NIGHT_RULES = Object.fromEntries(
  Object.entries(SOURCE).map(([id, r]) => [id, { ...r, text: r.text(r.params) }]),
) as Record<NightRuleId, NightRule>;

/** The order rules are drawn from (adding one changes which rule later dates draw). */
export const DAILY_RULES: readonly NightRuleId[] = [
  'dry-fonts',
  'quick-dead',
  'two-reliquaries',
  'crowded',
  'early-knight',
];
