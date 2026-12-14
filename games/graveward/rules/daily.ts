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

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y: number, m: number) =>
  m === 2 ? (leap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;

/** Days since 1970-01-01 for a civil date (proleptic Gregorian; no clock involved). */
function toDays(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The civil date for days since 1970-01-01. */
function fromDays(z0: number): [number, number, number] {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

/** True for a well-formed key of a real date. */
export function isDateKey(key: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= monthDays(y, mo);
}

/** The key `days` days after `key` (negative: before). Calendar arithmetic only, no clock. */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return dateKey(...fromDays(toDays(y, m, d) + Math.round(days)));
}

/** Today's night, for the date `key`. */
export function dailyFor(key: string): DailyNight {
  const seed = hashSeed(`graveward-daily:${key}`) % 0x7fffffff || 1;
  const rng = createRandom(seed).fork('daily');
  const skill = rng.fork('skill').pick(DEALT_SKILLS);
  const rule = rng.fork('rule').pick(DAILY_RULES);
  return { date: key, seed, skill, rule };
}
