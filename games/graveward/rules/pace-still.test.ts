/**
 * Two players who do not look: one walking a fixed loop, one standing still (pace-night.ts). The
 * first lives a while, the second dies early. Its own file, so it runs beside pace.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { median, pace } from './pace-night';
import type { Run, RunInput } from './types';

describe('a warden who does not look', () => {
  it('lets a blind keyboard player, walking a fixed loop of short legs, live past 4:00', () => {
    // Eight headings, 1.1 s each, round one way then the other: no looking at the screen.
    // Measured: the median of eight lives 5:04 to 5:47 on every set of eight from 1 to 48.
    const loop = (run: Run, out: RunInput) => {
      const leg = Math.floor(run.hud().time / 1.1);
      const block = Math.floor(leg / 13);
      const dir = block % 2 ? -1 : 1;
      const hd = ((((leg % 13) * dir + block * 5) % 8) + 8) % 8;
      const a = (hd * Math.PI) / 4;
      out.moveX = Math.cos(a);
      out.moveZ = Math.sin(a);
      return out;
    };
    const ends = Array.from({ length: 8 }, (_, k) => pace(k + 1, loop).end);
    expect(median(ends)).toBeGreaterThan(240);
  }, 900_000);

  it('kills a warden who stands still: none before 0:30, most inside 2:00', () => {
    // Measured over 48 seeds: 36 dead by 2:00, most between 1:05 and 1:20; the other twelve last
    // to between 2:14 and 6:01, where a wraith is slow to find them (21 and 15 dead by 2:00 of 24 on
    // seeds 1-24 and 25-48). "Every seed" was true of seeds 1 to 8 and no further, so it was luck.
    const stand = (_: Run, out: RunInput) => {
      out.moveX = 0;
      out.moveZ = 0;
      return out;
    };
    const ends = Array.from({ length: 24 }, (_, k) => pace(k + 1, stand, { until: 130 }).end);
    for (const e of ends) expect(e).toBeGreaterThan(30);
    expect(median(ends)).toBeLessThan(90);
    // 75% measured; two standard errors under it on 24 seeds is 57%.
    expect(ends.filter((e) => e < 120).length).toBeGreaterThanOrEqual(14);
  }, 900_000);
});
