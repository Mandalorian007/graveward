/**
 * The daily night: one seed per calendar date, the same for everyone that day, with no network.
 * The date (a local `YYYY-MM-DD` key; the game reads the clock, the rules never do) is hashed to
 * the night's seed; the starting skill and the special rule are drawn from it.
 */
import { DAILY_RULES } from '../content/daily';
import { DEALT_SKILLS } from '../content/skills';
import { createRandom, hashSeed } from './rng';
import type { NightRuleId, SkillId } from './types';

export interface DailyNight {
  /** `YYYY-MM-DD`. */
  date: string;
  /** The night's seed: a positive 31-bit integer. */
  seed: number;
  /** Everyone starts with this skill today. */
  skill: SkillId;
  rule: NightRuleId;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** The key for a calendar date (month 1..12). */
export function dateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/** True for a well-formed key of a real date. */
export function isDateKey(key: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** The key `days` days after `key` (negative: before). Calendar arithmetic only, no clock. */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return dateKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Today's night, for the date `key`. */
export function dailyFor(key: string): DailyNight {
  const seed = hashSeed(`graveward-daily:${key}`) % 0x7fffffff || 1;
  const rng = createRandom(seed).fork('daily');
  const skill = rng.fork('skill').pick(DEALT_SKILLS);
  const rule = rng.fork('rule').pick(DAILY_RULES);
  return { date: key, seed, skill, rule };
}
