/**
 * The local calendar date, for the daily night. The game reads the clock here; the rules only
 * ever see the `YYYY-MM-DD` key (rules/daily.ts).
 */
import { dateKey } from '../rules/daily';

/** Today's key in the player's own time zone: the daily night turns over at local midnight. */
export function todayKey(now: Date = new Date()): string {
  return dateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** "Monday, 14 December": the date as the setup screen says it. */
export function dateText(now: Date = new Date()): string {
  try {
    return now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  } catch {
    return todayKey(now);
  }
}
