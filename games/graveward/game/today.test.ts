import { describe, expect, it } from 'vitest';
import { todayKey } from './today';

describe('today', () => {
  it('keys the local calendar date', () => {
    expect(todayKey(new Date(2026, 11, 14, 23, 59))).toBe('2026-12-14');
    expect(todayKey(new Date(2026, 11, 15, 0, 1))).toBe('2026-12-15');
    expect(todayKey(new Date(2027, 0, 5))).toBe('2027-01-05');
  });
});
